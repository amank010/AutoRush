import test from 'node:test';
import assert from 'node:assert/strict';
import { googleKeys, importJwks, InvalidTokenError, keysFor, verifyGoogleIdToken } from '../src/auth/google.js';
import { encodeJson } from '../src/lib/base64url.js';
import { createTestKeys, signIdToken, TEST_CLIENT_ID } from './helpers/google.js';

const keys = await createTestKeys();
const other = await createTestKeys(); // same key id, a different key: its signatures must fail
const trusted = await importJwks(keys.jwks);
const check = (token, options = {}) => verifyGoogleIdToken(token, { clientIds: [TEST_CLIENT_ID], keys: async () => trusted, ...options });
const rejects = (promise, reason) => assert.rejects(promise, (err) => err instanceof InvalidTokenError && err.reason === reason);

test('a valid token gives the Google identity', async () => {
  const identity = await check(await signIdToken(keys.privateJwk, { sub: '42', email: 'a@b.co', name: 'Asha Rao', given_name: 'Asha' }));
  assert.deepEqual(identity, {
    sub: '42',
    email: 'a@b.co',
    emailVerified: true,
    name: 'Asha Rao',
    givenName: 'Asha',
    picture: 'https://lh3.googleusercontent.com/a/test-racer',
  });
});

test('both of Google issuer spellings are accepted, others are not', async () => {
  await check(await signIdToken(keys.privateJwk, { iss: 'accounts.google.com' }));
  await rejects(check(await signIdToken(keys.privateJwk, { iss: 'https://evil.example' })), 'issuer');
});

test('a token for another app is refused', async () => {
  await rejects(check(await signIdToken(keys.privateJwk, { aud: 'someone-else.apps.googleusercontent.com' })), 'audience');
  // (an audience list is fine if it includes ours)
  await check(await signIdToken(keys.privateJwk, { aud: ['x', TEST_CLIENT_ID] }));
});

test('expired, future and not-yet-valid tokens are refused (a minute of clock skew is allowed)', async () => {
  const now = Math.floor(Date.now() / 1000);
  await rejects(check(await signIdToken(keys.privateJwk, { exp: now - 120 })), 'expired');
  await check(await signIdToken(keys.privateJwk, { exp: now - 30 }));
  await rejects(check(await signIdToken(keys.privateJwk, { iat: now + 600 })), 'issued in the future');
  await rejects(check(await signIdToken(keys.privateJwk, { nbf: now + 600 })), 'not yet valid');
});

test('a token signed by any other key is refused', async () => {
  await rejects(check(await signIdToken(other.privateJwk)), 'signature');
  await rejects(check(await signIdToken({ ...other.privateJwk, kid: 'nobody' })), 'unknown key');
});

test('a token whose payload was changed after signing is refused', async () => {
  const [header, , signature] = (await signIdToken(keys.privateJwk, { sub: '1' })).split('.');
  const forged = encodeJson({ iss: 'https://accounts.google.com', aud: TEST_CLIENT_ID, sub: '2', exp: 9e9 });
  await rejects(check(`${header}.${forged}.${signature}`), 'signature');
});

test('unsigned and HMAC tokens are refused before any key is looked at', async () => {
  const payload = encodeJson({ iss: 'https://accounts.google.com', aud: TEST_CLIENT_ID, sub: '1', exp: 9e9 });
  await rejects(check(`${encodeJson({ alg: 'none', kid: 'x' })}.${payload}.`), 'algorithm');
  await rejects(check(`${encodeJson({ alg: 'HS256', kid: 'x' })}.${payload}.c2ln`), 'algorithm');
});

test('rubbish is refused as malformed, not crashed on', async () => {
  for (const token of ['', 'abc', 'a.b', 'a.b.c.d', '!!.??.**', 'x'.repeat(5000), null, 42]) await rejects(check(token), 'malformed');
});

test('a missing subject is refused', async () => {
  await rejects(check(await signIdToken(keys.privateJwk, { sub: '' })), 'subject');
});

test('an unknown key id makes it fetch the keys again once (Google rotates them)', async () => {
  let calls = 0;
  const rotating = async ({ refresh } = {}) => {
    calls++;
    return refresh ? trusted : new Map();
  };
  await check(await signIdToken(keys.privateJwk), { keys: rotating });
  assert.equal(calls, 2);
});

test('only a non-https picture is dropped', async () => {
  const identity = await check(await signIdToken(keys.privateJwk, { picture: 'http://insecure.example/p.png' }));
  assert.equal(identity.picture, null);
});

test('test keys are only ever used for requests to this machine', async () => {
  assert.equal(keysFor({ testJwks: keys.jwks, hostname: 'autorush.autos' }), googleKeys);
  assert.equal(keysFor({ testJwks: null, hostname: '127.0.0.1' }), googleKeys);
  const local = keysFor({ testJwks: keys.jwks, hostname: '127.0.0.1' });
  assert.notEqual(local, googleKeys);
  assert.ok((await local()).has(keys.privateJwk.kid));
});
