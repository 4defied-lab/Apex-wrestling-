import type { Alignment } from '../src/engine/matchEngine';

/** Face if face votes lead, heel if heel votes lead, otherwise neutral. A one-vote lead is enough. */
export function alignmentFromVotes(face: number, heel: number): Alignment {
  if (face > heel) return 'face';
  if (heel > face) return 'heel';
  return 'neutral';
}

export const VOTES_PER_DAY = 2;
