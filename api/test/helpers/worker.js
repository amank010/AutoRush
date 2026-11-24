/**
 * The API running in this process, the way Cloudflare runs it: requests in,
 * responses out, over a fresh in-memory database.
 */
import worker from '../../src/index.js';
import { createD1 } from './d1.js';
import { createTestKeys, signIdToken, TEST_CLIENT_ID } from './google.js';

export const TEST_SECRET = 'test-session-secret-that-is-long-enough-0123456789';

let sharedKeys = null; // (RSA keys are slow to make: one pair serves every test)

/**
 * { env, db, call, signIn, idToken, settle }
 *   call(method, path, { body, token, host, headers }) → { status, headers, body }
 *   signIn(claims) → the sign-in answer's body (throws unless 200)
 *   settle() → waits for work the Worker left running after answering
 */
export async function startApi({ env: overrides = {} } = {}) {
  sharedKeys ??= await createTestKeys();
  const db = createD1();
  const env = { DB: db, GOOGLE_CLIENT_ID: TEST_CLIENT_ID, SESSION_SECRET: TEST_SECRET, TEST_JWKS: sharedKeys.jwks, ...overrides };
  const pending = [];
  const ctx = { waitUntil: (promise) => pending.push(promise) };

  const call = async (method, path, { body, token, host = '127.0.0.1', headers = {} } = {}) => {
    const init = { method, headers: { ...headers } };
    if (body !== undefined) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
      init.headers['content-type'] ??= 'application/json';
    }
    if (token) init.headers.authorization = `Bearer ${token}`;
    const response = await worker.fetch(new Request(`http://${host}${path}`, init), env, ctx);
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  };
  const idToken = (claims) => signIdToken(sharedKeys.privateJwk, claims);
  const signIn = async (claims) => {
    const res = await call('POST', '/api/auth/google', { body: { credential: await idToken(claims) } });
    if (res.status !== 200) throw new Error(`sign-in answered ${res.status}: ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const settle = () => Promise.all(pending.splice(0));
  return { env, db, call, signIn, idToken, settle, keys: sharedKeys };
}
