/**
 * Base64url without padding (RFC 4648 §5): how the parts of a JSON Web Token
 * are written.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Bytes (a Uint8Array or an ArrayBuffer) to base64url text. */
export function encode(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Base64url text to bytes. Throws a TypeError on anything else. */
export function decode(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new TypeError('not base64url');
  }
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const encodeText = (text) => encode(encoder.encode(text));
export const encodeJson = (value) => encodeText(JSON.stringify(value));

/** Base64url text holding JSON, parsed. Throws on anything else. */
export const decodeJson = (text) => JSON.parse(decoder.decode(decode(text)));
