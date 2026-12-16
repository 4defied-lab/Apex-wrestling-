import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GM_RESERVED } from '../../src/game/names.ts';
import { draft, harness, signup } from './testkit.ts';

describe('reserved GM names', () => {
  it('rejects ring names, nicknames, move names, and tag team names that start with GM-', () => {
    const box = harness();
    const id = signup(box.game, 'ada@apex.test', 'device-gm-ada');
    for (const ringName of ['GM-Stone', 'gm-stone', ' GM-x']) {
      const wrestler = draft('Ada Moss');
      wrestler.ringName = ringName;
      assert.throws(() => box.game.createWrestler(id, wrestler), new RegExp(GM_RESERVED.replace('-', '\\-')));
    }
    const nick = draft('Ada Moss');
    nick.nickname = ' gm-Kid';
    assert.throws(() => box.game.createWrestler(id, nick), /reserved/);
    const move = draft('Ada Moss');
    move.signatureChoice = 'custom';
    move.customSignature = 'GM-Lariat';
    assert.throws(() => box.game.createWrestler(id, move), /reserved/);
    box.game.createWrestler(id, draft('Ada Moss'));
    const partner = signup(box.game, 'bea@apex.test', 'device-gm-bea');
    box.game.createWrestler(partner, draft('Bea Moss'));
    const target = box.game.world(partner).me!.id;
    assert.throws(() => box.game.inviteTag(id, target, ' GM-Lock'), /reserved/);
    box.game.inviteTag(id, target, 'Lantern Lock');
    box.close();
  });
});
