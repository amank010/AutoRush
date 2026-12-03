import { HttpError } from '../http.js';

/** An ADMIN_TOKEN shorter than this leaves the admin addresses switched off. */
export const MIN_ADMIN_TOKEN = 24;

/** The admin addresses exist only once a long enough ADMIN_TOKEN is set: before that, a plain 404. */
export function assertAdminOn(config) {
  if (config.adminToken.length < MIN_ADMIN_TOKEN) throw new HttpError(404, 'not_found', 'There is no such API address.');
}

/** Throws 401 unless the request carries `Authorization: Bearer <ADMIN_TOKEN>`. */
export async function requireAdmin(request, { config }) {
  assertAdminOn(config);
  const given = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '')?.[1] ?? '';
  if (!(await sameSecret(given, config.adminToken))) throw new HttpError(401, 'bad_admin_token', 'That admin password isn’t right.');
}

/** Whether two strings are equal, taking the same time however much of them matches. */
export async function sameSecret(a, b) {
  const encoder = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', encoder.encode(s))));
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}
