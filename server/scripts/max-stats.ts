import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import Database from 'better-sqlite3';

import { maxedStats } from '../../src/game/creation.ts';
import { canonicalEmail, loginEmail } from '../src/email.ts';

/**
 * Set every stat on the account's active wrestlers to the stat cap.
 * Returns how many wrestlers were updated.
 */
export function maxActiveStats(dbPath: string, rawEmail: string): number {
  if (!existsSync(dbPath)) throw new Error(`No database at ${dbPath}`);
  const db = new Database(dbPath);
  try {
    const account = db
      .prepare('SELECT id FROM accounts WHERE canonical_email = ? OR email = ?')
      .get(canonicalEmail(rawEmail), loginEmail(rawEmail)) as { id: string } | undefined;
    if (!account) throw new Error('No account for that email.');
    const stats = JSON.stringify(maxedStats());
    const result = db.prepare('UPDATE wrestlers SET stats_json = ? WHERE account_id = ? AND retired = 0').run(stats, account.id);
    if (result.changes === 0) throw new Error('That account has no active wrestler.');
    return result.changes;
  } finally {
    db.close();
  }
}

function isCli(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(realpathSync(entry)).href;
}

if (isCli()) {
  const email = process.argv[2];
  const dbPath = process.env.APEX_DB_PATH ?? join(process.cwd(), 'data', 'apex.sqlite');
  if (!email) {
    console.error('Usage: APEX_DB_PATH=<sqlite> npx tsx scripts/max-stats.ts <email>');
    process.exit(1);
  }
  try {
    const updated = maxActiveStats(dbPath, email);
    console.log(`Maxed ${updated} active wrestler(s) for ${loginEmail(email)}.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Could not max stats.');
    process.exit(1);
  }
}
