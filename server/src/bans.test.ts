import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

const SLUR = 'kaffir';

describe('email bans', () => {
  it('doubles the Backstage ban and lets a clean post through after it ends', () => {
    const box = harness();
    const id = signup(box.game, 'ada@example.com');
    box.game.createWrestler(id, draft('Ada Moss'));
    const steps = [
      [1, 1],
      [2, 2],
      [3, 4],
      [4, 8],
    ] as const;
    for (const [warning, minutes] of steps) {
      assert.throws(() => box.game.postTalk(id, SLUR), new RegExp(`Warning ${warning}: banned from Backstage for ${minutes} minute`));
      const info = box.game.banInfo(id);
      assert.equal(info.flagCount, warning);
      assert.equal(info.ban?.minutes, minutes);
      assert.equal(info.ban?.until, box.now + minutes * 60_000);
      assert.throws(() => box.game.postTalk(id, 'I will bury you'), /banned from Backstage/);
      assert.equal(box.game.banInfo(id).flagCount, warning);
      box.game.train(id, 'power');
      box.now = info.ban!.until + 1000;
      box.game.postTalk(id, 'See you in the ring');
    }
    box.close();
  });

  it('keeps the ban when a wrestler is retired and replaced', () => {
    const box = harness();
    const id = signup(box.game, 'bea@example.com');
    box.game.createWrestler(id, draft('Bea Moss'));
    assert.throws(() => box.game.postTalk(id, SLUR), /Warning 1/);
    const before = box.game.banInfo(id);
    box.game.retire(id);
    box.game.createWrestler(id, draft('Bea Vale'));
    const after = box.game.banInfo(id);
    assert.equal(after.flagCount, before.flagCount);
    assert.equal(after.ban?.until, before.ban?.until);
    assert.throws(() => box.game.postTalk(id, 'Still here'), /Warning 1/);
    box.close();
  });

  it('keeps the ladder when the account is deleted and the same canonical email signs up again', () => {
    const box = harness();
    const id = signup(box.game, 'Shane.Test+arena@gmail.com', 'device-gmail-0001');
    box.game.createWrestler(id, draft('Shane Moss'));
    assert.throws(() => box.game.postTalk(id, SLUR), /Warning 1/);
    box.now += 61_000;
    assert.throws(() => box.game.postTalk(id, SLUR), /Warning 2: banned from Backstage for 2 minutes/);
    box.game.deleteAccount(id, 'password1');
    const next = signup(box.game, 'shanetest@googlemail.com', 'device-gmail-0002');
    const info = box.game.banInfo(next);
    assert.equal(info.flagCount, 2);
    assert.equal(info.ban?.minutes, 2);
    box.game.createWrestler(next, draft('Shane Vale'));
    assert.throws(() => box.game.postTalk(next, 'New name, same mouth'), /Warning 2/);
    box.close();
  });

  it('inherits a ban onto a new account from the same install', () => {
    const box = harness();
    const device = 'device-shared-0001';
    const first = signup(box.game, 'ada@yard.test', device);
    box.game.createWrestler(first, draft('Ada Yard'));
    assert.throws(() => box.game.postTalk(first, SLUR), /Warning 1/);
    const donor = box.game.banInfo(first);
    const second = signup(box.game, 'bea@yard.test', device);
    const inherited = box.game.banInfo(second);
    assert.equal(inherited.flagCount, donor.flagCount);
    assert.equal(inherited.ban?.until, donor.ban?.until);
    box.game.createWrestler(second, draft('Bea Yard'));
    assert.throws(() => box.game.postTalk(second, 'Hello'), /Warning 1/);
    const clean = signup(box.game, 'cal@yard.test', 'device-other-0009');
    assert.equal(box.game.banInfo(clean).flagCount, 0);
    box.close();
  });

  it('lets an admin lift a ban or clear the ladder', () => {
    const box = harness(['boss@apex.test']);
    const admin = signup(box.game, 'boss@apex.test');
    const id = signup(box.game, 'rio@apex.test');
    box.game.createWrestler(id, draft('Rio Moss'));
    assert.throws(() => box.game.postTalk(id, SLUR), /Warning 1/);
    box.game.liftBan(admin, id);
    assert.equal(box.game.banInfo(id).ban, null);
    assert.equal(box.game.banInfo(id).flagCount, 1);
    box.game.postTalk(id, 'The ban is lifted');
    assert.throws(() => box.game.postTalk(id, SLUR), /Warning 2: banned from Backstage for 2 minutes/);
    box.game.clearFlags(admin, id);
    assert.equal(box.game.banInfo(id).flagCount, 0);
    assert.equal(box.game.banInfo(id).ban, null);
    box.now += 1;
    assert.throws(() => box.game.postTalk(id, SLUR), /Warning 1: banned from Backstage for 1 minute/);
    const flags = box.game.flags(admin);
    assert.ok(flags.some((flag) => flag.sample.includes(SLUR) && flag.warning === 1));
    assert.throws(() => box.game.flags(id), /Admins only/);
    box.close();
  });
});
