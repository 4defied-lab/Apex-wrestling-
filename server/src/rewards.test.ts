import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { describe, it } from 'node:test';

import { draft, harness, signup } from './testkit.ts';

function sign(userId: string, transactionId: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const message = `ad_network=test&ad_unit=1&reward_amount=10&reward_item=Coin&timestamp=1&transaction_id=${transactionId}&user_id=${userId}`;
  const signature = createSign('SHA256').update(message).sign(privateKey).toString('base64url');
  return { raw: `${message}&signature=${signature}&key_id=1`, pem };
}

describe('rewarded coins', () => {
  it('verifies an AdMob signature, credits once, and enforces the daily cap', async () => {
    const box = harness(['boss@apex.test']);
    const admin = signup(box.game, 'boss@apex.test', 'device-reward-admin');
    const id = signup(box.game, 'ada@apex.test', 'device-reward-ada');
    box.game.createWrestler(id, draft('Ada Moss'));
    assert.equal(box.game.rewardAmount(), 5);
    assert.equal(box.game.rewardCap(), 5);
    box.game.setRewardSettings(admin, 50, 2, 300);
    const wrestler = box.game.world(id).me!;
    box.db.prepare('UPDATE wrestlers SET cash = 100 WHERE id = ?').run(wrestler.id);
    const first = sign(id, 'tx-1');
    box.game.ssvKeys = [{ keyId: '1', pem: first.pem }];
    const ok = await box.game.applySsv(first.raw);
    assert.equal(ok.status, 200);
    assert.equal(ok.credited, true);
    assert.equal(box.game.world(id).me?.cash, 150);
    const again = await box.game.applySsv(first.raw);
    assert.equal(again.credited, false);
    assert.equal(again.reason, 'duplicate');
    assert.equal(box.game.world(id).me?.cash, 150);
    const second = sign(id, 'tx-2');
    box.game.ssvKeys = [{ keyId: '1', pem: second.pem }];
    assert.equal((await box.game.applySsv(second.raw)).credited, true);
    const third = sign(id, 'tx-3');
    box.game.ssvKeys = [{ keyId: '1', pem: third.pem }];
    const capped = await box.game.applySsv(third.raw);
    assert.equal(capped.credited, false);
    assert.equal(capped.reason, 'cap');
    assert.equal(box.game.world(id).me?.cash, 200);
    const forged = first.raw.replace('tx-1', 'tx-9');
    assert.equal((await box.game.applySsv(forged)).status, 400);
    box.close();
  });

  it('falls back to AdMob when no rewarded sponsor is on, and uses the sponsor when one is', () => {
    const box = harness(['boss@apex.test']);
    const admin = signup(box.game, 'boss@apex.test', 'device-spon-admin');
    const id = signup(box.game, 'bea@apex.test', 'device-spon-bea');
    box.game.createWrestler(id, draft('Bea Moss'));
    assert.equal(box.game.rewardOffer(id).mode, 'admob');
    assert.equal(box.game.world(id).banner, null);
    const sponsor = box.game.saveSponsor(admin, {
      name: 'Lantern Oil',
      slot: 'rewarded',
      enabled: true,
      mediaUrl: 'https://example.com/spot.png',
      mediaKind: 'image',
    });
    assert.equal(box.game.rewardOffer(id).mode, 'sponsor');
    assert.equal(box.game.rewardOffer(id).sponsor?.name, 'Lantern Oil');
    box.game.saveSponsor(admin, { name: 'Ring Rope Co', slot: 'banner', enabled: true, logoUrl: 'https://example.com/rope.png' });
    assert.equal(box.game.world(id).banner?.name, 'Ring Rope Co');
    box.game.setSponsorEnabled(admin, sponsor, false);
    assert.equal(box.game.rewardOffer(id).mode, 'admob');
    assert.equal(box.game.rewardOffer(id).sponsor, null);
    box.close();
  });

  it('stops free coins at the cap, lets champions and purchases pass it, and still pays stakes in full', () => {
    const box = harness();
    const id = signup(box.game, 'cal@apex.test', 'device-cap-cal');
    box.game.createWrestler(id, draft('Cal Moss'));
    const me = box.game.world(id).me!;
    box.db.prepare('UPDATE wrestlers SET cash = 296, coin_accrued_at = ? WHERE id = ?').run(box.now - 3 * 60 * 60 * 1000, me.id);
    box.game.world(id);
    assert.equal(box.game.world(id).me?.cash, 300);
    assert.equal(box.game.world(id).rewards.freeCapped, true);
    box.game.creditCoins(id, 'ad-over', 'admob');
    assert.equal(box.game.world(id).me?.cash, 305);
    box.db.prepare(`UPDATE titles SET holder_id = ? WHERE id = 'yard-bell'`).run(me.id);
    box.db.prepare('UPDATE wrestlers SET coin_accrued_at = ? WHERE id = ?').run(box.now - 2 * 60 * 60 * 1000, me.id);
    box.game.world(id);
    assert.equal(box.game.world(id).me?.cash, 317);
    box.game.grantPurchasedCoins(id, 100);
    assert.equal(box.game.world(id).me?.cash, 417);
    box.close();
  });
});
