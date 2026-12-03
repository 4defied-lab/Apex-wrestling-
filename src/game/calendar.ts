import type { TitleId } from './titles';
import { TITLES } from './titles';
import {
  leagueById,
  membersOf,
  promoteAndRelegate,
  type LeagueId,
  type Seat,
} from './leagues';
import { AGE_FLOOR } from './career';
import { standingScore } from './fans';

export interface CareerClock {
  gameDate: string;
  playerAge: number;
  playerLeague: LeagueId;
  seats: Record<string, Seat>;
  elo: Record<string, number>;
  fans: Record<string, number>;
  titleHolders: Record<TitleId, string>;
  playerId: string;
}

export interface CalendarStep extends CareerClock {
  sundays: number;
  notes: string[];
}

/** Sundays in (from, to], using calendar dates only. The start day itself does not count. */
export function sundaysCrossed(fromIso: string, toIso: string): number {
  if (toIso <= fromIso) return 0;
  const cursor = parseDay(fromIso);
  const end = parseDay(toIso);
  cursor.setDate(cursor.getDate() + 1);
  let count = 0;
  while (cursor.getTime() <= end.getTime()) {
    if (cursor.getDay() === 0) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Move the save's calendar up to `today`. Each Sunday crossed ages every wrestler
 * by one year (never under 18) and runs promotion and relegation once.
 */
export function advanceCareer(clock: CareerClock, today: string): CalendarStep {
  if (today <= clock.gameDate) {
    return {
      ...clock,
      seats: copySeats(clock.seats),
      titleHolders: { ...clock.titleHolders },
      fans: clock.fans,
      sundays: 0,
      notes: [],
    };
  }
  const sundays = sundaysCrossed(clock.gameDate, today);
  let seats = copySeats(clock.seats);
  let playerLeague = clock.playerLeague;
  let playerAge = Math.max(AGE_FLOOR, clock.playerAge);
  let titleHolders = { ...clock.titleHolders };
  const notes: string[] = [];
  for (const seat of Object.values(seats)) seat.age = Math.max(AGE_FLOOR, seat.age);
  for (let week = 0; week < sundays; week += 1) {
    playerAge += 1;
    for (const seat of Object.values(seats)) seat.age += 1;
    const moved = promoteAndRelegate(seats, clock.elo, clock.fans, clock.playerId, playerLeague);
    seats = moved.seats;
    playerLeague = moved.playerLeague;
    for (const move of moved.moves) {
      const verb = leagueIndex(move.to) < leagueIndex(move.from) ? 'moves up to' : 'drops to';
      notes.push(`${move.id} ${verb} ${leagueById(move.to).name}.`);
    }
    titleHolders = titlesForLeagues(titleHolders, seats, clock.elo, clock.fans, clock.playerId, playerLeague);
  }
  return {
    gameDate: today,
    playerAge,
    playerLeague,
    seats,
    elo: clock.elo,
    fans: clock.fans,
    titleHolders,
    playerId: clock.playerId,
    sundays,
    notes,
  };
}

function titlesForLeagues(
  holders: Record<TitleId, string>,
  seats: Record<string, Seat>,
  elo: Record<string, number>,
  fans: Record<string, number>,
  playerId: string,
  playerLeague: LeagueId,
): Record<TitleId, string> {
  const next = { ...holders };
  for (const title of TITLES) {
    const holder = next[title.id];
    const holderLeague = holder === playerId ? playerLeague : seats[holder]?.leagueId;
    if (holderLeague === title.leagueId) continue;
    const candidates = membersOf(title.leagueId, seats, playerId, playerLeague).sort(
      (a, b) => standingScore(elo[b] ?? 0, fans[b] ?? 0) - standingScore(elo[a] ?? 0, fans[a] ?? 0) || a.localeCompare(b),
    );
    if (candidates[0]) next[title.id] = candidates[0];
  }
  return next;
}

function copySeats(seats: Record<string, Seat>): Record<string, Seat> {
  const next: Record<string, Seat> = {};
  for (const [id, seat] of Object.entries(seats)) next[id] = { ...seat };
  return next;
}

export function formatGameDate(iso: string): string {
  const date = parseDay(iso);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function leagueIndex(id: LeagueId): number {
  return ['apex', 'vanguard', 'heartland', 'yard'].indexOf(id);
}

function parseDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function leagueLabel(id: LeagueId): string {
  return leagueById(id).name;
}
