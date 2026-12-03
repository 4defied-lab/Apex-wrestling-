import { findRosterWrestler } from '../data/roster';
import { simulateMatch, type Wrestler } from '../engine/matchEngine';
import type { PlayerState, TournamentResult, TournamentSlotId } from '../state/types';
import { nextElo } from './elo';
import { standingScore } from './fans';
import { membersOf, type LeagueId } from './leagues';
import { localDay } from './time';
import { TITLES, type TitleId } from './titles';
import { DEFAULT_STAKE } from './stakes';

export const TOURNAMENT_SLOTS = [
  { id: 'morning', hour: 10, label: 'Morning Bell' },
  { id: 'afternoon', hour: 15, label: 'Afternoon Bell' },
  { id: 'evening', hour: 20, label: 'Evening Bell' },
] as const;

export type SlotId = TournamentSlotId;

/** Each league books three title defences every local day. */
export function slotsForDay(date: string, leagueId: LeagueId): { id: string; slot: SlotId; hour: number; label: string }[] {
  return TOURNAMENT_SLOTS.map((slot) => ({
    id: slotKey(date, leagueId, slot.id),
    slot: slot.id,
    hour: slot.hour,
    label: slot.label,
  }));
}

export function slotKey(date: string, leagueId: LeagueId, slot: SlotId): string {
  return `${date}:${leagueId}:${slot}`;
}

export function defenceCount(results: TournamentResult[], titleId: TitleId, date: string): number {
  return results.filter((result) => result.titleId === titleId && result.date === date).length;
}

export function primaryTitleId(leagueId: LeagueId): TitleId {
  return TITLES.find((title) => title.leagueId === leagueId)?.id ?? 'apex-crown';
}

export function slotStart(date: string, hour: number): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1, hour, 0, 0, 0);
}

export function dueSlots(date: string, now: Date): SlotId[] {
  return TOURNAMENT_SLOTS.filter((slot) => now.getTime() >= slotStart(date, slot.hour).getTime()).map((slot) => slot.id);
}

export function nextTournament(now: Date): { date: string; slot: SlotId; label: string; starts: Date } {
  const date = localDay(now);
  for (const slot of TOURNAMENT_SLOTS) {
    const starts = slotStart(date, slot.hour);
    if (starts.getTime() > now.getTime()) return { date, slot: slot.id, label: slot.label, starts };
  }
  const tomorrow = new Date(now.getTime());
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextDate = localDay(tomorrow);
  const morning = TOURNAMENT_SLOTS[0];
  return { date: nextDate, slot: morning.id, label: morning.label, starts: slotStart(nextDate, morning.hour) };
}

export function topChallenger(
  memberIds: string[],
  championId: string,
  elo: Record<string, number>,
  fans: Record<string, number>,
  skipId?: string,
): string | null {
  const pool = memberIds.filter((id) => id !== championId && id !== skipId);
  pool.sort((a, b) => standingScore(elo[b] ?? 0, fans[b] ?? 0) - standingScore(elo[a] ?? 0, fans[a] ?? 0) || a.localeCompare(b));
  return pool[0] ?? null;
}

/** Resolve one automatic title defence. The player is never the auto challenger. */
export function autoDefence(
  state: PlayerState,
  leagueId: LeagueId,
  slot: SlotId,
  date: string,
): TournamentResult | null {
  const titleId = primaryTitleId(leagueId);
  const championId = state.titleHolders[titleId];
  if (!championId) return null;
  const fans = { ...state.rosterFans, [state.wrestler.id]: state.playerFans };
  const challengerId = topChallenger(
    membersOf(leagueId, state.rosterSeats, state.wrestler.id, state.playerLeague),
    championId,
    state.elo,
    fans,
    state.wrestler.id,
  );
  if (!challengerId || challengerId === championId) return null;
  const champion = asWrestler(state, championId);
  const challenger = asWrestler(state, challengerId);
  if (!champion || !challenger) return null;
  const bout = simulateMatch(champion, challenger, { seed: hashSeed(slotKey(date, leagueId, slot)) });
  const winnerId = bout.method === 'time_limit_draw' ? championId : (bout.winnerId ?? championId);
  return {
    id: slotKey(date, leagueId, slot),
    date,
    leagueId,
    slot,
    titleId,
    championId,
    challengerId,
    winnerId,
    stake: DEFAULT_STAKE,
  };
}

export function resolveDueTournaments(state: PlayerState, today: string, now: Date): PlayerState {
  let next = state;
  for (const leagueId of ['apex', 'vanguard', 'heartland', 'yard'] as const) {
    for (const slot of dueSlots(today, now)) {
      const id = slotKey(today, leagueId, slot);
      if (next.tournamentResults.some((result) => result.id === id)) continue;
      if (next.tournamentEntry?.date === today && next.tournamentEntry.slot === slot && next.playerLeague === leagueId) {
        continue;
      }
      const result = autoDefence(next, leagueId, slot, today);
      if (result) next = commitDefence(next, result);
    }
  }
  return next;
}

function commitDefence(state: PlayerState, result: TournamentResult): PlayerState {
  const challengerWon = result.winnerId === result.challengerId && result.winnerId !== result.championId;
  const drawn = result.winnerId !== result.challengerId && result.winnerId !== result.championId;
  const titleHolders = { ...state.titleHolders };
  if (challengerWon) titleHolders[result.titleId] = result.challengerId;
  const elo = { ...state.elo };
  const champElo = elo[result.championId] ?? 1000;
  const chalElo = elo[result.challengerId] ?? 1000;
  const chalScore = challengerWon ? 1 : drawn ? 0.5 : 0;
  elo[result.challengerId] = nextElo(chalElo, champElo, chalScore);
  elo[result.championId] = nextElo(champElo, chalElo, 1 - chalScore);
  return {
    ...state,
    elo,
    titleHolders,
    tournamentResults: [...state.tournamentResults, result],
  };
}

function asWrestler(state: PlayerState, id: string): Wrestler | null {
  if (id === state.wrestler.id) return state.wrestler;
  return findRosterWrestler(id) ?? null;
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
