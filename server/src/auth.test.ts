import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

import { createHttp } from './http.ts';
import { draft, harness, signup } from './testkit.ts';

describe('auth', () => {
  it('signs in with a canonical gmail alias and rejects a bad password', () => {
    const box = harness(['Boss@apex.test']);
    const id = signup(box.game, '  Shane.Test+arena@Gmail.com ');
    const { token } = box.game.login('shanetest@googlemail.com', 'password1', 'device-login-0001');
    assert.equal(box.game.accountIdForToken(token), id);
    assert.throws(() => box.game.login('shanetest@gmail.com', 'nope', 'device-login-0001'), /wrong/);
    assert.throws(() => signup(box.game, 'shane.test@gmail.com'), /already registered/);
    assert.equal(box.game.world(id).me, null);
    box.game.createWrestler(id, draft('Shane Moss'));
    assert.equal(box.game.world(id).me?.isAdmin, false);
    const admin = signup(box.game, 'boss@apex.test', 'device-admin-0001');
    assert.equal(box.game.world(admin).me, null);
    box.game.createWrestler(admin, draft('Boss Moss'));
    assert.equal(box.game.world(admin).me?.isAdmin, true);
    box.close();
  });

  it('answers /health', async () => {
    const box = harness();
    const server = createHttp(box.game);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as AddressInfo).port;
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal((await response.json()).ok, true);
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    box.close();
  });
});
