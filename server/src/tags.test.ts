import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

describe('tag teams', () => {
  it('forms a team, stakes 150 against tag champions, and moves the tag title', () => {
    const box = harness();
    const ids = ['Ada Moss', 'Bea Moss', 'Cal Moss', 'Dee Moss'].map((name, index) => {
      const account = signup(box.game, `tag${index}@apex.test`, `device-tag-000${index}`);
      box.game.createWrestler(account, draft(name));
      box.game.online.set(account, 1);
      return account;
    });
    const wrestler = (account: string) => box.game.world(account).me!;
    box.game.inviteTag(ids[0], wrestler(ids[1]).id, 'Lantern Lock');
    const invite = box.db.prepare(`SELECT id FROM tag_invites WHERE to_id = ?`).get(wrestler(ids[1]).id) as { id: string };
    box.game.respondTag(ids[1], invite.id, true);
    box.game.inviteTag(ids[2], wrestler(ids[3]).id, 'Quarry Pair');
    const inviteTwo = box.db.prepare(`SELECT id FROM tag_invites WHERE to_id = ?`).get(wrestler(ids[3]).id) as { id: string };
    box.game.respondTag(ids[3], inviteTwo.id, true);
    const champs = box.game.teamOf(wrestler(ids[0]).id)!;
    const challengers = box.game.teamOf(wrestler(ids[2]).id)!;
    box.db.prepare(`UPDATE titles SET holder_id = ? WHERE id = 'tag-yard'`).run(champs.id);
    assert.equal(box.game.stakeFloor(wrestler(ids[0]).id), 150);
    assert.throws(() => box.game.challengeTag(ids[2], champs.id, 50, 'tag-yard'), /150/);
    box.game.challengeTag(ids[2], champs.id, 150, 'tag-yard');
    const challenge = box.db.prepare(`SELECT id FROM tag_challenges WHERE from_team = ?`).get(challengers.id) as { id: string };
    const before = box.game.world(ids[2]).me!.cash;
    box.game.respondTagMatch(ids[0], challenge.id, true);
    assert.equal(box.game.world(ids[2]).me!.cash, before - 150);
    box.game.playOut(wrestler(ids[2]).id);
    const holder = box.db.prepare(`SELECT holder_id FROM titles WHERE id = 'tag-yard'`).get() as { holder_id: string };
    assert.ok(holder.holder_id === champs.id || holder.holder_id === challengers.id);
    const profile = box.game.tagProfile(wrestler(ids[0]).id);
    assert.equal(profile?.name, 'Lantern Lock');
    assert.ok((profile?.wins ?? 0) + (profile?.losses ?? 0) + (profile?.draws ?? 0) === 1);
    box.close();
  });
});
