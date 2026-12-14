import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

describe('stakes', () => {
  it('blocks a bout the player cannot afford and escrows the stake before the bell', () => {
    const box = harness();
    const left = signup(box.game, 'ada@apex.test', 'device-stake-ada');
    const right = signup(box.game, 'bea@apex.test', 'device-stake-bea');
    box.game.createWrestler(left, draft('Ada Moss'));
    box.game.createWrestler(right, draft('Bea Moss'));
    const ada = box.game.world(left).me;
    const bea = box.game.world(right).me;
    assert.ok(ada && bea);
    box.game.online.set(left, 1);
    box.game.online.set(right, 1);
    box.db.prepare('UPDATE wrestlers SET cash = 40 WHERE id = ?').run(ada.id);
    assert.throws(() => box.game.challenge(left, bea.id, null, 50), /50/);
    box.db.prepare('UPDATE wrestlers SET cash = 500 WHERE id = ?').run(ada.id);
    box.game.challenge(left, bea.id, null, 50);
    const challenge = box.game.world(right).challenges[0];
    box.game.respond(right, challenge.id, true);
    assert.equal(box.game.world(left).me?.cash, 450);
    assert.equal(box.game.world(right).me?.cash, 450);
    box.game.playOut(ada.id);
    const deltas = [box.game.world(left).me!.cash - 500, box.game.world(right).me!.cash - 500].sort((a, b) => a - b);
    if (deltas[0] === -50) assert.equal(deltas[1], 800);
    else {
      assert.equal(deltas[0], 350);
      assert.equal(deltas[1], 350);
    }
    box.close();
  });
});
