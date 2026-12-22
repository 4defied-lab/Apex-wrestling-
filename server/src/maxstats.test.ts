import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { maxedStats, STAT_MAX } from '../../src/game/creation.ts';
import { maxActiveStats } from '../scripts/max-stats.ts';
import { openDatabase } from './db.ts';
import { Game } from './game.ts';
import { draft, harness, signup } from './testkit.ts';

describe('max stats', () => {
  it('lets an admin set every stat to the cap and refuses everyone else', () => {
    const box = harness(['boss@apex.test']);
    const admin = signup(box.game, 'boss@apex.test', 'device-max-admin');
    const player = signup(box.game, 'ada@apex.test', 'device-max-ada');
    box.game.createWrestler(player, draft('Ada Moss'));
    const wrestlerId = box.game.world(player).me!.id;
    assert.throws(() => box.game.maxStats(player, { wrestlerId }), /Admins only/);
    assert.equal(box.game.maxStats(admin, { email: 'Ada@apex.test' }), 1);
    const stats = JSON.parse((box.db.prepare('SELECT stats_json FROM wrestlers WHERE id = ?').get(wrestlerId) as { stats_json: string }).stats_json);
    assert.deepEqual(stats, maxedStats());
    assert.equal(stats.power, STAT_MAX);
    box.game.retire(player);
    assert.throws(() => box.game.maxStats(admin, { wrestlerId }), /not active/);
    box.close();
  });

  it('updates only active wrestlers in the sqlite file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apex-max-'));
    const path = join(dir, 'a.sqlite');
    const db = openDatabase(path);
    const game = new Game(db, {
      adminEmails: [],
      now: () => new Date('2026-06-15T06:00:00.000Z'),
      timers: false,
      captureCodes: true,
      mailer: { sendVerification: async () => undefined },
    });
    const id = signup(game, 'ada.moss@gmail.com', 'device-script-ada');
    game.createWrestler(id, draft('Ada Moss'));
    game.retire(id);
    game.createWrestler(id, draft('Bea Moss'));
    const retired = db.prepare('SELECT id, stats_json FROM wrestlers WHERE ring_name = ?').get('Ada Moss') as { id: string; stats_json: string };
    db.close();
    assert.equal(maxActiveStats(path, 'ada.moss+desk@gmail.com'), 1);
    const check = openDatabase(path);
    const active = check.prepare('SELECT stats_json FROM wrestlers WHERE ring_name = ?').get('Bea Moss') as { stats_json: string };
    const still = check.prepare('SELECT stats_json FROM wrestlers WHERE id = ?').get(retired.id) as { stats_json: string };
    assert.deepEqual(JSON.parse(active.stats_json), maxedStats());
    assert.equal(still.stats_json, retired.stats_json);
    check.close();
  });
});
