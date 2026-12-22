import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import Database from 'better-sqlite3';

import { BUILTIN_TERMS } from './speechTerms.ts';
import { TITLES } from '../../src/game/titles.ts';

export function openDatabase(path: string): Database.Database {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new Database(path);
  if (path !== ':memory:') db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      canonical_email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      flag_count INTEGER NOT NULL DEFAULT 0,
      ban_warning INTEGER NOT NULL DEFAULT 0,
      ban_minutes INTEGER NOT NULL DEFAULT 0,
      banned_until INTEGER NOT NULL DEFAULT 0,
      pending_coins INTEGER NOT NULL DEFAULT 0,
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS email_codes (
      account_id TEXT PRIMARY KEY,
      canonical_email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      sent_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS email_sends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      canonical_email TEXT NOT NULL,
      ip TEXT NOT NULL,
      sent_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS penalties (
      canonical_email TEXT PRIMARY KEY,
      flag_count INTEGER NOT NULL,
      ban_warning INTEGER NOT NULL,
      ban_minutes INTEGER NOT NULL,
      banned_until INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS device_penalties (
      device_id TEXT PRIMARY KEY,
      flag_count INTEGER NOT NULL,
      ban_warning INTEGER NOT NULL,
      ban_minutes INTEGER NOT NULL,
      banned_until INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_devices (
      device_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      PRIMARY KEY (device_id, account_id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS wrestlers (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      ring_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      nickname TEXT NOT NULL,
      look_json TEXT NOT NULL,
      stats_json TEXT NOT NULL,
      signature_move TEXT NOT NULL,
      finisher TEXT NOT NULL,
      strategy TEXT NOT NULL,
      age INTEGER NOT NULL,
      league_id TEXT NOT NULL,
      elo INTEGER NOT NULL,
      fans INTEGER NOT NULL,
      cash INTEGER NOT NULL,
      tokens INTEGER NOT NULL DEFAULT 0,
      energy INTEGER NOT NULL,
      energy_updated_at INTEGER NOT NULL,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      last_promo_day TEXT,
      promo_json TEXT,
      last_win TEXT,
      coin_accrued_at INTEGER,
      retired INTEGER NOT NULL DEFAULT 0,
      retired_on TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS titles (
      id TEXT PRIMARY KEY,
      holder_id TEXT
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS challenges (
      id TEXT PRIMARY KEY,
      from_id TEXT NOT NULL,
      to_id TEXT NOT NULL,
      title_id TEXT,
      stake INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS alignment_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voter_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      side TEXT NOT NULL,
      zone_date TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bell_entries (
      bell_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      wrestler_id TEXT NOT NULL,
      stake INTEGER NOT NULL,
      PRIMARY KEY (bell_date, slot, wrestler_id)
    );
    CREATE TABLE IF NOT EXISTS bell_results (
      id TEXT PRIMARY KEY,
      bell_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      league_id TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      red_id TEXT NOT NULL,
      blue_id TEXT NOT NULL,
      stake INTEGER NOT NULL,
      title_id TEXT,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      author_id TEXT NOT NULL,
      body TEXT NOT NULL,
      flex_label TEXT,
      flex_detail TEXT,
      target_id TEXT,
      cheers INTEGER NOT NULL DEFAULT 0,
      boos INTEGER NOT NULL DEFAULT 0,
      fan_applied INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS promo_votes (
      post_id TEXT NOT NULL,
      voter_id TEXT NOT NULL,
      side TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, voter_id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id TEXT NOT NULL,
      reporter_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE (post_id, reporter_id)
    );
    CREATE TABLE IF NOT EXISTS speech_flags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT,
      surface TEXT NOT NULL,
      sample TEXT NOT NULL,
      term TEXT NOT NULL,
      warning INTEGER NOT NULL,
      ban_minutes INTEGER NOT NULL,
      banned_until INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS speech_terms (
      term TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ad_rewards (
      transaction_id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      source TEXT NOT NULL,
      zone_date TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sponsors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      logo_url TEXT,
      link_url TEXT,
      slot TEXT NOT NULL,
      title_id TEXT,
      label TEXT,
      media_url TEXT,
      media_kind TEXT,
      enabled INTEGER NOT NULL DEFAULT 0,
      impressions INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sponsor_events (
      sponsor_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      zone_date TEXT NOT NULL,
      PRIMARY KEY (sponsor_id, account_id, kind, zone_date)
    );
    CREATE TABLE IF NOT EXISTS tag_teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      league_id TEXT NOT NULL,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      disbanded INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tag_members (
      team_id TEXT NOT NULL,
      wrestler_id TEXT NOT NULL UNIQUE,
      PRIMARY KEY (team_id, wrestler_id)
    );
    CREATE TABLE IF NOT EXISTS tag_challenges (
      id TEXT PRIMARY KEY,
      from_team TEXT NOT NULL,
      to_team TEXT NOT NULL,
      title_id TEXT,
      stake INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tag_invites (
      id TEXT PRIMARY KEY,
      from_id TEXT NOT NULL,
      to_id TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sponsor_watches (
      token TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      sponsor_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      redeemed INTEGER NOT NULL DEFAULT 0
    );
  `);
  const accountCols = db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[];
  if (!accountCols.some((column) => column.name === 'pending_coins')) {
    db.exec('ALTER TABLE accounts ADD COLUMN pending_coins INTEGER NOT NULL DEFAULT 0');
  }
  if (!accountCols.some((column) => column.name === 'email_verified')) {
    db.exec('ALTER TABLE accounts ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE accounts SET email_verified = 1');
  }
  const wrestlerCols = db.prepare('PRAGMA table_info(wrestlers)').all() as { name: string }[];
  if (!wrestlerCols.some((column) => column.name === 'coin_accrued_at')) {
    db.exec('ALTER TABLE wrestlers ADD COLUMN coin_accrued_at INTEGER');
  }
  const insertTerm = db.prepare('INSERT OR IGNORE INTO speech_terms (term, enabled) VALUES (?, 1)');
  for (const term of BUILTIN_TERMS) insertTerm.run(term);
  const insertTitle = db.prepare('INSERT OR IGNORE INTO titles (id, holder_id) VALUES (?, NULL)');
  for (const title of TITLES) insertTitle.run(title.id);
  return db;
}
