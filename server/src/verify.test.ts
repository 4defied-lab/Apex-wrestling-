import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import Database from 'better-sqlite3';

import { openDatabase } from './db.ts';
import { Game } from './game.ts';
import { draft, harness } from './testkit.ts';

function openGame(box: ReturnType<typeof harness>): { id: string; code: string } {
  const { token } = box.game.register('ada@apex.test', 'password1', 'device-verify-ada', '10.0.0.1');
  const id = box.game.accountIdForToken(token);
  if (!id) throw new Error('missing session');
  const code = box.game.capturedCodes.get(id);
  if (!code) throw new Error('missing code');
  return { id, code };
}

describe('email verification', () => {
  it('issues a 6-digit code, rejects a wrong code, and expires after 10 minutes', () => {
    const box = harness();
    const { id, code } = openGame(box);
    assert.match(code, /^\d{6}$/);
    assert.equal(box.game.emailVerified(id), false);
    assert.equal(box.game.world(id).me, null);
    assert.throws(() => box.game.createWrestler(id, draft('Ada Moss')), /Verify your email/);
    assert.throws(() => box.game.verifyEmail(id, code === '000000' ? '111111' : '000000'), /wrong/);
    box.now += 10 * 60 * 1000 + 1;
    assert.throws(() => box.game.verifyEmail(id, code), /expired/);
    box.game.resendVerification(id, '10.0.0.1');
    const next = box.game.capturedCodes.get(id);
    assert.ok(next);
    box.game.verifyEmail(id, next);
    assert.equal(box.game.emailVerified(id), true);
    box.game.createWrestler(id, draft('Ada Moss'));
    assert.equal(box.game.world(id).me?.ringName, 'Ada Moss');
    box.close();
  });

  it('locks the code after too many wrong tries and rate-limits resends', () => {
    const box = harness();
    const { id, code } = openGame(box);
    const wrong = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 4; i += 1) assert.throws(() => box.game.verifyEmail(id, wrong), /wrong/);
    assert.throws(() => box.game.verifyEmail(id, wrong), /Too many tries/);
    assert.throws(() => box.game.verifyEmail(id, code), /Too many tries/);
    assert.throws(() => box.game.resendVerification(id, '10.0.0.1'), /Wait a minute/);
    box.now += 60_000;
    box.game.resendVerification(id, '10.0.0.1');
    const next = box.game.capturedCodes.get(id);
    assert.ok(next && next !== code);
    box.game.verifyEmail(id, next);
    assert.equal(box.game.emailVerified(id), true);
    box.close();
  });

  it('grandfathers accounts that already existed when verification was added', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apex-old-'));
    const path = join(dir, 'old.sqlite');
    const old = new Database(path);
    old.exec(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        canonical_email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        flag_count INTEGER NOT NULL DEFAULT 0,
        ban_warning INTEGER NOT NULL DEFAULT 0,
        ban_minutes INTEGER NOT NULL DEFAULT 0,
        banned_until INTEGER NOT NULL DEFAULT 0,
        pending_coins INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
    `);
    old.prepare(
      `INSERT INTO accounts (id, email, canonical_email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
    ).run('acct-6ee6e0264466e769', 'owner@apex.test', 'owner@apex.test', 'hash', 1);
    old.close();
    const db = openDatabase(path);
    const row = db.prepare('SELECT email_verified FROM accounts WHERE id = ?').get('acct-6ee6e0264466e769') as { email_verified: number };
    assert.equal(row.email_verified, 1);
    db.close();
    const again = openDatabase(path);
    const fresh = new Game(again, {
      adminEmails: [],
      now: () => new Date('2026-06-15T06:00:00.000Z'),
      timers: false,
      captureCodes: true,
      mailer: { sendVerification: async () => undefined },
    });
    const { token } = fresh.register('new@apex.test', 'password1', 'device-verify-new');
    const id = fresh.accountIdForToken(token);
    assert.ok(id);
    assert.equal(fresh.emailVerified(id), false);
    again.close();
  });

  it('ties verification to the canonical email', () => {
    const box = harness();
    const { token } = box.game.register('Shane.Test+arena@Gmail.com', 'password1', 'device-verify-gmail');
    const id = box.game.accountIdForToken(token);
    assert.ok(id);
    const code = box.game.capturedCodes.get(id);
    assert.ok(code);
    box.game.verifyEmail(id, code);
    const again = box.game.login('shanetest@googlemail.com', 'password1', 'device-verify-gmail');
    assert.equal(box.game.accountIdForToken(again.token), id);
    assert.equal(box.game.emailVerified(id), true);
    box.close();
  });
});
