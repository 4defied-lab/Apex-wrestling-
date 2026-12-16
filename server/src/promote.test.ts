import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

describe('promotion', () => {
  it('promotes a high-fan wrestler ahead of a higher rating on Sunday', () => {
    const box = harness();
    const ids = ['Ada Moss', 'Bea Moss', 'Cal Moss', 'Dee Moss'].map((name, index) => {
      const account = signup(box.game, `p${index}@apex.test`, `device-promo-000${index}`);
      box.game.createWrestler(account, draft(name));
      return box.game.world(account).me!.id;
    });
    box.db.prepare('UPDATE wrestlers SET league_id = ?, elo = ?, fans = ? WHERE id = ?').run('yard', 900, 200_000, ids[0]);
    box.db.prepare('UPDATE wrestlers SET league_id = ?, elo = ?, fans = ? WHERE id = ?').run('yard', 2000, 0, ids[1]);
    box.db.prepare('UPDATE wrestlers SET league_id = ?, elo = ?, fans = ? WHERE id = ?').run('heartland', 1500, 0, ids[2]);
    box.db.prepare('UPDATE wrestlers SET league_id = ?, elo = ?, fans = ? WHERE id = ?').run('heartland', 100, 0, ids[3]);
    box.now = Date.parse('2026-06-21T06:00:00.000Z');
    box.game.runTick();
    const league = (id: string) =>
      (box.db.prepare('SELECT league_id FROM wrestlers WHERE id = ?').get(id) as { league_id: string }).league_id;
    assert.equal(league(ids[0]), 'heartland');
    assert.equal(league(ids[1]), 'yard');
    assert.equal(league(ids[3]), 'yard');
    box.close();
  });
});
