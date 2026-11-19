import test from 'node:test';
import assert from 'node:assert/strict';
import { Cup, CUP_MIN, cupLength, suggestTrack } from './Cup.js';
import { CITIES, cityLadder } from '../track/layouts/index.js';

for (const city of CITIES) {
  test(`${city.name} Cup with every track owned: one race on each, ties broken, prizes scaled`, () => {
    const tracks = cityLadder(city.id);
    const cup = new Cup(cupLength(tracks.length), ['Raju'], city.id);
    assert.equal(cup.length, Math.max(CUP_MIN, tracks.length));
    const raced = [];
    for (let i = 0; i < cup.length; i++) {
      const next = cup.suggest(tracks);
      assert.ok(!raced.includes(next) || raced.length >= tracks.length, `${next} again before every track was raced`);
      raced.push(next);
      assert.equal(cup.over, false);
      cup.record(i % 2 ? ['Raju', 'You'] : ['You', 'Raju'], 3, next);
    }
    assert.deepEqual(new Set(raced), new Set(tracks));
    assert.deepEqual(cup.raced, raced);
    assert.equal(cup.over, true);
    assert.equal(cup.race, cup.length);
    assert.equal(cup.bonus(1), 1500);
    assert.equal(cup.position(cup.length % 2 ? 'You' : 'Raju'), 1);
    const short = new Cup(cup.length, ['Raju'], city.id);
    for (let i = 0; i < short.length; i++) short.record(['You', 'Raju'], 1, tracks[0]);
    assert.equal(short.bonus(1), 750);
  });
}

test('a cup has one race per owned track, never fewer than three', () => {
  assert.equal(CUP_MIN, 3);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(cupLength), [3, 3, 3, 3, 4, 5]);
});

test('one owned track: every race of the cup is on it', () => {
  const cup = new Cup(cupLength(1), ['Raju'], 'gurugram');
  for (let i = 0; i < 3; i++) {
    assert.equal(cup.suggest(['cyber']), 'cyber');
    cup.record(['You', 'Raju'], 3, 'cyber');
  }
  assert.equal(cup.over, true);
});

test('two owned tracks in a three-race cup take turns', () => {
  const cup = new Cup(cupLength(2), ['Raju'], 'gurugram');
  const seen = [];
  while (!cup.over) {
    const t = cup.suggest(['cyber', 'nh48']);
    seen.push(t);
    cup.record(['You', 'Raju'], 3, t);
  }
  assert.deepEqual(seen, ['cyber', 'nh48', 'cyber']);
});

test('the suggestion skips a track the player picked themselves, and goes on from it', () => {
  const owned = ['cyber', 'nh48', 'mahipalpur'];
  const cup = new Cup(3, ['Raju'], 'gurugram');
  cup.record(['You', 'Raju'], 3, 'nh48'); // (the player picked NH-48 for the first race)
  assert.equal(cup.suggest(owned), 'mahipalpur');
  cup.record(['You', 'Raju'], 3, 'mahipalpur');
  assert.equal(cup.suggest(owned), 'cyber');
});

test('a new cup starts after the track raced last, and on the first when there is none', () => {
  const owned = ['cyber', 'nh48', 'mahipalpur'];
  assert.equal(suggestTrack(owned), 'cyber');
  assert.equal(suggestTrack(owned, [], 'mahipalpur'), 'cyber');
  assert.equal(suggestTrack(owned, [], 'cyber'), 'nh48');
  assert.equal(suggestTrack(owned, [], 'sansad'), 'cyber'); // (raced last in another city)
  assert.equal(suggestTrack([], [], null), null);
});

test('a track bought during a cup is suggested before one is raced again', () => {
  const cup = new Cup(3, ['Raju'], 'gurugram');
  cup.record(['You', 'Raju'], 3, 'cyber');
  assert.equal(cup.suggest(['cyber']), 'cyber');
  assert.equal(cup.suggest(['cyber', 'nh48']), 'nh48');
});
