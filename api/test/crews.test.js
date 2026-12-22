import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/worker.js';
import { localDay } from '../src/routes/wallet.js';
import { MADE_PER_DAY } from '../src/routes/crews.js';
import * as db from '../src/db/crews.js';
import { hasBad, hasContact, keyOf, tidy } from '../src/text.js';
import { CREW_MAX, GOAL_LEAST, GOAL_MINE, GOAL_PAY, RACE_POINTS_CAP, goalTarget, tagFrom } from '../../src/progress/crewRules.js';
import { weekNumber } from '../../src/progress/comeback.js';
import { isNick } from '../../src/progress/nick.js';

const T0 = Date.UTC(2026, 11, 23, 6, 30); // (a Wednesday, 12:00 in India)
const DAY = 86_400_000;
const WEEK = weekNumber(T0);
const today = (api) => localDay(new Request('http://x'), Number(api.env.TEST_NOW));

const start = (env = {}) => startApi({ env: { ECONOMY: 'shadow', TEST_NOW: String(T0), ...env } });
const later = (api, ms) => (api.env.TEST_NOW = String(Number(api.env.TEST_NOW) + ms));
const person = async (api, n) => (await api.signIn({ sub: `g-${n}`, email: `p${n}@example.com` })).token;
const NEW = { name: 'Bright Pixel Labs', tag: 'BPL', about: 'Friday lunch races', kind: 'company', joinBy: 'open', shape: 0, c1: 0, c2: 2 };
const post = (api, token, path, body = {}) => api.call('POST', path, { token, body, headers: { 'cf-ipcountry': 'IN' } });
const get = (api, token, path) => api.call('GET', path, { token });
async function made(api, token, extra = {}) {
  const r = await post(api, token, '/api/crew', { ...NEW, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

let opN = 0;
const report = (extra = {}) => ({
  track: 'cyber', laps: 3, payLaps: 3, difficulty: 'normal', outcome: 'finish', position: 2, seconds: 230,
  tally: { overtake: { count: 4, points: 250 }, throttleKm: { count: 1, points: 100 } },
  stats: { overtake: 4, throttleKm: 1, clean: 1 }, auto: 'mumbai', ...extra,
});
/** One race through the wallet, as the game sends it: the coins it paid. */
async function race(api, token, extra = {}) {
  const { ticket } = (await post(api, token, '/api/wallet/race', { track: 'cyber' })).body;
  later(api, 240_000);
  const id = `race-${String(++opN).padStart(6, '0')}`;
  const op = { id, kind: 'race', args: { ticket, report: report(extra) } };
  const r = await post(api, token, '/api/wallet/ops', { day: today(api), ops: [op] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...r.body.results[0], op };
}

test('ECONOMY off: no crews (nothing would count their races)', async () => {
  const api = await startApi();
  assert.equal((await get(api, null, '/api/crews')).status, 404);
  assert.equal((await post(api, await person(api, 1), '/api/crew', NEW)).status, 404);
  assert.equal('crews' in (await api.call('GET', '/api/config')).body, false);
  assert.equal((await (await start()).call('GET', '/api/config')).body.crews, true);
});

test('make a crew, find it by its name or badge, join it: one crew each', async () => {
  const api = await start();
  const [a, b] = [await person(api, 1), await person(api, 2)];
  assert.equal((await post(api, null, '/api/crew', NEW)).status, 401);
  assert.equal((await get(api, a, '/api/crew')).body.crew, null);
  const mine = await made(api, a, { me: 'Asha' });
  assert.equal(mine.crew.name, NEW.name);
  assert.equal(mine.crew.size, 1);
  assert.equal(mine.crew.country, 'IN');
  assert.match(mine.crew.invite, /^[A-Z2-9]{8}$/);
  assert.deepEqual([mine.me.role, mine.me.name, mine.members[0].me], ['leader', 'Asha', true]);
  assert.equal((await post(api, a, '/api/crew', { ...NEW, name: 'Another One' })).body.error.code, 'in_crew');

  for (const q of ['bright', 'PIXEL LABS', 'bpl']) {
    const found = (await get(api, b, `/api/crews?q=${encodeURIComponent(q)}`)).body;
    assert.deepEqual(found.crews.map((c) => c.id), [mine.crew.id], q);
    assert.equal('invite' in found.crews[0], false, 'the invite code is the members’ own');
  }
  assert.deepEqual((await get(api, b, '/api/crews?q=b')).body.crews, []); // (one letter: not a search)
  assert.deepEqual((await get(api, b, '/api/crews?q=%25%25%25')).body.crews, []); // (nor are signs alone)
  assert.deepEqual((await get(api, b, '/api/crews?kind=college')).body.crews, []);

  // looking in from outside: made-up names only, no invite, no news
  const outside = (await get(api, null, `/api/crew?id=${mine.crew.id}`)).body;
  assert.ok(isNick(outside.members[0].name));
  assert.equal(outside.crew.invite, undefined);
  assert.equal(outside.feed, undefined);
  assert.ok(!JSON.stringify(outside).includes('Asha'));
  assert.ok(!JSON.stringify(outside).includes('example.com'));

  const joined = (await post(api, b, '/api/crew/join', { id: mine.crew.id, me: 'Ravi' })).body;
  assert.equal(joined.crew.size, 2);
  assert.deepEqual(joined.members.map((m) => m.name).sort(), ['Asha', 'Ravi']);
  assert.deepEqual(joined.feed.map((f) => [f.kind, f.name]), [['join', 'Ravi'], ['made', 'Asha']]);
  assert.equal((await get(api, b, '/api/crews')).body.mine, mine.crew.id);
});

test('a name that is taken: join that one, or make it anyway', async () => {
  const api = await start();
  const [a, b] = [await person(api, 1), await person(api, 2)];
  const first = await made(api, a);
  const r = await post(api, b, '/api/crew', { ...NEW, name: 'bright pixel-labs' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'name_taken');
  assert.equal(r.body.crews[0].id, first.crew.id);
  const own = await made(api, b, { anyway: true });
  assert.notEqual(own.crew.id, first.crew.id);
});

test('names are tidied; abuse, contacts and the game’s own name are refused', async () => {
  const api = await start();
  const a = await person(api, 1);
  const refused = async (extra) => (await post(api, a, '/api/crew', { ...NEW, ...extra })).body.error?.code;
  assert.equal(await refused({ name: 'ab' }), 'bad_crew_name');
  assert.equal(await refused({ name: 'Sh!t Racers' }), 'bad_crew_name');
  assert.equal(await refused({ name: 'join t.me/xyz' }), 'bad_crew_name');
  assert.equal(await refused({ name: 'Auto Rush Official' }), 'bad_crew_name');
  assert.equal(await refused({ tag: 'A' }), 'bad_tag');
  assert.equal(await refused({ about: 'call 98765 43210' }), 'bad_about');
  assert.equal(await refused({ c1: 2, c2: 2 }), 'bad_request');
  assert.equal(await refused({ shape: 99 }), 'bad_request');
  assert.equal(await refused({ me: 'f u c k' }), 'bad_name');
  const crew = await made(api, a, { name: '  <b>Pixel   & Sons</b>\u202e ', tag: 'p-x' });
  assert.equal(crew.crew.name, 'bPixel & Sons/b');
  assert.equal(crew.crew.tag, 'PX');
});

test('the text checks: disguised abuse is caught, innocent words are not', () => {
  for (const bad of ['fuuuck', 'f.u.c.k', 'b3nch0d squad', 'a$$', 'मादरचोद']) assert.equal(hasBad(bad), true, bad);
  for (const fine of ['Class of 2026', 'Scunthorpe', 'Assam Riders', 'MC Motors', 'Assurance Co', 'राजा टीम', 'Shiitake']) assert.equal(hasBad(fine), false, fine);
  assert.equal(hasContact('www.example'), true);
  assert.equal(hasContact('me@example.com'), true);
  assert.equal(hasContact('Batch 2019-2023'), true); // (eight digits in a row read as a number: rather that than a phone number out)
  assert.equal(hasContact('Booking.com racers'), false);
  assert.equal(keyOf('T.C.S. Pvt'), keyOf('tcs pvt'));
  assert.equal(tidy('a\u0000b\n\nc', 10), 'ab c');
  assert.deepEqual([tagFrom('Tata Motors'), tagFrom('Infosys'), tagFrom('  '), tagFrom('Delhi Public School Rohini Batch')], ['TM', 'INF', '', 'DPSR']);
});

test('ask first: leaders let people in; by invite only: the link lets them straight in', async () => {
  const api = await start();
  const [a, b, c] = [await person(api, 1), await person(api, 2), await person(api, 3)];
  const { crew } = await made(api, a, { joinBy: 'ask' });
  assert.deepEqual((await post(api, b, '/api/crew/join', { id: crew.id, me: 'Ravi' })).body, { asked: true, id: crew.id });
  assert.deepEqual((await get(api, b, '/api/crews')).body.asked, [crew.id]);
  assert.equal((await get(api, b, `/api/crew?id=${crew.id}`)).body.asked, true);
  const waiting = (await get(api, a, '/api/crew')).body.requests;
  assert.deepEqual(waiting.map((r) => r.name), ['Ravi']);
  // (only those who run it)
  await post(api, c, '/api/crew/join', { invite: crew.invite });
  assert.equal((await get(api, c, '/api/crew')).body.requests, undefined);
  assert.equal((await post(api, c, '/api/crew/member', { mid: waiting[0].mid, do: 'accept' })).status, 403);
  const after = (await post(api, a, '/api/crew/member', { mid: waiting[0].mid, do: 'accept' })).body;
  assert.equal(after.crew.size, 3);
  assert.deepEqual(after.requests, []);

  const d = await person(api, 4);
  await post(api, a, '/api/crew/edit', { ...NEW, joinBy: 'invite' });
  assert.equal((await post(api, d, '/api/crew/join', { id: crew.id })).body.error.code, 'invite_only');
  assert.deepEqual((await get(api, d, `/api/crew?id=${crew.id}`)).body.members, []); // (nobody outside sees who is in it)
  assert.equal((await get(api, null, `/api/crew?invite=${crew.invite.toLowerCase()}`)).body.crew.id, crew.id);
  const fresh = (await post(api, a, '/api/crew/edit', { invite: 'new' })).body.crew.invite;
  assert.equal((await post(api, d, '/api/crew/join', { invite: crew.invite })).body.error.code, 'no_such_crew');
  assert.equal((await post(api, d, '/api/crew/join', { invite: fresh })).body.crew.size, 4);
});

test('the auto a player drives now is beside their name from the start, if they own it', async () => {
  const api = await start();
  const [a, b, c] = [await person(api, 1), await person(api, 2), await person(api, 3)];
  const { crew, members } = await made(api, a, { me: 'Asha', auto: 'mumbai' });
  assert.equal(members[0].auto, 'mumbai');
  await post(api, b, '/api/crew/join', { id: crew.id, me: 'Ravi', auto: 'raja' }); // (not theirs)
  const { body } = await post(api, c, '/api/crew/join', { id: crew.id, me: 'Meera', auto: { id: 'mumbai' } }); // (not an id)
  assert.deepEqual(['Asha', 'Ravi', 'Meera'].map((n) => body.members.find((m) => m.name === n)?.auto), ['mumbai', 'classic', 'classic']);
});

test('races settled by the wallet count for the crew: this week’s table, everyone’s own numbers, once each', async () => {
  const api = await start();
  const [a, b] = [await person(api, 1), await person(api, 2)];
  const { crew } = await made(api, a, { me: 'Asha' });
  await race(api, b); // (before joining: not the crew's)
  await post(api, b, '/api/crew/join', { id: crew.id, me: 'Ravi' });
  const first = await race(api, a);
  const win = await race(api, b, { position: 1, auto: 'mumbai' });
  const wreck = await race(api, b, { outcome: 'wrecked', position: 5, auto: 'raja' });
  // (the same op again: the API's first answer, nothing counted twice)
  await post(api, b, '/api/wallet/ops', { day: today(api), ops: [win.op] });

  const { body } = await get(api, a, '/api/crew');
  assert.equal(body.crew.races, 2, 'only a race finished counts as one');
  assert.equal(body.crew.wins, 1);
  assert.equal(body.crew.points, first.total + win.total + wreck.total);
  const ravi = body.members.find((m) => m.name === 'Ravi');
  assert.deepEqual(ravi.week, { points: win.total + wreck.total, races: 1, wins: 1 });
  assert.equal(ravi.all.races, 3);
  assert.equal(ravi.all.wins, 1);
  assert.equal(ravi.auto, 'mumbai', 'an auto they don’t own isn’t shown as theirs');
  assert.ok(ravi.all.earned >= win.total);
  assert.equal(body.rank, 1);
  const ranked = (await get(api, null, '/api/crews?ranked=1')).body;
  assert.deepEqual(ranked.crews.map((c) => [c.id, c.points]), [[crew.id, body.crew.points]]);

  // a new week starts from nothing; last week's best has the crown
  later(api, 7 * DAY);
  const next = (await get(api, a, '/api/crew')).body;
  assert.equal(next.week, WEEK + 1);
  assert.equal(next.crew.points, 0);
  assert.equal(next.members.find((m) => m.champion)?.name, 'Ravi');
  assert.deepEqual((await get(api, null, '/api/crews?ranked=1')).body.crews, []);
  assert.equal((await get(api, null, '/api/crews?ranked=1&week=last')).body.crews.length, 1);
});

test('no report can add more to a crew than one race could pay', async () => {
  const api = await start();
  const a = await person(api, 1);
  await made(api, a);
  await race(api, a, { tally: { overtake: { count: 9999, points: 9_999_999 } }, difficulty: 'hard', position: 1 });
  assert.ok((await get(api, a, '/api/crew')).body.crew.points <= RACE_POINTS_CAP);
});

test('the week’s goal: made together, paid once a week to those who raced, in this crew or any other', async () => {
  const api = await start({ ECONOMY: 'on' });
  const [a, b, c] = [await person(api, 1), await person(api, 2), await person(api, 3)];
  const { crew, goal } = await made(api, a);
  await post(api, b, '/api/crew/join', { id: crew.id });
  assert.deepEqual([goal.target, goal.pay, goal.done], [goalTarget(1), GOAL_PAY, false]);
  assert.equal((await post(api, a, '/api/crew/goal', { week: WEEK })).body.error.code, 'no_goal');
  for (let i = 0; i < GOAL_LEAST; i++) await race(api, a);
  const met = (await get(api, a, '/api/crew')).body;
  assert.equal(met.goal.done, true);
  assert.deepEqual(met.goal.pays, [WEEK]);
  assert.ok(met.feed.some((f) => f.kind === 'goal'));
  // (someone joining later doesn't undo it, nor get a share without racing)
  await post(api, c, '/api/crew/join', { id: crew.id });
  assert.equal((await get(api, a, '/api/crew')).body.goal.done, true);
  assert.deepEqual((await get(api, b, '/api/crew')).body.goal.pays, []);
  assert.equal((await post(api, b, '/api/crew/goal', { week: WEEK })).body.error.code, 'no_goal');

  const before = (await get(api, a, '/api/wallet')).body.wallet.profile.points;
  assert.deepEqual((await post(api, a, '/api/crew/goal', { week: WEEK })).body, { coins: GOAL_PAY, week: WEEK, again: false });
  assert.equal((await post(api, a, '/api/crew/goal', { week: WEEK })).body.again, true);
  assert.equal((await get(api, a, '/api/wallet')).body.wallet.profile.points, before + GOAL_PAY);
  assert.deepEqual((await get(api, a, '/api/crew')).body.goal.pays, []);

  // last week's can still be collected this week, not the one before it
  for (let i = 0; i < GOAL_MINE; i++) await race(api, b);
  later(api, 7 * DAY);
  assert.deepEqual((await get(api, b, '/api/crew')).body.goal.pays, [WEEK]);
  assert.equal((await post(api, b, '/api/crew/goal', { week: WEEK })).body.again, false);
  assert.equal((await post(api, b, '/api/crew/goal', { week: WEEK - 1 })).status, 400);
});

test('co-leaders, handing over, taking out, leaving: always a leader, and an empty crew closes', async () => {
  const api = await start();
  const [a, b, c] = [await person(api, 1), await person(api, 2), await person(api, 3)];
  const { crew } = await made(api, a, { me: 'Asha' });
  await post(api, b, '/api/crew/join', { id: crew.id, me: 'Ravi' });
  await post(api, c, '/api/crew/join', { id: crew.id, me: 'Meena' });
  const mid = async (name) => (await get(api, a, `/api/crew?id=${crew.id}`)).body.members.find((m) => m.name === name)?.mid;
  const act = async (token, name, what) => post(api, token, '/api/crew/member', { mid: await mid(name), do: what });

  const midOfMeena = await mid('Meena');
  assert.equal((await act(b, 'Meena', 'remove')).status, 403);
  await act(a, 'Ravi', 'co');
  assert.equal((await act(b, 'Asha', 'remove')).status, 403);
  assert.equal((await act(b, 'Meena', 'co')).status, 403);
  assert.equal((await act(b, 'Meena', 'remove')).body.crew.size, 2);
  assert.equal((await post(api, b, '/api/crew/member', { mid: midOfMeena, do: 'remove' })).status, 404);
  // (not straight back in by themselves, even with the link; a week later they may)
  assert.equal((await post(api, c, '/api/crew/join', { invite: crew.invite })).body.error.code, 'removed');
  later(api, db.REMOVED_MS + 1);
  assert.equal((await post(api, c, '/api/crew/join', { invite: crew.invite, me: 'Meena' })).body.crew.size, 3);

  await act(a, 'Ravi', 'lead');
  let roles = Object.fromEntries((await get(api, a, '/api/crew')).body.members.map((m) => [m.name, m.role]));
  assert.deepEqual(roles, { Asha: 'co', Ravi: 'leader', Meena: 'member' });
  assert.equal((await post(api, b, '/api/crew/leave')).status, 204);
  roles = Object.fromEntries((await get(api, a, '/api/crew')).body.members.map((m) => [m.name, m.role]));
  assert.deepEqual(roles, { Asha: 'leader', Meena: 'member' }, 'the co-leader takes over');
  await post(api, a, '/api/crew/leave');
  assert.equal((await get(api, c, '/api/crew')).body.me.role, 'leader');
  await post(api, c, '/api/crew/leave');
  assert.deepEqual((await get(api, a, '/api/crews')).body.crews, []);
  assert.equal((await post(api, a, '/api/crew/join', { invite: crew.invite })).status, 404);
});

test('a deleted account leaves its crew, and nothing names it any more', async () => {
  const api = await start();
  const [a, b] = [await person(api, 1), await person(api, 2)];
  const { crew } = await made(api, a, { me: 'Asha' });
  await post(api, b, '/api/crew/join', { id: crew.id, me: 'Ravi' });
  await race(api, a);
  const id = api.db.sqlite.prepare("SELECT id FROM players WHERE google_sub = 'g-1'").get().id;
  const nick = api.db.sqlite.prepare('SELECT nick FROM crew_members WHERE player_id = ?').get(id).nick;
  assert.equal((await api.call('DELETE', '/api/account', { token: a })).status, 204);
  assert.equal((await get(api, b, '/api/crew')).body.me.role, 'leader');
  for (const { name } of api.db.sqlite.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'crew%'").all()) {
    const rows = JSON.stringify(api.db.sqlite.prepare(`SELECT * FROM ${name}`).all());
    assert.ok(!rows.includes(id) && !rows.includes(nick), name);
  }
});

test('a room called for the crew shows its PIN to the crew, for a while', async () => {
  const api = await start();
  const [a, b] = [await person(api, 1), await person(api, 2)];
  const { crew } = await made(api, a, { me: 'Asha' });
  await post(api, b, '/api/crew/join', { id: crew.id });
  assert.equal((await post(api, a, '/api/crew/call', { pin: 'x' })).status, 400);
  await post(api, a, '/api/crew/call', { pin: '4821' });
  await post(api, a, '/api/crew/call', { pin: '9999' }); // (too soon after the first: not a second one)
  assert.deepEqual((await get(api, b, '/api/crew')).body.calls.map((c) => [c.name, c.pin]), [['Asha', '4821']]);
  assert.ok(!JSON.stringify((await get(api, null, `/api/crew?id=${crew.id}`)).body).includes('4821'));
  later(api, 30 * 60_000);
  const old = (await get(api, b, '/api/crew')).body;
  assert.deepEqual(old.calls, []);
  assert.ok(old.feed.some((f) => f.kind === 'call') && !JSON.stringify(old.feed).includes('4821'));
});

test('a crew is full at CREW_MAX, and a player makes only so many a day', async () => {
  const api = await start();
  const [a, b] = [await person(api, 1), await person(api, 2)];
  const { crew } = await made(api, a);
  const add = api.db.sqlite.prepare("INSERT INTO crew_members (player_id, mid, crew_id, role, nick, joined_at, last_at) VALUES (?, ?, ?, 'member', 'n', 1, 1)");
  for (let i = 1; i < CREW_MAX; i++) add.run(`x${i}`, `m${i}`, crew.id);
  assert.equal((await post(api, b, '/api/crew/join', { id: crew.id })).body.error.code, 'crew_full');
  for (let i = 0; i < MADE_PER_DAY; i++) {
    await made(api, b, { name: `Crew Number ${'abc'[i]}` });
    await post(api, b, '/api/crew/leave');
  }
  assert.equal((await post(api, b, '/api/crew', { ...NEW, name: 'One More' })).status, 429);
});

test('the admin sees reported crews first, and can rename or close one', async () => {
  const ADMIN = 'an-admin-password-that-is-long-enough-123';
  const api = await start({ ADMIN_TOKEN: ADMIN });
  const [a, b] = [await person(api, 1), await person(api, 2)];
  const { crew } = await made(api, a);
  assert.equal((await post(api, b, '/api/crew/report', { id: crew.id, reason: 'name' })).status, 204);
  await post(api, b, '/api/crew/report', { id: crew.id, reason: 'name' }); // (one each)
  const stats = async () => (await get(api, ADMIN, '/api/admin/stats')).body.crews;
  let seen = await stats();
  assert.deepEqual([seen.crews, seen.members, seen.reported[0].reports, seen.reported[0].reasons], [1, 1, 1, 'name']);
  assert.ok(!JSON.stringify(seen).includes(crew.invite));
  assert.equal((await post(api, a, '/api/admin/crew', { id: crew.id, do: 'close' })).status, 401);
  assert.equal((await post(api, ADMIN, '/api/admin/crew', { id: crew.id, do: 'rename', name: 'Crew BPL' })).status, 200);
  seen = await stats();
  assert.deepEqual([seen.reported.length, seen.biggest[0].name, seen.biggest[0].about], [0, 'Crew BPL', '']);
  assert.equal((await post(api, ADMIN, '/api/admin/crew', { id: crew.id, do: 'close' })).status, 200);
  assert.equal((await get(api, a, '/api/crew')).body.crew, null);
  assert.equal((await stats()).crews, 0);
});

test('the Android app may call the crews’ addresses', async () => {
  const api = await start();
  for (const path of ['/api/crews', '/api/crew', '/api/crew/join', '/api/crew/goal']) {
    const r = await api.call('OPTIONS', path, { headers: { origin: 'https://app.autorush.autos' } });
    assert.equal(r.headers.get('access-control-allow-origin'), 'https://app.autorush.autos', path);
  }
});
