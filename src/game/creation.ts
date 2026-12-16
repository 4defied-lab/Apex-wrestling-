import type { Alignment, Strategy, Wrestler, WrestlerStats } from '../engine/matchEngine';
import { GM_RESERVED, isReservedGmName } from './names';

export const STAT_MIN = 40;
export const STAT_MAX = 90;
/** Nova Quell's build is the point budget: 64 + 68 + 61 + 70. */
export const STAT_BUDGET = 263;
export const AGE_MIN = 18;
export const AGE_MAX_CREATE = 40;

export const AVATAR_PRESETS = ['comet', 'visor', 'crownlet', 'sash', 'spiral'] as const;
export type AvatarPreset = (typeof AVATAR_PRESETS)[number];

export const ATTIRE_OPTIONS = ['trunks', 'jacket', 'robe', 'vest'] as const;
export type Attire = (typeof ATTIRE_OPTIONS)[number];

export const LOOK_COLORS = ['#FFD700', '#3B82F6', '#EF4444', '#A1A1AA', '#22D3EE', '#A78BFA'] as const;

export interface WrestlerLook {
  preset: AvatarPreset;
  primary: string;
  attire: Attire;
}

export const SIGNATURE_MOVES = [
  'Verse Breaker',
  'Storm Surge',
  'Pocket Gospel',
  'Lantern Whip',
  'Glass Knee',
  'Iron Psalm',
  'Switchback Elbow',
  'Halo Cutter',
] as const;

export const FINISHER_MOVES = [
  'Last Line',
  'Eye of the Cyclone',
  'Final Tide Driver',
  'Midnight Verdict',
  'Solar Brand',
  'Quarry Breaker',
  'Shattered Encore',
  'Zero-Sum Lock',
] as const;

export const CUSTOM_MOVE = 'custom';

export interface WrestlerDraft {
  ringName: string;
  nickname: string;
  alignment: Alignment;
  look: WrestlerLook;
  stats: WrestlerStats;
  signatureChoice: string;
  customSignature: string;
  finisherChoice: string;
  customFinisher: string;
  strategy: Strategy;
  age: number;
}

export const NOVA_LOOK: WrestlerLook = {
  preset: 'comet',
  primary: '#FFD700',
  attire: 'jacket',
};

export function novaDraft(): WrestlerDraft {
  return {
    ringName: 'Nova Quell',
    nickname: 'The Unfinished Verse',
    alignment: 'neutral',
    look: { ...NOVA_LOOK },
    stats: { power: 64, agility: 68, technique: 61, micSkill: 70 },
    signatureChoice: 'Verse Breaker',
    customSignature: '',
    finisherChoice: 'Last Line',
    customFinisher: '',
    strategy: 'high_risk_flyer',
    age: AGE_MIN,
  };
}

export function pointsSpent(stats: WrestlerStats): number {
  return stats.power + stats.agility + stats.technique + stats.micSkill;
}

export function pointsRemaining(stats: WrestlerStats): number {
  return STAT_BUDGET - pointsSpent(stats);
}

/** Every trainable stat at the existing cap. */
export function maxedStats(): WrestlerStats {
  return { power: STAT_MAX, agility: STAT_MAX, technique: STAT_MAX, micSkill: STAT_MAX };
}

export function adjustStat(stats: WrestlerStats, key: keyof WrestlerStats, delta: number): WrestlerStats | null {
  const nextValue = stats[key] + delta;
  if (nextValue < STAT_MIN || nextValue > STAT_MAX) return null;
  const next = { ...stats, [key]: nextValue };
  if (pointsSpent(next) > STAT_BUDGET) return null;
  return next;
}

export interface DraftSuccess {
  ok: true;
  ringName: string;
  nickname: string;
  alignment: Alignment;
  look: WrestlerLook;
  stats: WrestlerStats;
  signatureMove: string;
  finisher: string;
  strategy: Strategy;
  age: number;
}

export interface DraftFailure {
  ok: false;
  errors: string[];
}

export function validateDraft(draft: WrestlerDraft): DraftSuccess | DraftFailure {
  const errors: string[] = [];
  const ringName = draft.ringName.trim();
  const nickname = draft.nickname.trim();
  const reservedName =
    isReservedGmName(draft.ringName) ||
    isReservedGmName(draft.nickname) ||
    (draft.signatureChoice === CUSTOM_MOVE && isReservedGmName(draft.customSignature)) ||
    (draft.finisherChoice === CUSTOM_MOVE && isReservedGmName(draft.customFinisher));
  if (reservedName) errors.push(GM_RESERVED);
  if (!/^[A-Za-z][A-Za-z' .-]{1,23}$/.test(ringName)) {
    errors.push('Ring name needs 2–24 letters.');
  }
  if (!/^[A-Za-z][A-Za-z' .-]{1,31}$/.test(nickname)) {
    errors.push('Nickname needs 2–32 letters.');
  }
  if (!AVATAR_PRESETS.includes(draft.look.preset)) errors.push('Pick an illustrated look.');
  if (!ATTIRE_OPTIONS.includes(draft.look.attire)) errors.push('Pick an attire.');
  if (!LOOK_COLORS.includes(draft.look.primary as (typeof LOOK_COLORS)[number])) {
    errors.push('Pick a colour from the card.');
  }
  for (const key of ['power', 'agility', 'technique', 'micSkill'] as const) {
    const value = draft.stats[key];
    if (!Number.isInteger(value) || value < STAT_MIN || value > STAT_MAX) {
      errors.push(`${key} must sit between ${STAT_MIN} and ${STAT_MAX}.`);
    }
  }
  if (pointsSpent(draft.stats) !== STAT_BUDGET) {
    errors.push(`Spend the full ${STAT_BUDGET} stat points.`);
  }
  const signatureMove = resolveMove(draft.signatureChoice, draft.customSignature, SIGNATURE_MOVES);
  const finisher = resolveMove(draft.finisherChoice, draft.customFinisher, FINISHER_MOVES);
  if (!signatureMove) errors.push('Choose a signature, or write one of your own.');
  if (!finisher) errors.push('Choose a finisher, or write one of your own.');
  if (signatureMove && finisher && signatureMove.toLowerCase() === finisher.toLowerCase()) {
    errors.push('Signature and finisher have to be different moves.');
  }
  if (!Number.isInteger(draft.age) || draft.age < AGE_MIN || draft.age > 80) {
    errors.push(`Age has to be a whole number from ${AGE_MIN} up.`);
  }
  if (errors.length > 0 || !signatureMove || !finisher) return { ok: false, errors };
  return {
    ok: true,
    ringName,
    nickname,
    alignment: 'neutral',
    look: { ...draft.look },
    stats: { ...draft.stats },
    signatureMove,
    finisher,
    strategy: draft.strategy,
    age: draft.age,
  };
}

export function clampStartingAge(age: number): number {
  if (!Number.isFinite(age)) return AGE_MIN;
  return Math.min(AGE_MAX_CREATE, Math.max(AGE_MIN, Math.round(age)));
}

export function toWrestler(valid: DraftSuccess, id: string): Wrestler {
  return {
    id,
    ringName: valid.ringName,
    nickname: valid.nickname,
    alignment: valid.alignment,
    stats: { ...valid.stats },
    signatureMove: valid.signatureMove,
    finisher: valid.finisher,
    strategy: valid.strategy,
  };
}

function resolveMove(choice: string, custom: string, list: readonly string[]): string | null {
  if (choice === CUSTOM_MOVE) {
    const name = custom.trim();
    if (!/^[A-Za-z][A-Za-z' .0-9-]{1,31}$/.test(name)) return null;
    return name;
  }
  return list.includes(choice) ? choice : null;
}
