import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BUILTIN_TERMS } from './speechTerms.ts';
import { findHateSpeech } from './speech.ts';

describe('hate speech filter', () => {
  it('blocks slurs, including obfuscated and South African forms', () => {
    assert.equal(findHateSpeech('you kaffir', BUILTIN_TERMS), 'kaffir');
    assert.equal(findHateSpeech('k a f f i r', BUILTIN_TERMS), 'kaffir');
    assert.equal(findHateSpeech('k4ff1r', BUILTIN_TERMS), 'kaffir');
    assert.equal(findHateSpeech('n1gg3r', BUILTIN_TERMS), 'nigger');
    assert.ok(findHateSpeech('m.o.f.f.i.e', BUILTIN_TERMS));
  });

  it('allows trash talk and ordinary words', () => {
    const line = "You're a coward and a bastard. I'll break you, you worthless bitch.";
    assert.equal(findHateSpeech(line, BUILTIN_TERMS), null);
    assert.equal(findHateSpeech('classic grape raccoon spice Pakistan Nigeria', BUILTIN_TERMS), null);
    assert.equal(findHateSpeech('Have a fag after the bout.', BUILTIN_TERMS), null);
  });
});
