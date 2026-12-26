import test from 'node:test';
import assert from 'node:assert/strict';
import { placeLang, deviceLang, talkLang, findPlace, savedPlace, TALK_LANGS, LANG_NAMES } from '../progress/talkLang.js';
import { TALKS, NOTES, PRESS, CHROME, SCRIPT, LANGS_WRITTEN, TOUR, WIN_LINES, TAP, lineHtml, guideName } from './guideLines.js';
import { placePanel, ART } from './guide.js';
import { STEPS, placeTip } from './tour.js';
import { AFTER, LESSON, pickPrey, inPlace, talkFor, Lessons, STAGE_WAIT, PRE_REACH } from '../race/Lessons.js';
import { AIDriver } from '../vehicles/AIDriver.js';
import { wheelStep } from './wheelRows.js';

test('Rani and Ustaad talk in the state\'s language: Hinglish in Delhi, Tamil, Telugu, Kannada, Marathi, Bahasa; English elsewhere', () => {
  const want = { DL: 'hi', UP: 'hi', HR: 'hi', TN: 'ta', PY: 'ta', AP: 'te', TG: 'te', KA: 'kn', MH: 'mr', KL: 'en' };
  for (const [state, lang] of Object.entries(want)) assert.equal(placeLang('IN', state), lang, state);
  assert.equal(placeLang('in', null), 'hi', 'India, state unknown');
  assert.equal(placeLang('ID', 'JB'), 'id');
  assert.equal(placeLang('US', 'CA'), null);
  // a phone set to a regional language counts first; then the place; then Hindi; then the clock
  assert.equal(talkLang('auto', { place: { country: 'IN', region: 'DL' }, langs: ['ta-IN', 'en'] }), 'ta');
  assert.equal(talkLang('auto', { place: { country: 'IN', region: 'TN' }, langs: ['hi-IN'] }), 'ta', 'a Hindi phone in Chennai: Tamil');
  assert.equal(talkLang('auto', { place: null, langs: ['hi-IN'] }), 'hi');
  assert.equal(talkLang('auto', { place: null, langs: ['en-IN'], zone: 'Asia/Kolkata' }), 'hi');
  assert.equal(talkLang('auto', { place: null, langs: ['en-GB'], zone: 'Europe/London' }), 'en');
  assert.equal(talkLang('auto', { place: null, langs: ['in-ID'] }), 'id', "Indonesian's old code");
  assert.equal(deviceLang(['en-IN']), null, "India's English isn't Indonesian");
  // outside India: English, never Hinglish (the user's rule, 11 Dec), even on a Hindi phone
  for (const [country, region, zone] of [['US', 'CA', 'America/Los_Angeles'], ['GB', 'ENG', 'Europe/London'], ['AE', 'DU', 'Asia/Dubai'], ['JP', '13', 'Asia/Tokyo'], ['PK', 'PB', 'Asia/Karachi'], ['LK', '1', 'Asia/Colombo']]) {
    assert.equal(talkLang('auto', { place: { country, region }, langs: ['en-US'], zone }), 'en', country);
    assert.equal(talkLang('auto', { place: { country, region }, langs: ['hi-IN', 'en'], zone }), 'en', `${country}, a Hindi phone`);
  }
  assert.equal(talkLang('auto', { place: null, langs: ['hi-IN'], zone: 'America/New_York' }), 'en', 'no answer from the API, a US clock');
  assert.equal(talkLang('auto', { place: { country: 'US', region: 'CA' }, langs: ['en-GB', 'en'], zone: 'Asia/Kolkata' }), 'en', 'the place beats the clock: ?where=US-CA tried from India');
  assert.equal(talkLang('auto', { place: { country: 'ID' }, langs: ['en'], zone: 'Asia/Kolkata' }), 'id');
  assert.equal(talkLang('auto', { place: { country: 'US' }, langs: ['ta-IN'] }), 'ta', 'a phone set to Tamil reads Tamil anywhere');
  assert.equal(talkLang('auto', { place: { country: 'IN', region: 'DL' }, langs: ['hi-IN'], zone: 'America/New_York' }), 'hi', "in India: the place's");
  // picked in Settings: that, wherever the player is
  assert.equal(talkLang('kn', { place: { country: 'ID' } }), 'kn');
  assert.equal(talkLang('nonsense', { place: { country: 'IN', region: 'MH' } }), 'mr');
  for (const l of TALK_LANGS) assert.ok(LANG_NAMES[l], l);
});

test('where the player is: asked of the API once a week, kept; no answer is no harm', async () => {
  const saved = {};
  const store = (k, v) => (v === undefined ? saved[k] : (saved[k] = v));
  let calls = 0;
  const ok = async (url) => {
    calls++;
    assert.equal(url, 'https://autorush.autos/api/where');
    return { ok: true, json: async () => ({ country: 'IN', region: 'TN' }) };
  };
  const t0 = Date.UTC(2026, 11, 10);
  assert.deepEqual(await findPlace({ store, base: 'https://autorush.autos', fetchImpl: ok, now: t0 }), { country: 'IN', region: 'TN' });
  assert.deepEqual(await findPlace({ store, base: 'https://autorush.autos', fetchImpl: ok, now: t0 + 6 * 864e5 }), { country: 'IN', region: 'TN' });
  assert.equal(calls, 1, 'kept for the week');
  assert.equal(savedPlace(store, t0 + 8 * 864e5), null, 'stale after it');
  await findPlace({ store, base: 'https://autorush.autos', fetchImpl: ok, now: t0 + 8 * 864e5 });
  assert.equal(calls, 2);
  // offline, or a portal in the way
  const none = {};
  const bare = (k, v) => (v === undefined ? none[k] : (none[k] = v));
  assert.equal(await findPlace({ store: bare, fetchImpl: async () => { throw new Error('offline'); } }), null);
  assert.equal(await findPlace({ store: bare, fetchImpl: async () => ({ ok: false }) }), null);
  assert.equal(none.talkWhere, undefined, 'nothing kept');
  // (tests: ?where=IN-KA)
  assert.deepEqual(await findPlace({ store: bare, override: 'in-ka' }), { country: 'IN', region: 'KA' });
});

test('every line is written in every language, each with the same badges and keys as the English', () => {
  const tokens = (s) => (s.match(/\{(N2O|key|press)\}/g) || []).sort().join(',');
  const all = [...Object.entries(TALKS).flatMap(([k, pages]) => pages.map((p, i) => [`${k}.${i}`, p])), ...Object.entries(NOTES)];
  assert.ok(all.length >= 11);
  for (const [name, p] of all) {
    for (const lang of LANGS_WRITTEN) {
      const line = p.say[lang];
      assert.ok(typeof line === 'string' && line.length > 8, `${name} in ${lang}`);
      assert.equal(tokens(line), tokens(p.say.en), `${name} in ${lang}: the same {…}`);
      assert.ok(line.length < 150, `${name} in ${lang}: short enough for a balloon`);
    }
    if (p.who) assert.ok(['rani', 'ustaad'].includes(p.who));
    const art = p.who === 'ustaad' ? 'ustaad' : `rani-${p.face || 'point'}`;
    assert.ok(ART[art], `${name}: a picture for ${art}`);
  }
  for (const lang of LANGS_WRITTEN) {
    assert.ok(PRESS[lang]?.key && PRESS[lang]?.tap, lang);
    assert.ok(CHROME[lang]?.more && CHROME[lang]?.moreKey && CHROME[lang]?.close, lang);
    assert.ok(SCRIPT[lang], lang);
  }
  assert.deepEqual([...LANGS_WRITTEN].sort(), [...TALK_LANGS].sort(), 'Settings offers what is written');
  // the drift: Rani on the meter, then on the key (the user, 10 Dec: Rani tells the nitro)
  assert.deepEqual(TALKS.drift.map((p) => [p.who, p.focus]), [['rani', 'meter'], ['rani', 'nitro']]);
  // nitro: Rani, the key, then the auto to ram; weapons, grenades, mines: Ustaad, the fire button first
  assert.deepEqual(TALKS.nitro.map((p) => [p.who, p.focus]), [['rani', 'nitro'], ['rani', 'prey']]);
  for (const k of ['weapon', 'grenade', 'mine']) {
    assert.ok(TALKS[k].every((p) => p.who === 'ustaad'), k);
    assert.equal(TALKS[k][0].focus, 'fire', k);
  }
  assert.match(TALKS.grenade[0].say.en, /BEHIND/);
  assert.match(TALKS.mine[0].say.en, /BEHIND/);
  assert.match(TALKS.weapon[0].say.en, /ahead/);
  // every talk with a lesson after it has one (race/Lessons.js)
  for (const k of Object.keys(AFTER)) assert.ok(TALKS[k], k);
});

test('a line as HTML: N₂O lit, the key a key, the word for pressing it by language and screen', () => {
  const ustaad = TALKS.drift[1].say;
  const en = lineHtml(ustaad, 'en', { key: 'SPACE', tap: false });
  assert.match(en, /Press <kbd class="gl-chip gl-key">SPACE<\/kbd>/);
  const tap = lineHtml(ustaad, 'en', { key: 'N₂O', tap: true });
  assert.match(tap, /Tap <kbd class="gl-chip gl-key">N<sub>2<\/sub>O<\/kbd>/);
  assert.match(lineHtml(ustaad, 'hi', { key: 'X' }), /<kbd class="gl-chip gl-key">X<\/kbd> dabao/);
  assert.match(lineHtml(TALKS.drift[0].say, 'ta', {}), /<mark class="gl-chip gl-n2o">N<sub>2<\/sub>O<\/mark>/);
  assert.doesNotMatch(lineHtml({ en: 'a <b> & {key}' }, 'xx', { key: '<i>' }), /<b>|<i>/, 'escaped');
});

const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const charBox = (L, H) => ({ x: L.char.x, y: H - L.char.bottom - L.char.h, w: L.char.w, h: L.char.h });

test('the panel never stands its character on what it lights up: a computer, a phone on its side, a phone upright', () => {
  // (the N₂O button where the HUD has it, measured 10 Dec)
  const cases = [
    { W: 1280, H: 720, focus: { x: 24, y: 606, w: 84, h: 102 } },
    { W: 1920, H: 1080, focus: { x: 36, y: 909, w: 126, h: 140 } },
    { W: 844, H: 390, focus: { x: 657, y: 205, w: 80, h: 80 } },
    { W: 390, H: 844, focus: { x: 209, y: 665, w: 78, h: 78 } },
    { W: 1280, H: 720, focus: null },
  ];
  for (const { W, H, focus } of cases) {
    for (const [side, art] of [['left', 'rani-whoa'], ['right', 'ustaad'], ['left', 'rani-cheer']]) {
      const L = placePanel({ W, H, side, aspect: ART[art].w, focus });
      const c = charBox(L, H);
      const tag = `${W}×${H} ${art}`;
      if (focus) assert.ok(!overlaps(c, focus), `${tag}: clear of the lit button (${JSON.stringify(c)})`);
      assert.ok(c.h >= 120 && c.y >= -1, `${tag}: big, and on the screen`);
      assert.ok(c.x > -c.w * 0.34 && c.x + c.w < W + c.w * 0.34, `${tag}: mostly on the screen`);
      assert.ok(L.balloon.x >= 0 && L.balloon.x + L.balloon.w <= W, `${tag}: the balloon inside the screen`);
      assert.ok(L.balloon.w >= 200, `${tag}: room for a line`);
      if (!L.portrait) assert.ok(L.balloon.tail === 'left' ? L.balloon.x >= c.x + c.w * 0.5 : L.balloon.x + L.balloon.w <= c.x + c.w * 0.5, `${tag}: the balloon beside the speaker`);
    }
  }
});

test("Rani's tour: every step's line in every language, with the same blanks; each section in and out the same way; START RACE last", () => {
  // ({tap} or {Tap}: the same word, its capital wherever a sentence starts with it in that language)
  const tokens = (s) => (s.match(/\{(tap|Tap|name|N2O|key|press)\}/g) || []).map((t) => t.toLowerCase()).sort().join(',');
  const ids = new Set();
  for (const st of STEPS) {
    assert.ok(!ids.has(st.id), `${st.id} once`);
    ids.add(st.id);
    const keys = st.id === 'hello' ? ['hello', 'helloWin'] : st.id === 'start' ? ['start', 'startUnlock'] : [st.line || st.id];
    for (const key of keys) {
      const say = TOUR[key];
      assert.ok(say, `${st.id}: its line ${key}`);
      for (const lang of LANGS_WRITTEN) {
        assert.ok(typeof say[lang] === 'string' && say[lang].length > 8, `${key} in ${lang}`);
        assert.equal(tokens(say[lang]), tokens(say.en), `${key} in ${lang}: the same {…}`);
        assert.ok(say[lang].length < 170, `${key} in ${lang}: short enough for the balloon`);
      }
    }
    assert.ok(ART[`rani-${st.face || 'point'}`], `${st.id}: Rani's face`);
    if (!st.big) assert.ok(st.focus?.length, `${st.id}: something lit`);
    if ((st.line || st.id) === 'back') assert.ok(st.tap && st.name, `${st.id}: the button it names is the one to tap`);
  }
  // a section: its button on the home tapped first, then its own screen's steps, the last of them tapped back out
  const groups = [...new Set(STEPS.filter((s) => s.group).map((s) => s.group))];
  assert.deepEqual(groups, ['online', 'garage', 'missions', 'ranks', 'crew', 'settings', 'setup']);
  for (const g of groups) {
    const run = STEPS.filter((s) => s.group === g);
    const at = STEPS.findIndex((s) => s.group === g);
    assert.deepEqual(STEPS.slice(at, at + run.length), run, `${g}: its steps together`);
    assert.ok(run[0].tap && run[0].at === 'home', `${g}: in from the home`);
    assert.ok(run.at(-1).tap && run.at(-1).at !== 'home', `${g}: and back out`);
  }
  assert.equal(STEPS[0].id, 'hello');
  assert.ok(STEPS.find((s) => s.id === 'menu').tap, 'from the results to the home: the player taps MENU');
  assert.deepEqual([STEPS.at(-1).id, STEPS.at(-1).tap], ['start', true]);
  for (const lang of LANGS_WRITTEN) {
    assert.ok(TAP[lang]?.key && TAP[lang]?.tap, lang);
    assert.ok(CHROME[lang]?.tapIt && CHROME[lang]?.clickIt && CHROME[lang]?.skip, lang);
    assert.equal(WIN_LINES[lang]?.length, 5, `${lang}: five ways to say well done`);
    assert.ok(WIN_LINES[lang].every((l) => l.length > 8 && l.length < 90), lang);
  }
  // a player back for another visit: her hello by name, then who she is; the tour's other lines for a
  // signed-in player and for Indonesia
  for (const key of ['welcome', 'welcomeAnon', 'welcomeNew', 'welcomeTour', 'signedIn', 'countryId', 'countryTh']) {
    for (const lang of LANGS_WRITTEN) {
      const say = TOUR[key]?.[lang];
      assert.ok(typeof say === 'string' && say.length > 8 && say.length < 170, `${key} in ${lang}`);
      assert.equal(say.includes('{who}'), key === 'welcome', `${key} in ${lang}: the name only in the hello by name`);
      assert.equal(tokens(say), tokens(TOUR[key].en), `${key} in ${lang}: the same {…}`);
    }
  }
  assert.equal(lineHtml(TOUR.welcome, 'en', { who: 'Aman' }), 'Hi <b class="gl-who">Aman</b>! Welcome back to Auto Rush!');
  // (a name is the player's own words: escaped, and never read for blanks or "$&")
  assert.equal(lineHtml(TOUR.welcome, 'en', { who: '<i>{tap} $& {N2O}' }), 'Hi <b class="gl-who">&lt;i&gt;{tap} $&amp; {N2O}</b>! Welcome back to Auto Rush!');
  assert.equal(lineHtml(TOUR.back, 'en', { tap: true, name: 'CLOSE' }), 'Tap <b class="gl-btn">CLOSE</b> to go on.');
  assert.equal(lineHtml(TOUR.menu, 'en', {}), 'Now click MENU and I&#39;ll show you the home screen.');
  // Settings → Guide: Ustaad in Rani's place, her lines his, said as a man
  assert.equal(lineHtml(TOUR.hello, 'en', { host: 'ustaad' }), 'Your first race, done! I&#39;m Ustaad. I&#39;ll show you round Auto Rush, step by step.');
  assert.match(lineHtml(TOUR.hello, 'hi', { host: 'ustaad' }), /Main Ustaad hoon\. .*dikhata hoon\.$/);
  assert.match(lineHtml(TOUR.welcomeTour, 'mr', { host: 'ustaad' }), /^मी उस्ताद\. .*दाखवतो\.$/);
  assert.match(lineHtml(TOUR.hello, 'ta', { host: 'ustaad' }), /நான் உஸ்தாத்\./);
  assert.equal(lineHtml(TOUR.hello, 'hi', {}), lineHtml(TOUR.hello, 'hi', { host: 'rani' }));
  for (const lang of LANGS_WRITTEN) {
    for (const [k, say] of Object.entries(TOUR)) {
      const his = lineHtml(say, lang, { host: 'ustaad' });
      assert.doesNotMatch(his, /Rani|ராணி|రాణి|ರಾಣಿ|राणी|dikhati|दाखवते/, `${k} ${lang}`);
    }
    for (const n of Object.values(NOTES)) assert.doesNotMatch(lineHtml(n.say, lang, { host: 'ustaad' }), /Rani|dikhati|दाखवते/);
    // (on his own, he never says "Ustaad and I")
    for (const k of ['settingsTalkSolo', 'startSolo']) assert.doesNotMatch(TOUR[k][lang], /Ustaad|உஸ்தாத|ఉస్తాద్|ಉಸ್ತಾದ್|उस्ताद|Rani/, `${k} ${lang}`);
  }
  // in Bahasa he's Raka, never Ustaad (in Indonesia an ustadz is a religious teacher: the user's call, 11 Dec)
  assert.equal(guideName('ustaad', 'id'), 'Raka');
  assert.equal(guideName('ustaad', 'hi'), 'Ustaad');
  assert.equal(guideName('rani', 'id'), 'Rani');
  const bahasa = [...Object.values(TALKS).flat().map((p) => p.say), ...Object.values(NOTES).map((n) => n.say), ...Object.values(TOUR)];
  for (const say of bahasa) for (const host of ['rani', 'ustaad']) assert.doesNotMatch(lineHtml(say, 'id', { host }), /Usta/i, say.id);
  for (const l of WIN_LINES.id) assert.doesNotMatch(l, /Usta/i);
  assert.match(lineHtml(TOUR.hello, 'id', { host: 'ustaad' }), /Aku Raka\./);
  // the English lines are all English (no Hinglish for a player outside India)
  for (const t of Object.values(TALKS)) for (const p of t) assert.doesNotMatch(p.say.en, /Udd gaye|Shabaash|Arre|bhai/i);
  for (const l of WIN_LINES.en) assert.doesNotMatch(l, /Shabaash/);
  assert.match(lineHtml(TOUR.online, 'hi', { tap: true }), /Tap karo!$/);
});

test("the tour's balloon goes by what's lit, never over it where there's room, always on the screen", () => {
  const screens = [
    [1280, 720],
    [1920, 1080],
    [844, 390],
    [390, 844],
    [360, 640],
  ];
  for (const [W, H] of screens) {
    const holes = [
      { x: W - 200, y: 8, w: 90, h: 40 }, // a chip in the top bar
      { x: 10, y: H - 70, w: 70, h: 60 }, // a button in the bottom bar
      { x: W * 0.3, y: H * 0.3, w: W * 0.4, h: H * 0.2 }, // a card in the middle
      { x: 8, y: H * 0.2, w: 160, h: H * 0.5 }, // a menu down the side
    ];
    const bw = Math.min(430, W - 20);
    const bh = W < 500 ? 150 : 120;
    for (const hole of holes) {
      const P = placeTip({ W, H, hole, bw, bh });
      const tag = `${W}×${H} ${JSON.stringify(hole)}`;
      assert.ok(P.x >= 0 && P.x + bw <= W && P.y >= 0 && P.y + bh <= H, `${tag}: on the screen (${JSON.stringify(P)})`);
      const clear = !(P.x < hole.x + hole.w && P.x + bw > hole.x && P.y < hole.y + hole.h && P.y + bh > hole.y);
      if (P.tail !== 'none') assert.ok(clear, `${tag}: off what's lit`);
      if (P.tail === 'up' || P.tail === 'down') assert.ok(P.tx >= 24 && P.tx <= bw - 24, `${tag}: the tail along it`);
    }
  }
  // (a whole-screen panel lit: nowhere clear, so over its end with the most room)
  assert.equal(placeTip({ W: 390, H: 844, hole: { x: 10, y: 40, w: 370, h: 780 }, bw: 370, bh: 150 }).tail, 'none');
});

test('the rivals play along: who a lesson picks, and how it drives for it', () => {
  const at = (gap) => ({ v: { gap }, gap });
  const field = [at(-120), at(-30), at(40), at(90), at(400)];
  assert.equal(pickPrey('ram', field).gap, 40, 'ram: the nearest in front');
  assert.equal(pickPrey('shoot', field).gap, 40);
  assert.equal(pickPrey('tail', field).gap, -30, 'tail: the nearest behind');
  assert.equal(pickPrey('ram', [at(-30), at(-120)]).gap, -30, 'nobody in front: the nearest behind comes past');
  assert.equal(pickPrey('tail', [at(40), at(90)]).gap, 40, 'nobody behind: the nearest in front drops back');
  assert.equal(pickPrey('ram', [at(500), at(-400)]), null, 'nobody near enough');
  assert.equal(pickPrey('nope', field), null);
  assert.deepEqual(Object.values(AFTER).sort(), ['ram', 'shoot', 'tail', 'tail']);
  for (const k of Object.keys(LESSON)) assert.ok(LESSON[k].time >= 20, `${k}: time to do it in`);

  const plan = (kind, gap, { ps = 30, d = 2, pd = 0, weapon = 'mg' } = {}) =>
    AIDriver.prototype._lessonPlan.call({ lesson: { kind, d }, v: { progress: 100 + gap, proj: { d } } }, 0.1, 0, { speed: ps, progress: 100, proj: { d: pd }, arms: { weapon } });
  // ram: in front, slowed to a little over half the player's speed (closing fast enough for a takedown), no nitro
  const ram = plan('ram', 40);
  assert.ok(ram.cap > 12 && ram.cap < 30 * 0.6 && 30 - ram.cap > 6.5 && !ram.nitro, JSON.stringify(ram));
  assert.ok(Math.abs(ram.d) < 2, 'edging toward the player\'s line');
  assert.ok(plan('ram', -3).nitro, 'the player just got by it: back past on nitro');
  // behind the player still: past it first, out of its way, on nitro
  const behind = plan('ram', -40, { d: 0.5 });
  assert.ok(behind.cap === Infinity && behind.nitro && Math.abs(behind.d - 0) > 3, JSON.stringify(behind));
  // shoot: held about 16 m in front, at the player's pace
  assert.ok(plan('shoot', 16).cap === 30);
  assert.ok(plan('shoot', 30).cap < 30, 'too far in front: slower, for the player to close');
  assert.ok(plan('shoot', 8).cap > 30, 'too near: a little quicker');
  // tail: up onto the player's line behind it; further back for a mine, which arms as it's laid
  const g = plan('tail', -11);
  assert.ok(g.d === 0 && Math.abs(g.cap - 30) < 0.01, JSON.stringify(g));
  const mine = plan('tail', -11, { weapon: 'mine' });
  assert.ok(mine.cap < 30, 'too close for a mine: it drops back');
  assert.ok(plan('tail', -120).nitro, 'well back: catches up on nitro');
  const front = plan('tail', 10);
  assert.ok(front.cap < 30 && Math.abs(front.d) >= 3, 'in front: off the gas and aside to let the player by');
});

test('a rival gets into place before each talk, then does its part; a talk says "that auto" only when there is one', () => {
  assert.deepEqual(['grenade', 'mine', 'mg', 'shotgun', 'rocket'].map(talkFor), ['grenade', 'mine', 'weapon', 'weapon', 'weapon']);
  assert.ok(inPlace('ram', 20, true) && !inPlace('ram', 20, false) && !inPlace('ram', 4, true) && !inPlace('ram', 60, true), 'in front, close, on the screen');
  assert.ok(inPlace('tail', -15) && !inPlace('tail', 10) && !inPlace('tail', -40), 'close behind');
  assert.ok(STAGE_WAIT > 3 && PRE_REACH > 100);
  // the talks: a page about the rival only with one in place, another without
  for (const key of ['nitro', 'grenade', 'mine']) assert.ok(TALKS[key].some((p) => p.need === 'prey'), `${key}: a page for the rival in place`);
  for (const key of ['grenade', 'mine']) assert.ok(TALKS[key].some((p) => p.need === 'alone'), `${key}: a page for no rival`);
  // a race: the nitro talk's rival, 30 m ahead
  const player = { progress: 100, speed: 30, proj: { s: 100 }, pos: { y: 0 }, arms: { weapon: 'mg' } };
  const v = { progress: 130, proj: { d: 1 }, pos: { y: 0 } };
  const drv = { lesson: null };
  const game = { player, ai: new Map([[v, drv]]), state: 'race', net: null };
  const L = new Lessons(game, { seen: () => true });
  assert.equal(L.stage('nope'), false);
  assert.ok(L.stage('nitro'));
  assert.deepEqual(drv.lesson, { kind: 'ram', d: 1, stage: true });
  assert.ok(L.ready, 'in place: the talk can come');
  assert.ok(!L.holds('nitro') && L.holds('weapon'), 'its own talk may come, no other');
  assert.ok(L.stage('nitro'), 'asked again: the same one');
  assert.ok(L.go('nitro'));
  assert.equal(drv.lesson.stage, false);
  assert.ok(L.holds('nitro'), 'doing its part: no talk over it');
  L.update(LESSON.ram.time + 1);
  assert.equal(L.now, null);
  assert.equal(drv.lesson, null, 'back to racing as itself');
  // ahead of a weapon station: it waits for the pickup, and gives up once the player has gone by without it
  const item = { s: 150, active: true };
  assert.ok(L.stage('weapon', { now: false, item }));
  assert.equal(L.now.wait, null);
  player.proj.s = 140;
  L.update(0.1);
  assert.ok(L.now, 'still coming up to it');
  player.proj.s = 170;
  L.update(0.1);
  assert.equal(L.now, null, 'gone by: another time');
  // staged for the nitro talk, a rival holds about LESSON.ram.hold m in front at the player's pace
  const plan = (gap) => AIDriver.prototype._lessonPlan.call({ lesson: { kind: 'ram', d: 0, stage: true }, v: { progress: 100 + gap, proj: { d: 0 } } }, 0.1, 0, { speed: 30, progress: 100, proj: { d: 0 }, arms: {} });
  assert.ok(Math.abs(plan(LESSON.ram.hold).cap - 30) < 0.01 && plan(60).cap < 30 && plan(10).cap > 30, 'held in front, waiting for the talk');
});

test('a mouse wheel turns into how far along a row', () => {
  const row = { clientWidth: 600 };
  assert.equal(wheelStep({ deltaY: 100, deltaMode: 0 }, row), 100);
  assert.equal(wheelStep({ deltaY: -3, deltaMode: 1 }, row), -96);
  assert.equal(wheelStep({ deltaY: 1, deltaMode: 2 }, row), 600);
});
