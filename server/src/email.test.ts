import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { canonicalEmail, loginEmail } from './email.ts';

describe('email identity', () => {
  it('trims and lowercases the login form', () => {
    assert.equal(loginEmail('  Shane@Example.com '), 'shane@example.com');
  });

  it('folds gmail dots, plus tags, and googlemail.com into one canonical address', () => {
    assert.equal(canonicalEmail('  Shane.Test+arena@Gmail.com '), 'shanetest@gmail.com');
    assert.equal(canonicalEmail('shanetest@googlemail.com'), 'shanetest@gmail.com');
    assert.equal(canonicalEmail('shane.test+promo@yahoo.com'), 'shane.test@yahoo.com');
    assert.notEqual(canonicalEmail('shane.test@yahoo.com'), canonicalEmail('shanetest@yahoo.com'));
  });
});
