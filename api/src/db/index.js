import { assertReady } from '../config.js';
import { ensureSchema } from './migrate.js';

/** The database, ready for queries: the API is configured and its tables are up to date. */
export async function database(config) {
  assertReady(config);
  await ensureSchema(config.db);
  return config.db;
}
