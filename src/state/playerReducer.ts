import type { HallOfFameEntry } from '../account/AccountRepository';
import { findRosterWrestler, ROSTER } from '../data/roster';
import { advanceCareer } from '../game/calendar';
import { clampStartingAge } from '../game/creation';
import { openingElo, nextElo } from '../game/elo';
import { ENERGY_MAX, TRAIN_COST, applyEnergyRegen } from '../game/energy';
import { applyFanDelta, fanDeltaForMatch, fanDeltaForPromo, opponentFanDelta, PLAYER_START_FANS, standingScore } from '../game/fans';
import { DEFAULT_STAKE } from '../game/stakes';
import { membersOf } from '../game/leagues';
import { TITLES } from '../game/titles';
import { primaryTitleId, resolveDueTournaments, slotKey, topChallenger } from '../game/tournaments';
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
    case 'setOpponent':
      return { ...state, opponentId: action.opponentId, challenge: null };
    case 'cycleOpponent':
      return { ...state, opponentId: nextOpponentId(state.opponentId), challenge: null };
    case 'createWrestler':
      return createWrestler(state, action.wrestler, action.look, action.age, action.newsId);
    case 'syncCalendar':
      return syncCalendar(state, action.today, action.nowMs);
    case 'enterTournament':
      return enterTournament(state, action.date, action.slot);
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
      return {
        ...state,
        lastPromoDay: action.day,
        promoBuff: action.promo,
        playerFans: applyFanDelta(state.playerFans, fanDeltaForPromo(action.promo.cheers, action.promo.boos)),
      };
    case 'retireWrestler':
      return retireWrestler(state, action.retiredOn);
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

  const rosterRecords = { ...state.rosterRecords };
  const prior = rosterRecords[payload.opponentId] ?? { wins: 0, losses: 0, draws: 0 };
  const opponentRecord = { ...prior };
  if (payload.outcome === 'win') opponentRecord.losses += 1;
  else if (payload.outcome === 'loss') opponentRecord.wins += 1;
  else opponentRecord.draws += 1;
  rosterRecords[payload.opponentId] = opponentRecord;

  const rosterFans = { ...state.rosterFans };
  rosterFans[payload.opponentId] = applyFanDelta(
    rosterFans[payload.opponentId] ?? 0,
    opponentFanDelta(payload.outcome),
  );
  const playerFans = applyFanDelta(
    state.playerFans,
    fanDeltaForMatch({
      outcome: payload.outcome,
      titleWon: Boolean(payload.titleId) && payload.outcome === 'win',
      finishersLanded: payload.finishersLanded ?? 0,
      reversals: payload.reversals ?? 0,
      bigSpots: payload.bigSpots ?? 0,
    }),
  );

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
    rosterRecords,
    cash: state.cash + payload.cash,
    promoBuff: null,
    lastSettledSeed: payload.seed,
    challenge: state.challenge?.titleId === payload.titleId ? null : state.challenge,
    titleHolders,
    playerFans,
    rosterFans,
    elo: {
      ...state.elo,
      [playerId]: nextElo(playerElo, opponentElo, playerScore),
      [payload.opponentId]: nextElo(opponentElo, playerElo, 1 - playerScore),
    },
    news: [{ id: `match-${payload.seed}`, text: payload.summary }, ...state.news].slice(0, 16),
    ...recordedTournament(state, payload, playerId),
  };
}

function recordedTournament(
  state: PlayerState,
  payload: FinishPayloadSafe,
  playerId: string,
): Pick<PlayerState, 'tournamentEntry' | 'tournamentResults'> {
  const entry = state.tournamentEntry;
  if (!entry || payload.titleId !== entry.titleId) {
    return { tournamentEntry: state.tournamentEntry, tournamentResults: state.tournamentResults };
  }
  const winnerId = payload.outcome === 'draw' ? entry.championId : payload.outcome === 'win' ? playerId : payload.opponentId;
  const id = slotKey(entry.date, state.playerLeague, entry.slot);
  const already = state.tournamentResults.some((result) => result.id === id);
  return {
    tournamentEntry: null,
    tournamentResults: already
      ? state.tournamentResults
      : [
          ...state.tournamentResults,
          {
            id,
            date: entry.date,
            leagueId: state.playerLeague,
            slot: entry.slot,
            titleId: entry.titleId,
            championId: entry.championId,
            challengerId: entry.championId === playerId ? payload.opponentId : playerId,
            winnerId,
            stake: payload.stake ?? DEFAULT_STAKE,
          },
        ],
  };
}

type FinishPayloadSafe = Extract<PlayerAction, { type: 'finishMatch' }>['payload'];

function createWrestler(
  state: PlayerState,
  wrestler: PlayerState['wrestler'],
  look: PlayerState['look'],
  age: number,
  newsId: string,
): PlayerState {
  if (state.hasCreated) return state;
  const nextId = state.hallOfFame.length > 0 ? `player-${newsId}` : state.wrestler.id;
  const nextWrestler = {
    ...wrestler,
    id: nextId,
    stats: { ...wrestler.stats },
  };
  const elo = { ...state.elo, [nextId]: openingElo(nextWrestler.stats) };
  const fresh = state.hallOfFame.length > 0;
  return {
    ...state,
    wrestler: nextWrestler,
    look: { ...look },
    playerAge: clampStartingAge(age),
    playerLeague: fresh ? 'yard' : state.playerLeague,
    playerFans: fresh ? PLAYER_START_FANS : state.playerFans,
    record: fresh ? { wins: 0, losses: 0, draws: 0 } : state.record,
    hasCreated: true,
    elo,
    news: [
      { id: newsId, text: `Dirt Sheet: ${nextWrestler.ringName}, "${nextWrestler.nickname}", is cleared for the Arena.` },
      ...state.news,
    ].slice(0, 16),
  };
}

function syncCalendar(state: PlayerState, today: string, nowMs?: number): PlayerState {
  const stepped = advanceCareer(
    {
      gameDate: state.gameDate,
      playerAge: state.playerAge,
      playerLeague: state.playerLeague,
      seats: state.rosterSeats,
      elo: state.elo,
      fans: { ...state.rosterFans, [state.wrestler.id]: state.playerFans },
      titleHolders: state.titleHolders,
      playerId: state.wrestler.id,
    },
    today,
  );
  const moved = stepped.sundays > 0 || stepped.gameDate !== state.gameDate;
  const dated = moved
    ? {
        ...state,
        gameDate: stepped.gameDate,
        playerAge: stepped.playerAge,
        playerLeague: stepped.playerLeague,
        rosterSeats: stepped.seats,
        titleHolders: stepped.titleHolders,
        news: [
          ...stepped.notes.map((note, index) => {
            const [id, ...rest] = note.split(' ');
            const name = id === state.wrestler.id ? state.wrestler.ringName : (findRosterWrestler(id)?.ringName ?? id);
            return { id: `sunday-${today}-${index}`, text: `Sunday: ${name} ${rest.join(' ')}` };
          }),
          ...state.news,
        ].slice(0, 16),
      }
    : state;
  if (nowMs === undefined) return dated;
  return resolveDueTournaments(dated, today, new Date(nowMs));
}

function enterTournament(state: PlayerState, date: string, slot: PlayerState['tournamentEntry'] extends infer T ? T extends { slot: infer S } ? S : never : never): PlayerState {
  if (!state.hasCreated) return state;
  const titleId = primaryTitleId(state.playerLeague);
  const id = slotKey(date, state.playerLeague, slot);
  if (state.tournamentResults.some((result) => result.id === id)) return state;
  const championId = state.titleHolders[titleId];
  if (!championId) return state;
  const fans = { ...state.rosterFans, [state.wrestler.id]: state.playerFans };
  const members = membersOf(state.playerLeague, state.rosterSeats, state.wrestler.id, state.playerLeague);
  const opponentId = championId === state.wrestler.id ? topChallenger(members, championId, state.elo, fans) : championId;
  if (!opponentId || opponentId === state.wrestler.id) return state;
  return {
    ...state,
    tournamentEntry: { date, slot, titleId, championId },
    challenge: { opponentId, titleId },
    opponentId,
  };
}

function retireWrestler(state: PlayerState, retiredOn: string): PlayerState {
  if (!state.hasCreated) return state;
  const titles = TITLES.filter((title) => state.titleHolders[title.id] === state.wrestler.id).map((title) => title.belt);
  const entry: HallOfFameEntry = {
    id: state.wrestler.id,
    ringName: state.wrestler.ringName,
    nickname: state.wrestler.nickname,
    alignment: state.wrestler.alignment,
    look: state.look,
    stats: { ...state.wrestler.stats },
    signatureMove: state.wrestler.signatureMove,
    finisher: state.wrestler.finisher,
    age: state.playerAge,
    record: { ...state.record },
    fans: state.playerFans,
    leagueId: state.playerLeague,
    titles,
    retiredOn,
  };
  const fans = { ...state.rosterFans, [state.wrestler.id]: state.playerFans };
  const titleHolders = { ...state.titleHolders };
  for (const title of TITLES) {
    if (titleHolders[title.id] !== state.wrestler.id) continue;
    const replacement = membersOf(title.leagueId, state.rosterSeats, state.wrestler.id, state.playerLeague)
      .filter((id) => id !== state.wrestler.id)
      .sort((a, b) => standingScore(state.elo[b] ?? 0, fans[b] ?? 0) - standingScore(state.elo[a] ?? 0, fans[a] ?? 0))[0];
    if (replacement) titleHolders[title.id] = replacement;
  }
  return {
    ...state,
    hasCreated: false,
    hallOfFame: [entry, ...state.hallOfFame],
    titleHolders,
  };
}

function nextOpponentId(current: string): string {
  const ids = ROSTER.map((wrestler) => wrestler.id);
  const index = ids.indexOf(current);
  return ids[(index + 1 + ids.length) % ids.length] ?? ids[0];
}

export { ENERGY_MAX };
