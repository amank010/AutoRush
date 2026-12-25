/**
 * Event prizes' rows (migrations/0005_prizes.js).
 *
 * D1 bills every row a query looks at (5 million a day on the Free plan), so
 * each of these goes through an index: a device's wins by (reward, device),
 * an account's by (player_id, reward). An OR of the two, or a device with no
 * reward, reads every win there is (api/test/reads.test.js).
 */
import { PRIZES } from '../../../src/progress/prizes.js';

const REWARDS = PRIZES.map((p) => p.id);
/** "reward IN (?n, …)" for every prize, its placeholders numbered from `from`; bind REWARDS there. */
const anyReward = (from) => `reward IN (${REWARDS.map((_, i) => `?${from + i}`).join(', ')})`;

const row = (r) => (r ? { id: r.id, reward: r.reward, event: r.event, device: r.device, playerId: r.player_id, wonAt: r.won_at } : null);

/** The win of `reward` on this device (a hash) or by this account, the earliest; null if neither has won it. */
export async function find(db, { reward, device = null, playerId = null }) {
  const r = await db
    .prepare(
      `SELECT * FROM prizes WHERE reward = ?1 AND device = ?2
       UNION SELECT * FROM prizes WHERE player_id = ?3 AND reward = ?1
       ORDER BY won_at, id LIMIT 1`
    )
    .bind(reward, device, playerId)
    .first();
  return row(r);
}

/** Keep a new win. */
export async function add(db, { id, reward, event, device, playerId = null, wonAt, country = '', fight = {} }) {
  await db
    .prepare('INSERT INTO prizes (id, reward, event, device, player_id, won_at, country, fight) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
    .bind(id, reward, event, device, playerId, wonAt, country, JSON.stringify(fight))
    .run();
}

/** A guest's wins on this device go with the account signed in on it (ones already an account's stay theirs). */
export async function adopt(db, device, playerId) {
  // (+player_id: not by its index, which holds every guest's win under NULL)
  await db.prepare(`UPDATE prizes SET player_id = ?2 WHERE ${anyReward(3)} AND device = ?1 AND +player_id IS NULL`).bind(device, playerId, ...REWARDS).run();
}

/** Every prize won on this device or by this account: the earliest win of each. */
export async function mine(db, { device = null, playerId = null }) {
  const { results } = await db
    .prepare(
      `SELECT * FROM prizes WHERE ${anyReward(3)} AND device = ?1
       UNION SELECT * FROM prizes WHERE player_id = ?2
       ORDER BY won_at, id`
    )
    .bind(device, playerId, ...REWARDS)
    .all();
  const out = new Map();
  for (const r of results) if (!out.has(r.reward)) out.set(r.reward, row(r));
  return [...out.values()];
}

/** A deleted account's wins: no longer anyone's (the device's hash stays, and with it its pass). */
export async function unlink(db, playerId) {
  await db.prepare('UPDATE prizes SET player_id = NULL WHERE player_id = ?1').bind(playerId).run();
}

/** How many have won each prize, and how many of them signed in (the admin page). */
export async function counts(db) {
  const { results } = await db
    .prepare('SELECT reward, COUNT(*) AS wins, COUNT(DISTINCT player_id) AS accounts, MAX(won_at) AS latest FROM prizes GROUP BY reward ORDER BY reward')
    .all();
  return results.map((r) => ({ reward: r.reward, wins: r.wins, accounts: r.accounts, latest: r.latest }));
}
