import { describe, expect, it } from '@jest/globals';

import { adjustStat, novaDraft, pointsRemaining, STAT_BUDGET, validateDraft } from './creation';
import { GM_RESERVED } from './names';

describe('wrestler creation', () => {
  it('accepts the Nova Quell preset', () => {
    const result = validateDraft(novaDraft());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ringName).toBe('Nova Quell');
      expect(result.alignment).toBe('neutral');
      expect(result.signatureMove).toBe('Verse Breaker');
      expect(result.finisher).toBe('Last Line');
      expect(pointsRemaining(result.stats)).toBe(0);
    }
  });

  it('rejects an empty name, a broken budget, and identical moves', () => {
    const draft = novaDraft();
    draft.ringName = ' ';
    draft.stats = { power: 90, agility: 90, technique: 90, micSkill: 90 };
    draft.finisherChoice = 'custom';
    draft.customFinisher = 'Verse Breaker';
    const result = validateDraft(draft);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('Ring name'))).toBe(true);
      expect(result.errors.some((error) => error.includes(String(STAT_BUDGET)))).toBe(true);
      expect(result.errors.some((error) => error.includes('different'))).toBe(true);
    }
  });

  it('accepts a custom signature inside the point budget', () => {
    const draft = novaDraft();
    draft.ringName = 'Ivo Marsh';
    draft.nickname = 'The Quiet Bell';
    draft.alignment = 'heel';
    draft.signatureChoice = 'custom';
    draft.customSignature = 'Chapel Lariat';
    const result = validateDraft(draft);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.signatureMove).toBe('Chapel Lariat');
  });

  it('refuses to push a stat past the cap or the budget', () => {
    const stats = novaDraft().stats;
    expect(adjustStat({ ...stats, power: 90 }, 'power', 1)).toBeNull();
    expect(adjustStat(stats, 'power', 1)).toBeNull();
    const lowered = adjustStat(stats, 'power', -1);
    expect(lowered?.power).toBe(stats.power - 1);
    expect(adjustStat(lowered ?? stats, 'agility', 1)?.agility).toBe(stats.agility + 1);
  });

  it('refuses a starting age under 18 and keeps 18', () => {
    const under = novaDraft();
    under.age = 17;
    const result = validateDraft(under);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes('18'))).toBe(true);
    expect(validateDraft(novaDraft()).ok).toBe(true);
  });

  it('reserves names that start with GM-', () => {
    for (const ringName of ['GM-Stone', 'gm-stone', ' GM-x', '\tGm-Ace']) {
      const draft = novaDraft();
      draft.ringName = ringName;
      const result = validateDraft(draft);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0]).toBe(GM_RESERVED);
    }
    const nick = novaDraft();
    nick.nickname = ' gm-Kid';
    const nickResult = validateDraft(nick);
    expect(nickResult.ok).toBe(false);
    if (!nickResult.ok) expect(nickResult.errors).toContain(GM_RESERVED);
    const move = novaDraft();
    move.signatureChoice = 'custom';
    move.customSignature = 'GM-Lariat';
    const moveResult = validateDraft(move);
    expect(moveResult.ok).toBe(false);
    if (!moveResult.ok) expect(moveResult.errors).toContain(GM_RESERVED);
    const ordinary = novaDraft();
    ordinary.ringName = 'The GM';
    ordinary.nickname = 'Agm-one';
    expect(validateDraft(ordinary).ok).toBe(true);
  });
});
