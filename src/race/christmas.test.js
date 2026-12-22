import test from 'node:test';
import assert from 'node:assert/strict';
import { CHRISTMAS, christmasPhase, christmasOpen, christmasShown, christmasCountdown, christmasDaysLeft, christmasLaps, lapName, cleanGoals, goalProgress, recordGift, recordRace, newlyDone, goalsMet, GIFT_PAY } from './christmas.js';
import { istDay } from '../core/eventClock.js';
import { DOOMSDAY, doomsdayPhase, doomsdayShown } from './doomsday.js';
import { PRIZES, prizeById, claimOpen } from '../progress/prizes.js';
import { LIVERIES, tagText } from '../vehicles/liveries.js';
import { TALK_LANGS, talkLang } from '../progress/talkLang.js';
import { TRACKS, CITY_TRACKS } from '../track/layouts/index.js';
import { Track } from '../track/Track.js';
import { goldSpots } from './gifts.js';
import { raceLimits } from '../economy/limits.js';
import { REWARD } from '../progress/RaceRewards.js';

const IST = (y, mo, d, h = 0, m = 0) => Date.UTC(y, mo, d, h, m) - 5.5 * 3600e3;
const q = (s) => new URLSearchParams(s);

test('Jingle Rush: counting down from 23 Dec, open 24 Dec to 3 Jan in India, put away after', () => {
  assert.equal(CHRISTMAS.shows, IST(2026, 11, 23));
  assert.equal(CHRISTMAS.opens, IST(2026, 11, 24));
  assert.equal(CHRISTMAS.ends, IST(2027, 0, 4));
  assert.equal(christmasPhase(IST(2026, 11, 22, 23, 59)), 'before');
  assert.ok(!christmasShown(IST(2026, 11, 22, 12), null, false));
  // the 23rd: the card counts down, the race shut (no URL opens it for a player)
  const eve = IST(2026, 11, 23, 9);
  assert.equal(christmasPhase(eve), 'soon');
  assert.ok(christmasShown(eve, null, false));
  assert.ok(!christmasOpen(eve, q('event=christmas'), false, true));
  assert.equal(christmasCountdown(eve), '15H 0M');
  // the 24th to the end of the 3rd: open, but only by a server's clock heard this visit
  assert.ok(christmasOpen(IST(2026, 11, 24), null, false, true));
  assert.ok(!christmasOpen(IST(2026, 11, 24), null, false, false), "a phone's own clock opens nothing");
  assert.ok(christmasOpen(IST(2027, 0, 3, 23, 59), null, false, true));
  assert.equal(christmasDaysLeft(IST(2026, 11, 24)), 11);
  assert.equal(christmasDaysLeft(IST(2027, 0, 3, 8)), 1);
  // the 4th: gone, card and all
  assert.equal(christmasPhase(IST(2027, 0, 4)), 'over');
  assert.ok(!christmasShown(IST(2027, 0, 4), null, false));
  assert.ok(!christmasOpen(IST(2027, 0, 4), null, false, true));
});

test('Jingle Rush on the dev server: open whatever the date; ?event=soon shows the countdown as players see it', () => {
  const now = IST(2026, 11, 21, 12);
  assert.ok(christmasOpen(now, null, true, false));
  assert.ok(!christmasOpen(now, q('event=soon'), true, true));
  assert.ok(christmasShown(now, q('event=christmas'), true));
  assert.ok(!christmasShown(now, q('event=christmas'), false));
});

test('the race is three laps at least, named after the three spirits', () => {
  assert.equal(christmasLaps(1), 3);
  assert.equal(christmasLaps(3), 3);
  assert.equal(christmasLaps(5), 5);
  assert.equal(christmasLaps(undefined), 3);
  assert.deepEqual([1, 2, 3].map((n) => lapName(n, 3)), ['CHRISTMAS PAST', 'CHRISTMAS PRESENT', 'CHRISTMAS YET TO COME']);
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => lapName(n, 5)), ['CHRISTMAS PAST', null, null, null, 'CHRISTMAS YET TO COME']);
  assert.equal(lapName(1, 1), null);
});

test('the three autos: two finishes, gifts on three days, a win on Normal or Hard', () => {
  let g = cleanGoals(null);
  assert.deepEqual(g, { finishes: 0, days: [], won: {} });
  // a finish, anywhere in the field
  let r = recordRace(g, { finished: true, position: 6, difficulty: 'easy' });
  assert.deepEqual(r.done, []);
  r = recordRace(r.goals, { finished: true, position: 2, difficulty: 'normal' });
  assert.deepEqual(r.done, ['barasingha']);
  // busted: not a finish, nothing counts
  r = recordRace(r.goals, { finished: false, position: 1, difficulty: 'hard' });
  assert.deepEqual(r.done, []);
  // a win on Easy isn't enough for Christmas Baba; on Normal it is, once
  r = recordRace(r.goals, { finished: true, position: 1, difficulty: 'easy' });
  assert.deepEqual(r.done, []);
  r = recordRace(r.goals, { finished: true, position: 1, difficulty: 'normal' });
  assert.deepEqual(r.done, ['christmas-baba']);
  r = recordRace(r.goals, { finished: true, position: 1, difficulty: 'hard' });
  assert.deepEqual(r.done, []);
  // gifts on three different days (India's day: 23:59 and 00:01 IST are two days)
  g = r.goals;
  for (const [t, fresh] of [[IST(2026, 11, 24, 23, 59), true], [IST(2026, 11, 24, 10), false], [IST(2026, 11, 25, 0, 1), true]]) {
    const x = recordGift(g, t);
    assert.equal(x.fresh, fresh);
    g = x.goals;
  }
  assert.ok(!goalProgress(CHRISTMAS.autos[1], g).done);
  const before = g;
  g = recordGift(g, IST(2027, 0, 2, 18)).goals;
  assert.deepEqual(newlyDone(before, g), ['taara']);
  assert.deepEqual(goalsMet(g).sort(), ['barasingha', 'christmas-baba', 'taara']);
  assert.equal(istDay(IST(2026, 11, 25, 0, 1)), '2026-12-25');
  // a save's junk is dropped
  assert.deepEqual(cleanGoals({ finishes: -3, days: ['x', '2026-12-25', '2026-12-25'], won: { nope: 1, taara: 1 } }), { finishes: 0, days: ['2026-12-25'], won: { taara: true } });
});

test('the prizes: one row each in the API table, the event window, a reward livery each', () => {
  for (const a of CHRISTMAS.autos) {
    const p = prizeById(a.id);
    assert.ok(p, a.id);
    assert.equal(p.event, 'christmas');
    assert.ok(claimOpen(p, IST(2026, 11, 25)));
    assert.ok(!claimOpen(p, IST(2027, 1, 1)), 'shut once its grace is over');
    const lv = LIVERIES.find((l) => l.id === a.id);
    assert.ok(lv?.reward && lv.xmas, a.id);
  }
  assert.equal(PRIZES.filter((p) => p.event === 'christmas').length, 3);
});

test('Park Street: an event track, off every city list, its gold gifts as many as the economy caps', () => {
  const L = TRACKS.find((t) => t.id === 'parkstreet');
  assert.ok(L);
  assert.equal(L.event, 'christmas');
  assert.ok(!CITY_TRACKS.includes(L));
  assert.ok(L.marks.allen != null && L.marks.camac != null && L.marks.start != null);
  const track = new Track(L);
  // (the API's caps count `gifts.gold` a lap: the gold actually laid must be the same)
  assert.equal(goldSpots(track).length, L.gifts.gold);
  assert.ok(track.length > 2600 && track.length < 3100, `lap ${Math.round(track.length)} m`);
  // the sack just round the turn into Camac Street, past the corner
  const sackS = track.cpS[L.marks.allen];
  assert.ok(track.deltaS(track.cpS[L.marks.camac], sackS) > 20);
});

test('the gifts in the economy: counted, capped by the track, never paid anywhere else', () => {
  assert.equal(REWARD.gift, GIFT_PAY.gift);
  assert.equal(REWARD.sack, GIFT_PAY.sack);
  const park = raceLimits({ laps: 3, mult: 1, seconds: 300, gifts: 4 });
  assert.equal(park.gift.count, 12);
  assert.equal(park.sack.count, 1);
  const other = raceLimits({ laps: 3, mult: 1, seconds: 300 });
  assert.equal(other.gift.count, 0);
  assert.equal(other.sack.count, 0);
});

test("the Christmas autos' rear panels in the player's language: Hindi only in the Hindi belt, English outside India", () => {
  const xmas = LIVERIES.filter((lv) => lv.reward === 'christmas');
  assert.equal(xmas.length, 3);
  for (const lv of xmas) {
    // (one for every language the game talks in; Hindi is the tag itself)
    for (const lang of TALK_LANGS.filter((l) => l !== 'hi')) assert.ok(lv.tags[lang], `${lv.id}: ${lang}`);
    assert.equal(tagText(lv, 'hi'), lv.tag);
    assert.equal(tagText(lv, 'ta'), lv.tags.ta);
    assert.match(tagText(lv, 'ta'), /[\u0B80-\u0BFF]/);
    assert.match(tagText(lv, 'te'), /[\u0C00-\u0C7F]/);
    assert.match(tagText(lv, 'kn'), /[\u0C80-\u0CFF]/);
    assert.match(tagText(lv, 'mr'), /[\u0900-\u097F]/);
    assert.match(tagText(lv, 'en'), /^[A-Z' ]+$/);
    assert.equal(tagText(lv, 'xx'), lv.tags.en); // (a language with none: English)
    // where the player is decides it (talkLang): Delhi Hindi, Chennai Tamil, California English
    assert.equal(tagText(lv, talkLang('auto', { place: { country: 'IN', region: 'DL' } })), lv.tag);
    assert.equal(tagText(lv, talkLang('auto', { place: { country: 'IN', region: 'TN' } })), lv.tags.ta);
    assert.equal(tagText(lv, talkLang('auto', { place: { country: 'US', region: 'CA' }, langs: ['hi-IN'] })), lv.tags.en);
  }
  // every other auto keeps its one tag, whatever the language
  const classic = LIVERIES.find((lv) => lv.id === 'classic');
  assert.equal(tagText(classic, 'en'), classic.tag);
});

test("the Christmas card comes up the moment Dr. D's event ends: no gap, no overlap (the user, 22 Dec)", () => {
  assert.equal(CHRISTMAS.shows, DOOMSDAY.ends);
  const at = DOOMSDAY.ends;
  // (the last second of the 22nd in India: Dr. D's card, no Christmas card yet)
  assert.equal(doomsdayPhase(at - 1000), 'live');
  assert.equal(doomsdayShown(at - 1000, q(''), false), true);
  assert.equal(christmasShown(at - 1000, q(''), false), false);
  // (midnight: his gone, the Christmas card counting down to the 24th)
  assert.equal(doomsdayShown(at, q(''), false), false);
  assert.equal(christmasShown(at, q(''), false), true);
  assert.equal(christmasPhase(at), 'soon');
});
