import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { novaDraft, type WrestlerDraft } from '../../src/game/creation.ts';
import { openDatabase } from './db.ts';
import { Game } from './game.ts';

export function harness(admins: string[] = []) {
  let now = Date.parse('2026-06-15T06:00:00.000Z');
  const dir = mkdtempSync(join(tmpdir(), 'apex-'));
  const db = openDatabase(join(dir, 'a.sqlite'));
  const game = new Game(db, {
    adminEmails: admins,
    now: () => new Date(now),
    timers: false,
    captureCodes: true,
    mailer: { sendVerification: async () => undefined },
  });
  return {
    game,
    db,
    get now() {
      return now;
    },
    set now(value: number) {
      now = value;
    },
    close() {
      db.close();
    },
  };
}

export function draft(ringName: string): WrestlerDraft {
  return { ...novaDraft(), ringName, nickname: 'The Open Road' };
}

export const DEVICE = 'device-install-01';

export function signup(game: Game, email: string, device = DEVICE): string {
  const { token } = game.register(email, 'password1', device);
  const id = game.accountIdForToken(token);
  if (!id) throw new Error('missing session');
  const code = game.capturedCodes.get(id);
  if (code) game.verifyEmail(id, code);
  return id;
}
