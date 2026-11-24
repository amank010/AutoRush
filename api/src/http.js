/**
 * JSON over HTTP: the API's answers, its errors and reading request bodies.
 *
 * Every error the game might act on has a stable `code` (signed_out,
 * conflict, too_soon…); `message` is for people.
 */

export class HttpError extends Error {
  /**
   * status: the HTTP status. code: why, for the game to check.
   * headers: extra response headers (Retry-After, Allow…).
   */
  constructor(status, code, message, { headers } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  // every answer is one player's own and changes with each save: never cached
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export function json(body, { status = 200, headers } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

export function noContent() {
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

/** The answer for anything thrown while handling a request. */
export function errorResponse(err) {
  if (err instanceof HttpError) {
    return json({ error: { code: err.code, message: err.message } }, { status: err.status, headers: err.headers });
  }
  console.error('[api] unexpected error:', err);
  return json({ error: { code: 'internal', message: 'Something went wrong. Try again in a moment.' } }, { status: 500 });
}

/** The request's JSON body. Refuses other content types and anything over maxBytes. */
export async function readJson(request, maxBytes) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) {
    throw new HttpError(415, 'unsupported_media_type', 'Send the body as JSON.');
  }
  if (Number(request.headers.get('content-length') || 0) > maxBytes) throw tooLarge();
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw tooLarge();
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, 'bad_json', 'The body is not valid JSON.');
  }
}

const tooLarge = () => new HttpError(413, 'too_large', 'That is too big to save.');

export const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
