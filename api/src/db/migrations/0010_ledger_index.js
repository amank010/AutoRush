/**
 * The ledger without its index on `at`. D1 bills every row written, an index's
 * too (100,000 a day on the Free plan; 70,000 on 25 Dec 2026, half of them the
 * ledger's), and only the clearing of old ops used it (db/wallets.js prune,
 * which goes by rowid now).
 */
export default {
  id: '0010_ledger_index',
  statements: ['DROP INDEX wallet_ops_at'],
};
