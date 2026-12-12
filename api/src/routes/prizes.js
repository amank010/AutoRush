/**
 * Event prizes (src/progress/prizes.js): a win of an event's auto recorded for
 * good, and the pass that lets its winner drive it online. The race server
 * checks a pass with the same PRIZE_KEY (server/app/prizes.py); nobody else
 * can make one. Answers any page (CORS *): the portals' copies of the game and
 * the Android app record wins too. Device ids are kept only as hashes and
 * never go out.
 *
 *   POST /api/prizes  { reward, device, fight }  →  { reward, pass, at, kept }
 *        (201 a new win; 200 if this device or account had won it already)
 *   GET  /api/prizes?device=…  →  { prizes: [{ reward, pass, at }] }
 *        (signed in: the account's wins too, and this device's guest wins join it)
 *   GET  /api/time  →  { now }  (the event's clock where the game has no other:
 *        the Android app's own files carry no Date)
 */
import { HttpError, isPlainObject, json, readJson } from '../http.js';
import { database } from '../db/index.js';
import { requirePlayer } from '../auth/requirePlayer.js';
import { isLocalHost } from '../auth/google.js';
import { encode as toBase64Url } from '../lib/base64url.js';
import * as prizes from '../db/prizes.js';
import { prizeById, claimOpen } from '../../../src/progress/prizes.js';

/** A PRIZE_KEY shorter than this leaves prizes switched off (503: the game keeps the win and asks again later). */
export const MIN_PRIZE_KEY = 16;
const DEVICE = /^[A-Za-z0-9_-]{22}$/;
const COUNTRY = /^[A-Z]{2}$/;
/** A fight's time the game may report (ms): its clock is 2:30, held while a portal's world builds. */
const FIGHT_MS = [10_000, 900_000];

/** The signed-in player behind a request, or null (a guest, or a token that no longer works). */
async function playerOf(request, context) {
  if (!/^Bearer\s/i.test(request.headers.get('authorization') || '')) return null;
  try {
    return (await requirePlayer(request, context)).player;
  } catch {
    return null;
  }
}

/** The key, or the "not switched on yet" answer. */
function keyOf(config) {
  if (config.prizeKey.length < MIN_PRIZE_KEY) throw new HttpError(503, 'not_configured', 'Event prizes are not switched on yet.');
  return config.prizeKey;
}

/** Now, by the API's clock (TEST_NOW stands in for it only for a request to this machine: local tests). */
const nowOf = ({ config, url }) => (config.testNow != null && isLocalHost(url.hostname) ? config.testNow : Date.now());

/** A device's id as the table keeps it. */
export async function deviceHash(device) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`autorush-prize-dev|${device}`));
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The pass for a win: `<prize>.<win id>.<HMAC-SHA256 of both, base64url>`. */
export async function makePass(key, reward, id) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`autorush-prize|${reward}|${id}`));
  return `${reward}.${id}.${toBase64Url(new Uint8Array(sig))}`;
}

const newId = () => toBase64Url(crypto.getRandomValues(new Uint8Array(12)));

function countryOf(request) {
  const c = String(request.cf?.country || request.headers.get('cf-ipcountry') || '').toUpperCase();
  return COUNTRY.test(c) && c !== 'XX' && c !== 'T1' ? c : '';
}

/** The fight as the game told it, checked: { ms, diff }, or null. */
function cleanFight(fight) {
  if (!isPlainObject(fight)) return null;
  const { ms, diff } = fight;
  if (!Number.isSafeInteger(ms) || ms < FIGHT_MS[0] || ms > FIGHT_MS[1]) return null;
  return { ms, diff: typeof diff === 'string' && /^[a-z]{1,12}$/.test(diff) ? diff : '' };
}

export async function claim(request, context) {
  const key = keyOf(context.config);
  const db = await database(context.config);
  const body = await readJson(request, 1024);
  if (!isPlainObject(body)) throw new HttpError(400, 'bad_request', 'A win needs reward, device and fight.');
  const { reward, device, fight } = body;
  const prize = typeof reward === 'string' ? prizeById(reward) : null;
  if (!prize) throw new HttpError(400, 'bad_prize', 'There is no such prize.');
  if (typeof device !== 'string' || !DEVICE.test(device)) throw new HttpError(400, 'bad_request', 'A win needs this device’s id.');
  const player = await playerOf(request, context);
  const dev = await deviceHash(device);
  // won before, on this device or by this account: its pass again (a game that never heard back asks again)
  const had = await prizes.find(db, { reward, device: dev, playerId: player?.id ?? null });
  if (had) {
    if (player && !had.playerId) await prizes.adopt(db, dev, player.id);
    return json({ reward, pass: await makePass(key, reward, had.id), at: had.wonAt, kept: true });
  }
  const now = nowOf(context);
  if (!claimOpen(prize, now)) throw new HttpError(403, 'closed', 'That event isn’t on.');
  const f = cleanFight(fight);
  if (!f) throw new HttpError(400, 'bad_fight', 'That fight can’t be right.');
  const id = newId();
  await prizes.add(db, { id, reward, event: prize.event, device: dev, playerId: player?.id ?? null, wonAt: now, country: countryOf(request), fight: f });
  return json({ reward, pass: await makePass(key, reward, id), at: now, kept: false }, { status: 201 });
}

export async function list(request, context) {
  const key = keyOf(context.config);
  const db = await database(context.config);
  const device = context.url.searchParams.get('device') || '';
  const player = await playerOf(request, context);
  const dev = DEVICE.test(device) ? await deviceHash(device) : null;
  if (!player && !dev) throw new HttpError(400, 'bad_request', 'Say which device.');
  if (player && dev) await prizes.adopt(db, dev, player.id);
  const rows = await prizes.mine(db, { device: dev, playerId: player?.id ?? null });
  const out = await Promise.all(rows.map(async (r) => ({ reward: r.reward, pass: await makePass(key, r.reward, r.id), at: r.wonAt })));
  return json({ prizes: out });
}

export function time(request, context) {
  return json({ now: nowOf(context) });
}
