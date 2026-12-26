import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstCity, homeCountry } from './homeCountry.js';
import { normalizeSettings } from './settingsData.js';

test("the player's country by the device's clock, else its language, else India", () => {
  const at = (zone, ...langs) => homeCountry({ zone, langs });
  assert.equal(at('Asia/Bangkok', 'en-GB'), 'th');
  assert.equal(at('Asia/Jakarta', 'en-US'), 'id');
  assert.equal(at('Asia/Kolkata', 'th-TH'), 'in');
  assert.equal(at('Europe/Berlin', 'th-TH', 'de'), 'th');
  assert.equal(at('Europe/Berlin', 'id-ID'), 'id');
  assert.equal(at('Europe/Berlin', 'de-DE'), 'in');
});

test("a first visit starts in the player's own country", () => {
  assert.equal(firstCity('th', { kept: null }), 'bangkok');
  assert.equal(firstCity('id', { kept: undefined }), 'bandung');
  assert.equal(firstCity('in', {}), 'gurugram');
  // (settings kept before any city was: a volume moved on the loading screen)
  assert.equal(firstCity('th', { kept: { musicVol: 3 } }), 'bangkok');
  // (the city the settings' reader puts in for a new player is nobody's pick: with it, every first
  // visit started in Gurugram)
  assert.equal(normalizeSettings(null).city, 'gurugram');
});

test('and after that the city is theirs', () => {
  assert.equal(firstCity('th', { kept: { city: 'gurugram' } }), null);
  assert.equal(firstCity('th', { kept: null, races: 1 }), null);
});
