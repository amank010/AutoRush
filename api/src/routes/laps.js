/**
 * The weekly leaderboards: each racer's best lap on each track this week,
 * world-wide and in their own country (the user's pick, 9 Dec 2026). Racers
 * show under a made-up name (src/progress/nick.js), never their own; guests
 * by this device's id (src/net/device.js), signed-in players by their account
 * so their laps follow them. Answers any page (CORS *): the portal copies of
 * the game call it from their own addresses. The ids never go out.
 *
 *   POST /api/laps  { track, ms, auto, nick, device }  →  { week, kept, best, rank, total }
 *   GET  /api/laps?track=…&scope=world|country&device=…  →  the board, and the caller's row
 */
import { HttpError, isPlainObject, json, readJson } from '../http.js';
import { database } from '../db/index.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import * as laps from '../db/laps.js';
import { isNick } from '../../../src/progress/nick.js';
import { lapFloorMs, LAP_MAX_MS } from '../../../src/progress/ranksData.js';
import { weekNumber, msToNextWeek } from '../../../src/progress/comeback.js';

/** Laps from one racer on one track closer together than this are refused (429). */
export const MIN_POST_GAP_MS = 5000;
const DEVICE = /^[A-Za-z0-9_-]{22}$/;
const AUTO = /^[a-z0-9-]{1,24}$/;
const COUNTRY = /^[A-Z]{2}$/;

/** The signed-in player behind a request, or null (a guest, or a token that no longer works). */
async function playerOf(request, context) {
  if (!/^Bearer\s/i.test(request.headers.get('authorization') || '')) return null;
  try {
    return (await requirePlayer(request, context)).player;
  } catch {
    return null;
  }
}

/** Who a request is for: 'p:<id>' signed in, 'd:<device>' a guest, or null. */
async function whoOf(request, context, device) {
  const player = await playerOf(request, context);
  if (player) return `p:${player.id}`;
  return typeof device === 'string' && DEVICE.test(device) ? `d:${device}` : null;
}

/** The country Cloudflare places the request in ('' if it can't tell; XX/T1: none). */
function countryOf(request) {
  const c = String(request.cf?.country || request.headers.get('cf-ipcountry') || '').toUpperCase();
  return COUNTRY.test(c) && c !== 'XX' && c !== 'T1' ? c : '';
}

const outRow = (row, rank, who) => ({ rank, nick: row.nick, country: row.country, auto: row.auto, ms: row.ms, ...(row.who === who ? { me: true } : {}) });

export async function post(request, context) {
  const db = await database(context.config);
  const body = await readJson(request, 1024);
  if (!isPlainObject(body)) throw new HttpError(400, 'bad_request', 'A lap needs track, ms, auto, nick and device.');
  const { track, ms, auto, nick, device } = body;
  const floor = typeof track === 'string' ? lapFloorMs(track) : null;
  if (!floor) throw new HttpError(400, 'bad_track', 'No leaderboard for that track.');
  if (!Number.isSafeInteger(ms) || ms < floor || ms > LAP_MAX_MS) throw new HttpError(400, 'bad_time', 'That lap time can’t be right.');
  if (typeof auto !== 'string' || !AUTO.test(auto)) throw new HttpError(400, 'bad_request', 'Which auto?');
  if (!isNick(nick)) throw new HttpError(400, 'bad_name', 'That name isn’t one of ours.');
  const who = await whoOf(request, context, device);
  if (!who) throw new HttpError(400, 'bad_request', 'A lap needs this device’s id.');
  const now = Date.now();
  const week = weekNumber(now);
  const result = await laps.post(db, { week, track, who, nick, country: countryOf(request), auto, ms, at: now }, { minGapMs: MIN_POST_GAP_MS });
  if (result.tooSoon) throw new HttpError(429, 'too_soon', 'Too many laps at once.', { headers: { 'retry-after': String(Math.ceil(result.tooSoon / 1000)) } });
  if (Math.random() < 0.02) context.waitUntil(laps.prune(db, week));
  const { me, total } = await laps.standing(db, { week, track, who, now });
  return json({ week, kept: result.kept, best: result.best, rank: me?.rank ?? null, total });
}

export async function get(request, context) {
  const db = await database(context.config);
  const q = context.url.searchParams;
  const track = q.get('track') || '';
  if (!lapFloorMs(track)) throw new HttpError(400, 'bad_track', 'No leaderboard for that track.');
  const scope = q.get('scope') === 'country' ? 'country' : 'world';
  const here = countryOf(request);
  const country = scope === 'country' ? here : null;
  const now = Date.now();
  const week = weekNumber(now);
  const who = await whoOf(request, context, q.get('device'));
  if (scope === 'country' && !here) return json({ week, track, scope, country: '', total: 0, rows: [], me: null, resetsIn: msToNextWeek(now) });
  const rows = await laps.board(db, { week, track, country });
  // (all of a short board is in `rows`, and a racer near the top of a long one is too: nothing to count)
  const mine = rows.findIndex((row) => row.who === who);
  const all = rows.length < laps.BOARD_SIZE;
  const counted = all ? { me: null, total: rows.length } : await laps.standing(db, { week, track, who, country, now });
  const me = mine >= 0 ? { ...rows[mine], rank: mine + 1 } : counted.me;
  return json({
    week,
    track,
    scope,
    country: here,
    total: counted.total,
    rows: rows.map((row, i) => outRow(row, i + 1, who)),
    me: me ? outRow(me, me.rank, who) : null,
    resetsIn: msToNextWeek(now),
  });
}
