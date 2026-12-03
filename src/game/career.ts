import type { WrestlerStats } from '../engine/matchEngine';

export const AGE_FLOOR = 18;

export type CareerStage = 'Rookie' | 'Prime' | 'Veteran' | 'Legend';

export function careerStage(age: number): CareerStage {
  if (age < 25) return 'Rookie';
  if (age < 33) return 'Prime';
  if (age < 40) return 'Veteran';
  return 'Legend';
}

/** In-ring modifiers. Stored stats stay put so training and balance tests are unchanged. */
export function stageNote(age: number): string {
  const stage = careerStage(age);
  if (stage === 'Prime') return 'Prime: +2 Power, Agility, and Technique, +1 Mic in the ring.';
  if (stage === 'Veteran') return 'Veteran: −1 Power, −2 Agility, +2 Mic in the ring.';
  if (stage === 'Legend') return 'Legend: −2 Power, −4 Agility, −1 Technique, +3 Mic in the ring.';
  return 'Rookie: no in-ring modifier yet.';
}

export function applyStage(stats: WrestlerStats, age: number): WrestlerStats {
  const stage = careerStage(Math.max(AGE_FLOOR, age));
  const mod =
    stage === 'Prime'
      ? { power: 2, agility: 2, technique: 2, micSkill: 1 }
      : stage === 'Veteran'
        ? { power: -1, agility: -2, technique: 0, micSkill: 2 }
        : stage === 'Legend'
          ? { power: -2, agility: -4, technique: -1, micSkill: 3 }
          : { power: 0, agility: 0, technique: 0, micSkill: 0 };
  return {
    power: clamp(stats.power + mod.power),
    agility: clamp(stats.agility + mod.agility),
    technique: clamp(stats.technique + mod.technique),
    micSkill: clamp(stats.micSkill + mod.micSkill),
  };
}

function clamp(value: number): number {
  return Math.min(100, Math.max(0, value));
}
