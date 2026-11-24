/**
 * Talking to the accounts API (api/, served at /api on our own site).
 * Every failure becomes an ApiError with a `code` the game can act on.
 */

const DEFAULT_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  /**
   * status: the HTTP status, 0 when the server was never reached.
   * code: the API's reason (signed_out, conflict, too_soon…), or 'network'
   * (no connection), 'timeout', 'unavailable' (something other than the API
   * answered).
   * body: the parsed answer (a conflict carries the newer save in it).
   */
  constructor(status, code, message, { body = null, retryAfterMs = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.body = body;
    this.retryAfterMs = retryAfterMs;
  }

  /** Whether trying again later could work (the write may or may not have landed). */
  get transient() {
    return this.status === 0 || this.status >= 500;
  }
}

export class ApiClient {
  /**
   * session: whose token signs requests (account/session.js).
   * base: put before every path ('' on our own site: paths are '/api/…').
   */
  constructor({ session, base = '', fetchImpl = (...args) => fetch(...args) } = {}) {
    this.session = session;
    this.base = base;
    this.fetch = fetchImpl;
  }

  get(path, options) {
    return this.request('GET', path, options);
  }

  post(path, body, options) {
    return this.request('POST', path, { ...options, body });
  }

  put(path, body, options) {
    return this.request('PUT', path, { ...options, body });
  }

  delete(path, options) {
    return this.request('DELETE', path, options);
  }

  /**
   * The answer's JSON (null for 204). keepalive: the request may outlive the
   * page (a save sent as the tab closes).
   */
  async request(method, path, { body, auth = true, keepalive = false, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const token = auth ? this.session?.token : null;
    if (token) headers.authorization = `Bearer ${token}`;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    let response;
    try {
      response = await this.fetch(this.base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        keepalive,
        signal: abort.signal,
        credentials: 'omit', // (the token is the only credential; no cookies)
      });
    } catch {
      throw abort.signal.aborted
        ? new ApiError(0, 'timeout', 'The save server took too long to answer.')
        : new ApiError(0, 'network', 'You seem to be offline.');
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 204) return null;
    let data = null;
    if (/application\/json/i.test(response.headers.get('content-type') || '')) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }
    // (a dev server without the API answers its own HTML page instead)
    if (!data) throw new ApiError(response.ok ? 0 : response.status, 'unavailable', 'The save server isn’t reachable right now.');
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('retry-after'));
      throw new ApiError(response.status, data.error?.code || 'error', data.error?.message || 'Something went wrong.', {
        body: data,
        retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null,
      });
    }
    return data;
  }
}
