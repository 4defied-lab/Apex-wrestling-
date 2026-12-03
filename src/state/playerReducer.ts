import { ROSTER } from '../data/roster';
import { nextElo } from '../game/elo';
import { ENERGY_MAX, TRAIN_COST, applyEnergyRegen } from '../game/energy';
import { createInitialState } from './initialState';
import type { PlayerAction, PlayerState } from './types';

export const initialPlayerState = createInitialState(0);

export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
  switch (action.type) {
    case 'hydrate':
      return action.state;
    case 'syncEnergy':
      return withEnergy(state, action.now);
    case 'train':
      return train(state, action.stat, action.now);
    case 'setStrategy':
      return { ...state, wrestler: { ...state.wrestler, strategy: action.strategy } };
    case 'cycleOpponent':
      return { ...state, opponentId: nextOpponentId(state.opponentId), challenge: null };
    case 'queueChallenge':
      return {
        ...state,
        challenge: { opponentId: action.opponentId, titleId: action.titleId },
        opponentId: action.opponentId,
      };
    case 'clearChallenge':
      return { ...state, challenge: null };
    case 'submitPromo':
      if (state.lastPromoDay === action.day) return state;
      return { ...state, lastPromoDay: action.day, promoBuff: action.promo };
    case 'finishMatch':
      return finishMatch(state, action.payload);
    default:
      return state;
  }
}

function withEnergy(state: PlayerState, now: number): PlayerState {
  const regen = applyEnergyRegen(state.energy, state.energyUpdatedAt, now);
  if (regen.energy === state.energy && regen.energyUpdatedAt === state.energyUpdatedAt) return state;
  return { ...state, energy: regen.energy, energyUpdatedAt: regen.energyUpdatedAt };
}

function train(state: PlayerState, stat: keyof PlayerState['wrestler']['stats'], now: number): PlayerState {
  const refreshed = withEnergy(state, now);
  if (refreshed.wrestler.stats[stat] >= 100) return refreshed;
  if (refreshed.energy < TRAIN_COST) return refreshed;
  return {
    ...refreshed,
    energy: refreshed.energy - TRAIN_COST,
    wrestler: {
      ...refreshed.wrestler,
      stats: {
        ...refreshed.wrestler.stats,
        [stat]: Math.min(100, refreshed.wrestler.stats[stat] + 1),
      },
    },
  };
}

function finishMatch(state: PlayerState, payload: FinishPayloadSafe): PlayerState {
  if (state.lastSettledSeed === payload.seed) return state;
  const playerId = state.wrestler.id;
  const playerElo = state.elo[playerId] ?? 1000;
  const opponentElo = state.elo[payload.opponentId] ?? 1000;
  const playerScore = payload.outcome === 'win' ? 1 : payload.outcome === 'draw' ? 0.5 : 0;
  const record = { ...state.record };
  if (payload.outcome === 'win') record.wins += 1;
  else if (payload.outcome === 'loss') record.losses += 1;
  else record.draws += 1;

  const titleHolders = { ...state.titleHolders };
  if (payload.titleId) {
    const holder = titleHolders[payload.titleId];
    if (payload.outcome === 'win') titleHolders[payload.titleId] = playerId;
    else if (payload.outcome === 'loss' && holder === playerId) {
      titleHolders[payload.titleId] = payload.opponentId;
    }
  }

  return {
    ...state,
    record,
    cash: state.cash + payload.cash,
    promoBuff: null,
    lastSettledSeed: payload.seed,
    challenge: state.challenge?.titleId === payload.titleId ? null : state.challenge,
    titleHolders,
    elo: {
      ...state.elo,
      [playerId]: nextElo(playerElo, opponentElo, playerScore),
      [payload.opponentId]: nextElo(opponentElo, playerElo, 1 - playerScore),
    },
    news: [{ id: `match-${payload.seed}`, text: payload.summary }, ...state.news].slice(0, 16),
  };
}

type FinishPayloadSafe = Extract<PlayerAction, { type: 'finishMatch' }>['payload'];

function nextOpponentId(current: string): string {
  const ids = ROSTER.map((wrestler) => wrestler.id);
  const index = ids.indexOf(current);
  return ids[(index + 1 + ids.length) % ids.length] ?? ids[0];
}

export { ENERGY_MAX };
