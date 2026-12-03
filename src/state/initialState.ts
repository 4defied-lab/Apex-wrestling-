import type { Wrestler } from '../engine/matchEngine';
import { ROSTER } from '../data/roster';
import { openingElo } from '../game/elo';
import { TITLES, type TitleId } from '../game/titles';
import type { PlayerState } from './types';

export const PLAYER_WRESTLER: Wrestler = {
  id: 'player-nova-quell',
  ringName: 'Nova Quell',
  nickname: 'The Unfinished Verse',
  alignment: 'face',
  stats: { power: 64, agility: 68, technique: 61, micSkill: 70 },
  signatureMove: 'Verse Breaker',
  finisher: 'Last Line',
  strategy: 'high_risk_flyer',
};

export function createInitialState(now = Date.now()): PlayerState {
  const elo: Record<string, number> = {
    [PLAYER_WRESTLER.id]: openingElo(PLAYER_WRESTLER.stats),
  };
  for (const wrestler of ROSTER) {
    elo[wrestler.id] = openingElo(wrestler.stats);
  }
  const titleHolders = {} as Record<TitleId, string>;
  for (const title of TITLES) {
    titleHolders[title.id] = title.openingHolderId;
  }
  return {
    wrestler: { ...PLAYER_WRESTLER, stats: { ...PLAYER_WRESTLER.stats } },
    energy: 85,
    energyUpdatedAt: now,
    cash: 15400,
    tokens: 45,
    record: { wins: 0, losses: 0, draws: 0 },
    titleHolders,
    promoBuff: null,
    lastPromoDay: null,
    news: [
      { id: 'seed-crown', text: 'Dirt Sheet: The Apex Crown sits with Malachai Graves.' },
      { id: 'seed-strap', text: 'Dirt Sheet: Sable Quill still owns the Meridian Strap.' },
      { id: 'seed-clear', text: 'Dirt Sheet: Nova Quell is cleared to work the Arena.' },
    ],
    elo,
    opponentId: 'kaden-vortex',
    challenge: null,
    lastSettledSeed: null,
  };
}

export function heldTitleIds(state: PlayerState): TitleId[] {
  return (Object.keys(state.titleHolders) as TitleId[]).filter(
    (id) => state.titleHolders[id] === state.wrestler.id,
  );
}
