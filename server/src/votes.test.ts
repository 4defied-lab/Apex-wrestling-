import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

describe('alignment votes', () => {
  it('caps a wrestler at two votes a day, keeps the lifetime tally, and hides it from non-admins', () => {
    const box = harness(['boss@apex.test']);
    const admin = signup(box.game, 'boss@apex.test', 'device-vote-admin');
    const voter = signup(box.game, 'ada@apex.test', 'device-vote-ada');
    const other = signup(box.game, 'bea@apex.test', 'device-vote-bea');
    box.game.createWrestler(voter, draft('Ada Moss'));
    box.game.createWrestler(other, draft('Bea Moss'));
    const target = box.game.world(voter).players.find((player) => player.ringName === 'Bea Moss');
    assert.ok(target);
    assert.throws(() => box.game.vote(other, target.id, 'face'), /yourself/);
    box.now = Date.parse('2026-06-15T21:30:00.000Z');
    box.game.vote(voter, target.id, 'face');
    box.game.vote(voter, target.id, 'face');
    assert.throws(() => box.game.vote(voter, target.id, 'heel'), /both votes/);
    box.now = Date.parse('2026-06-15T22:30:00.000Z');
    box.game.vote(voter, target.id, 'heel');
    const hidden = JSON.stringify(box.game.world(voter));
    assert.equal(hidden.includes('faceVotes'), false);
    assert.equal(hidden.includes('heelVotes'), false);
    const shown = box.game.world(admin);
    const row = shown.players.find((player) => player.id === target.id);
    assert.equal(row?.faceVotes, 2);
    assert.equal(row?.heelVotes, 1);
    assert.equal(row?.alignment, 'face');
    const tallies = box.game.tallies(admin);
    assert.equal(tallies.find((item) => item.id === target.id)?.faceVotes, 2);
    assert.throws(() => box.game.tallies(voter), /Admins only/);
    box.close();
  });
});
