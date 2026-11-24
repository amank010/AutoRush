import test from 'node:test';
import assert from 'node:assert/strict';
import { RENEW_AFTER_DAYS, SESSION_DAYS, shouldRenew, signSession, verifySession } from '../src/auth/session.js';
import { encodeJson } from '../src/lib/base64url.js';

const SECRET = 'a-session-secret-of-at-least-thirty-two-characters';
const DAY = 86_400_000;

test('a session token names the player and their token generation', async () => {
  const token = await signSession({ playerId: 'p-1', gen: 3 }, SECRET);
  const session = await verifySession(token, SECRET);
  assert.equal(session.playerId, 'p-1');
  assert.equal(session.gen, 3);
});

test('a token signed with another secret, or changed, is refused', async () => {
  const token = await signSession({ playerId: 'p-1', gen: 0 }, SECRET);
  assert.equal(await verifySession(token, SECRET + 'x'), null);
  const [header, , signature] = token.split('.');
  const other = encodeJson({ sub: 'p-2', gen: 0, iat: 1, exp: 9e9 });
  assert.equal(await verifySession(`${header}.${other}.${signature}`, SECRET), null);
});

test(`a token lasts ${SESSION_DAYS} days`, async () => {
  const issued = Date.parse('2026-01-01T00:00:00Z');
  const token = await signSession({ playerId: 'p', gen: 0 }, SECRET, issued);
  assert.ok(await verifySession(token, SECRET, issued + (SESSION_DAYS - 1) * DAY));
  assert.equal(await verifySession(token, SECRET, issued + (SESSION_DAYS + 1) * DAY), null);
});

test(`after ${RENEW_AFTER_DAYS} days a token is due for a fresh one`, async () => {
  const issued = Date.parse('2026-01-01T00:00:00Z');
  const session = await verifySession(await signSession({ playerId: 'p', gen: 0 }, SECRET, issued), SECRET, issued);
  assert.equal(shouldRenew(session, issued + DAY), false);
  assert.equal(shouldRenew(session, issued + (RENEW_AFTER_DAYS + 1) * DAY), true);
});

test('rubbish and unsigned tokens are refused', async () => {
  for (const token of [undefined, '', 'a.b', 'a.b.c', 'x'.repeat(2000)]) assert.equal(await verifySession(token, SECRET), null);
  const unsigned = `${encodeJson({ alg: 'none' })}.${encodeJson({ sub: 'p', gen: 0, iat: 1, exp: 9e9 })}.`;
  assert.equal(await verifySession(unsigned, SECRET), null);
});
