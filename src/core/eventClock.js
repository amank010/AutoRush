/**
 * The clock the timed events open and close by (race/doomsday.js, race/christmas.js): the
 * server's, where one answers, so a phone's own clock set forward opens nothing early. Moved
 * out of race/doomsday.js on 21 Dec 2026, when Christmas came after it: either event can be
 * taken out without the other losing its clock.
 */
import { ranksBase } from '../net/ranks.js';

let skew = 0;
let heard = false;

/**
 * Whether a server has told the time this visit. Till one has, an event's race stays shut on
 * every build players get: the Android app's own files carry no Date, and its phone's clock
 * could be set forward (the user, 12 Dec: nobody plays it before the day).
 */
export const clockHeard = () => heard;

/** Now (ms), by the server's clock once syncEventClock has heard it, else the device's. */
export const eventNow = () => Date.now() + skew;

/**
 * Ask the server the time: any answer's Date header (version.json on our own site; a
 * portal's 404 says it as well), half the round trip allowed for; with no Date (the Android
 * app's own files), the API's clock (/api/time on autorush.autos, net/ranks.js ranksBase).
 * Offline, the device's clock stands, and the event's race waits (clockHeard). Settles within `wait` ms.
 */
export function syncEventClock(fetcher = globalThis.fetch?.bind(globalThis), wait = 3000, timeUrl = `${ranksBase()}/api/time`) {
  if (!fetcher) return Promise.resolve(skew);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t0 = Date.now();
  let timer = 0;
  const late = new Promise((done) => (timer = setTimeout(() => (ctl?.abort(), done()), wait)));
  const ask = Promise.resolve()
    .then(() => fetcher(`version.json?clock=${t0}`, { method: 'HEAD', cache: 'no-store', signal: ctl?.signal }))
    .then((r) => {
      const at = Date.parse(r?.headers?.get?.('date') || '');
      // (the header is whole seconds: half of one on, on average)
      if (!Number.isFinite(at)) return false;
      skew = at + 500 - (t0 + Date.now()) / 2;
      return (heard = true);
    })
    .catch(() => false)
    .then((ok) => {
      if (ok || !timeUrl) return;
      const t1 = Date.now();
      return Promise.resolve(fetcher(timeUrl, { cache: 'no-store', credentials: 'omit', signal: ctl?.signal }))
        .then((r) => r.json())
        .then((d) => {
          if (!Number.isFinite(d?.now)) return;
          skew = d.now - (t1 + Date.now()) / 2;
          heard = true;
        });
    })
    .catch(() => {});
  return Promise.race([ask, late]).then(() => (clearTimeout(timer), skew));
}

/** India's midnight-to-midnight day a moment falls on, 'YYYY-MM-DD' (the events' days are India's). */
export const istDay = (ms) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
