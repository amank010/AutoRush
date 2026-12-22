/**
 * Event prizes: autos won in a time-limited event, never sold, and the winner's
 * for good, after the event too (the user, 13 Dec 2026: "let the Dr. D auto be
 * there whoever wins the event… players who have not won should not be able to
 * have that auto… this applies in multiplayer too"). The next event's prize
 * (Christmas) is one more row here and in the race server's PRIZE_LIVERIES
 * (server/app/prizes.py); its auto is a livery with `reward` set
 * (vehicles/liveries.js).
 *
 * A win is recorded by the API (api/src/routes/prizes.js, table `prizes`: one
 * row per win, by device, and by account when signed in). Its answer is a pass:
 * the prize, the win's id and a signature only the API and the race server can
 * make (their PRIZE_KEY). The game keeps the pass in the save (Profile.prizes)
 * and hands it to the race server with its auto; without a good one the race
 * server seats the racer in Dilli Classic, so nobody who hasn't won drives a
 * prize online, whatever their save says. Shared by the game and the API.
 */
const DAY = 86_400_000;

/**
 * Each prize: its livery's id, its event, and when wins count (the event's
 * days, midnight in India both ends: race/doomsday.js DOOMSDAY.opens / ends).
 */
export const PRIZES = [
  { id: 'drd', event: 'doomsday', from: Date.UTC(2026, 11, 16, 18, 30), until: Date.UTC(2026, 11, 22, 18, 30) },
  // the Christmas event's three (race/christmas.js CHRISTMAS: 24 Dec to the end of 3 Jan, India's
  // midnights; written out here, not imported: the API reads this file and nothing else of the game's)
  ...['barasingha', 'taara', 'christmas-baba'].map((id) => ({ id, event: 'christmas', from: Date.UTC(2026, 11, 23, 18, 30), until: Date.UTC(2027, 0, 3, 18, 30) })),
];

/** A win is still recorded this long after its event ends (one won in the last minute, or offline, sent later). */
export const CLAIM_GRACE_MS = 3 * DAY;

export const prizeById = (id) => PRIZES.find((p) => p.id === id) || null;

/** Whether a win of `prize` can be recorded at `now` (ms, the API's clock). */
export const claimOpen = (prize, now) => !!prize && now >= prize.from && now < prize.until + CLAIM_GRACE_MS;

/** A pass: `<prize>.<win id: 16>.<signature: 43>` (base64url). */
export const PASS = /^([a-z0-9-]{1,24})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$/;

/** The prize a pass is for (null: not a pass). The signature is checked only where the key is. */
export const passPrize = (pass) => (typeof pass === 'string' ? PASS.exec(pass)?.[1] ?? null : null);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** A save's prizes, checked: { [prize id]: { at, pass, fight? } } for prizes this build knows. */
export function savedPrizes(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, w] of Object.entries(raw)) {
    if (!prizeById(id) || !isObj(w)) continue;
    const entry = { at: Number.isSafeInteger(w.at) && w.at > 0 ? w.at : 0, pass: passPrize(w.pass) === id ? w.pass : null };
    if (!entry.pass && isObj(w.fight) && Number.isFinite(w.fight.ms)) entry.fight = { ms: Math.round(w.fight.ms), diff: String(w.fight.diff || '').slice(0, 12) };
    out[id] = entry;
  }
  return out;
}

/** Two devices' prizes (account/saveData.js): every one won on either, a pass from whichever has one, the earlier win. */
export function mergePrizes(mine, theirs) {
  const a = savedPrizes(mine);
  const b = savedPrizes(theirs);
  const out = { ...a };
  for (const [id, w] of Object.entries(b)) {
    const m = out[id];
    if (!m) out[id] = w;
    else {
      const at = m.at && w.at ? Math.min(m.at, w.at) : m.at || w.at;
      out[id] = m.pass ? { ...m, at } : w.pass ? { ...w, at } : { ...m, at };
    }
  }
  return out;
}
