import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

describe('stakes and hourly coins', () => {
  it('requires 50 to challenge a wrestler and 150 to challenge a champion', () => {
    const box = harness();
    const left = signup(box.game, 'ada@apex.test', 'device-floor-ada');
    const right = signup(box.game, 'bea@apex.test', 'device-floor-bea');
    box.game.createWrestler(left, draft('Ada Moss'));
    box.game.createWrestler(right, draft('Bea Moss'));
    const ada = box.game.world(left).me!;
    const bea = box.game.world(right).me!;
    box.game.online.set(left, 1);
    box.game.online.set(right, 1);
    assert.equal(box.game.stakeFloor(bea.id), 50);
    assert.throws(() => box.game.challenge(left, bea.id, null, 40), /50/);
    box.game.challenge(left, bea.id, null, 50);
    box.db.prepare(`UPDATE titles SET holder_id = ? WHERE id = 'yard-bell'`).run(bea.id);
    assert.equal(box.game.stakeFloor(bea.id), 150);
    assert.throws(() => box.game.challenge(left, bea.id, 'yard-bell', 50), /150/);
    box.db.prepare('UPDATE challenges SET status = ? WHERE from_id = ?').run('declined', ada.id);
    box.game.challenge(left, bea.id, 'yard-bell', 150);
    box.close();
  });

  it('pays 2 coins an hour, 6 for a champion, and caps offline time at 24 hours', () => {
    const box = harness();
    const id = signup(box.game, 'rio@apex.test', 'device-hour-rio');
    box.game.createWrestler(id, draft('Rio Moss'));
    const me = box.game.world(id).me!;
    box.db.prepare('UPDATE wrestlers SET cash = 40, coin_accrued_at = ? WHERE id = ?').run(box.now - 3 * 60 * 60 * 1000, me.id);
    assert.equal(box.game.world(id).me?.coinRate, 2);
    assert.equal(box.game.world(id).me?.cash, 46);
    const again = box.game.world(id).me?.cash;
    assert.equal(again, 46);
    box.db.prepare('UPDATE wrestlers SET coin_accrued_at = ? WHERE id = ?').run(box.now - 48 * 60 * 60 * 1000, me.id);
    assert.equal(box.game.world(id).me?.cash, 46 + 48);
    box.db.prepare(`UPDATE titles SET holder_id = ? WHERE id = 'yard-bell'`).run(me.id);
    box.db.prepare('UPDATE wrestlers SET coin_accrued_at = ? WHERE id = ?').run(box.now - 2 * 60 * 60 * 1000, me.id);
    assert.equal(box.game.world(id).me?.coinRate, 6);
    assert.equal(box.game.world(id).me?.cash, 46 + 48 + 12);
    box.close();
  });
});
