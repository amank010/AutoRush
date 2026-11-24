/**
 * Stand-ins for Google's sign-in: a signing key of our own, and the ID
 * tokens Google's button would hand the game, signed with it. The API trusts
 * these keys only when TEST_JWKS is set and the request is to this machine.
 *
 * Used by the API's own tests, and by scripts/api.mjs --test for the browser
 * tests (which read the key back from the file it writes).
 */
import { encode, encodeJson } from '../../src/lib/base64url.js';

export const TEST_CLIENT_ID = 'test-client.apps.googleusercontent.com';
export const TEST_KEY_ID = 'auto-rush-test-key';
const RS256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

/** A new key pair: { privateJwk, jwks } (jwks: the public half, as JSON text for TEST_JWKS). */
export async function createTestKeys(kid = TEST_KEY_ID) {
  const pair = await crypto.subtle.generateKey({ ...RS256, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const privateJwk = { ...(await crypto.subtle.exportKey('jwk', pair.privateKey)), kid };
  const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'RS256', use: 'sig' };
  return { privateJwk, jwks: JSON.stringify({ keys: [publicJwk] }) };
}

/**
 * An ID token for a made-up Google account, signed with `privateJwk`.
 * `claims` overrides any of the usual ones (sub, email, aud, exp…).
 */
export async function signIdToken(privateJwk, claims = {}, { clientId = TEST_CLIENT_ID } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: 'RS256', kid: privateJwk.kid, typ: 'JWT' });
  const payload = encodeJson({
    iss: 'https://accounts.google.com',
    aud: clientId,
    sub: '100000000000000000001',
    email: 'racer@example.com',
    email_verified: true,
    name: 'Test Racer',
    given_name: 'Test',
    picture: 'https://lh3.googleusercontent.com/a/test-racer',
    iat: now,
    exp: now + 3600,
    ...claims,
  });
  const key = await crypto.subtle.importKey('jwk', privateJwk, RS256, false, ['sign']);
  const signature = await crypto.subtle.sign(RS256, key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${encode(signature)}`;
}
