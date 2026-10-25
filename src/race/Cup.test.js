import test from 'node:test';
import assert from 'node:assert/strict';
import { Cup } from './Cup.js';
import { CITIES, cityTracks } from '../track/layouts/index.js';

for (const city of CITIES) {
  test(`${city.name} Cup advances through every track, breaks ties and scales prizes`, () => {
    const tracks = cityTracks(city.id);
    const cup = new Cup(tracks, ['Raju'], city.id);
    for (let i = 0; i < tracks.length; i++) {
      assert.equal(cup.nextTrack, tracks[i]);
      assert.equal(cup.over, false);
      cup.record(i % 2 ? ['Raju', 'You'] : ['You', 'Raju'], 3);
    }
    assert.equal(cup.over, true);
    assert.equal(cup.race, tracks.length);
    assert.equal(cup.bonus(1), 1500);
    assert.equal(cup.position(tracks.length % 2 ? 'You' : 'Raju'), 1);
    const short = new Cup(tracks, ['Raju'], city.id);
    tracks.forEach(() => short.record(['You', 'Raju'], 1));
    assert.equal(short.bonus(1), 750);
  });
}
