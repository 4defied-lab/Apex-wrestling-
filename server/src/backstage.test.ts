import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

describe('backstage', () => {
  it('allows one final promo vote, applies the fan formula as votes land, and rate limits posts', () => {
    const box = harness(['boss@apex.test']);
    const admin = signup(box.game, 'boss@apex.test', 'device-back-admin');
    const author = signup(box.game, 'ada@apex.test', 'device-back-ada');
    const fan = signup(box.game, 'bea@apex.test', 'device-back-bea');
    const other = signup(box.game, 'cal@apex.test', 'device-back-cal');
    box.game.createWrestler(author, draft('Ada Moss'));
    box.game.createWrestler(fan, draft('Bea Moss'));
    box.game.createWrestler(other, draft('Cal Moss'));
    box.game.postPromo(author, 'This town is mine', null);
    const post = box.game.world(fan).feed.find((item) => item.kind === 'promo');
    assert.ok(post);
    assert.throws(() => box.game.react(author, post.id, 'cheer'), /own promo/);
    box.game.react(fan, post.id, 'cheer');
    assert.throws(() => box.game.react(fan, post.id, 'boo'), /already voted/);
    assert.equal(box.game.world(author).me?.fans, 408);
    box.game.react(other, post.id, 'boo');
    assert.equal(box.game.world(author).me?.fans, 400);
    const seen = box.game.world(fan).feed.find((item) => item.id === post.id);
    assert.equal(seen?.cheers, 1);
    assert.equal(seen?.boos, 1);
    box.now += 16_000;
    box.game.postTalk(author, 'First');
    assert.throws(() => box.game.postTalk(author, 'Second'), /Give the room a second/);
    box.game.deletePost(admin, post.id);
    assert.equal(box.game.world(fan).feed.some((item) => item.id === post.id), false);
    assert.equal(box.game.world(author).me?.fans, 400);
    box.close();
  });

  it('rejects a hateful ring name', () => {
    const box = harness();
    const id = signup(box.game, 'name@apex.test', 'device-name-0001');
    assert.throws(() => box.game.createWrestler(id, draft('Kaffir Moss')), /Warning 1: banned from Backstage for 1 minute/);
    assert.equal(box.game.banInfo(id).flagCount, 1);
    assert.equal(box.game.world(id).me, null);
    box.close();
  });
});
