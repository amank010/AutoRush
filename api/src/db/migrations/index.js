/**
 * Every schema change, oldest first. db/migrate.js applies the ones a
 * database hasn't had yet, so deploying a new one needs no manual step.
 */
import playersAndSaves from './0001_players_and_saves.js';
import signInBonus from './0002_signin_bonus.js';
import reports from './0003_reports.js';
import laps from './0004_laps.js';
import prizes from './0005_prizes.js';
import wallets from './0006_wallets.js';
import notices from './0007_notices.js';
import crews from './0008_crews.js';
import lapLadders from './0009_lap_ladders.js';
import ledgerIndex from './0010_ledger_index.js';

export const MIGRATIONS = [playersAndSaves, signInBonus, reports, laps, prizes, wallets, notices, crews, lapLadders, ledgerIndex];
