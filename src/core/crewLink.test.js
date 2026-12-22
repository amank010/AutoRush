import test from 'node:test';
import assert from 'node:assert/strict';
import { takeCrewLink, wantCrew, wantedCrew } from './crewLink.js';

const tab = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

test('an invite link is kept for the tab until it is used', () => {
  const s = tab();
  assert.equal(takeCrewLink(new URLSearchParams(''), s), false);
  assert.equal(takeCrewLink(new URLSearchParams('crew=<script>'), s), false);
  assert.equal(takeCrewLink(new URLSearchParams('crew=abcd2345'), s), true);
  assert.deepEqual(wantedCrew(s), { invite: 'ABCD2345' });
  // (back from signing in, the address without it)
  assert.equal(takeCrewLink(new URLSearchParams(''), s), true);
  wantCrew({ id: 'abcdefghij', invite: undefined }, s);
  assert.deepEqual(wantedCrew(s), { id: 'abcdefghij' });
  wantCrew(null, s);
  assert.equal(wantedCrew(s), null);
});
