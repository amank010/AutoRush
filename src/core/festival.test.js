import test from 'node:test';
import assert from 'node:assert/strict';
import { festivalNow } from './festival.js';

const at = (iso) => Date.parse(iso);

test('Diwali comes and goes by itself, by the date in India', () => {
  assert.equal(festivalNow(null, at('2026-11-04T18:00:00Z')), null, '11:30 PM on the 4th in India: not yet');
  assert.equal(festivalNow(null, at('2026-11-04T19:00:00Z')), 'diwali', '12:30 AM on the 5th in India');
  assert.equal(festivalNow(null, at('2026-11-08T12:00:00Z')), 'diwali');
  assert.equal(festivalNow(null, at('2026-11-11T18:00:00Z')), 'diwali', '11:30 PM on the 11th in India');
  assert.equal(festivalNow(null, at('2026-11-11T19:00:00Z')), null, 'past midnight in India: over');
  assert.equal(festivalNow(null, at('2027-11-08T12:00:00Z')), null, 'a new year needs its own dates');
});

test('the address can ask for it, or turn it off', () => {
  const later = at('2027-01-01T00:00:00Z');
  assert.equal(festivalNow(new URLSearchParams('festival=diwali'), later), 'diwali');
  assert.equal(festivalNow(new URLSearchParams('festival=off'), at('2026-11-08T12:00:00Z')), null);
  assert.equal(festivalNow(new URLSearchParams('festival=holi'), at('2026-11-08T12:00:00Z')), null);
});
