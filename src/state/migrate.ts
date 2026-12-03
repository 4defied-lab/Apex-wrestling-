import { PLAYER_START_FANS } from '../game/fans';
import { NOVA_LOOK, type WrestlerLook, AVATAR_PRESETS, ATTIRE_OPTIONS, LOOK_COLORS } from '../game/creation';
import { AGE_FLOOR } from '../game/career';
import { openingElo } from '../game/elo';
import { LEAGUE_IDS, PLAYER_START_LEAGUE, type LeagueId, type Seat } from '../game/leagues';
import { localDay } from '../game/time';
import { createInitialState } from './initialState';
import type { PlayerState, RecordBook } from './types';

/**
 * Loads a saved career. Saves written before wrestler creation (Nova Quell on the
 * shell) have no `hasCreated` or `look`; those still open as a finished career.
 */
export function migratePlayerState(raw: unknown): PlayerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<PlayerState>;
  const incoming = parsed.wrestler;
  if (!incoming || typeof incoming.id !== 'string' || typeof incoming.ringName !== 'string') return null;

  const base = createInitialState(typeof parsed.energyUpdatedAt === 'number' ? parsed.energyUpdatedAt : Date.now());
  const wrestler = {
    ...base.wrestler,
    ...incoming,
    stats: { ...base.wrestler.stats, ...(incoming.stats ?? {}) },
  };
  const look = isLook(parsed.look) ? parsed.look : { ...NOVA_LOOK };
  const hasCreated = typeof parsed.hasCreated === 'boolean' ? parsed.hasCreated : true;
  const rosterRecords = mergeRecords(base.rosterRecords, parsed.rosterRecords);
  const elo = { ...base.elo, ...(parsed.elo ?? {}) };
  if (typeof elo[wrestler.id] !== 'number') elo[wrestler.id] = openingElo(wrestler.stats);

  return {
    ...base,
    wrestler,
    look,
    hasCreated,
    energy: typeof parsed.energy === 'number' ? parsed.energy : base.energy,
    energyUpdatedAt: typeof parsed.energyUpdatedAt === 'number' ? parsed.energyUpdatedAt : base.energyUpdatedAt,
    cash: typeof parsed.cash === 'number' ? parsed.cash : base.cash,
    tokens: typeof parsed.tokens === 'number' ? parsed.tokens : base.tokens,
    record: isRecord(parsed.record) ? parsed.record : base.record,
    rosterRecords,
    titleHolders: { ...base.titleHolders, ...(parsed.titleHolders ?? {}) },
    promoBuff: parsed.promoBuff ?? null,
    lastPromoDay: typeof parsed.lastPromoDay === 'string' ? parsed.lastPromoDay : null,
    news: Array.isArray(parsed.news) && parsed.news.length > 0 ? parsed.news : base.news,
    elo,
    playerFans: typeof parsed.playerFans === 'number' ? Math.max(0, Math.round(parsed.playerFans)) : PLAYER_START_FANS,
    rosterFans: { ...base.rosterFans, ...numericMap(parsed.rosterFans) },
    accountId: typeof parsed.accountId === 'string' ? parsed.accountId : '',
    hallOfFame: Array.isArray(parsed.hallOfFame) ? parsed.hallOfFame : [],
    playerAge: typeof parsed.playerAge === 'number' ? Math.max(AGE_FLOOR, Math.round(parsed.playerAge)) : AGE_FLOOR,
    playerLeague: isLeague(parsed.playerLeague) ? parsed.playerLeague : PLAYER_START_LEAGUE,
    gameDate: typeof parsed.gameDate === 'string' ? parsed.gameDate : localDay(new Date()),
    rosterSeats: mergeSeats(base.rosterSeats, parsed.rosterSeats),
    opponentId: typeof parsed.opponentId === 'string' ? parsed.opponentId : base.opponentId,
    challenge: parsed.challenge ?? null,
    tournamentEntry: null,
    tournamentResults: Array.isArray(parsed.tournamentResults) ? parsed.tournamentResults : [],
    lastSettledSeed: typeof parsed.lastSettledSeed === 'number' ? parsed.lastSettledSeed : null,
  };
}

function mergeRecords(
  base: Record<string, RecordBook>,
  incoming: Record<string, RecordBook> | undefined,
): Record<string, RecordBook> {
  const next: Record<string, RecordBook> = {};
  for (const [id, record] of Object.entries(base)) next[id] = { ...record };
  if (!incoming) return next;
  for (const [id, record] of Object.entries(incoming)) {
    if (isRecord(record)) next[id] = { ...record };
  }
  return next;
}

function isRecord(value: unknown): value is RecordBook {
  if (!value || typeof value !== 'object') return false;
  const record = value as RecordBook;
  return [record.wins, record.losses, record.draws].every((entry) => typeof entry === 'number');
}

function mergeSeats(base: Record<string, Seat>, incoming: Record<string, Seat> | undefined): Record<string, Seat> {
  const next: Record<string, Seat> = {};
  for (const [id, seat] of Object.entries(base)) next[id] = { ...seat, age: Math.max(AGE_FLOOR, seat.age) };
  if (!incoming) return next;
  for (const [id, seat] of Object.entries(incoming)) {
    if (seat && isLeague(seat.leagueId) && typeof seat.age === 'number') {
      next[id] = { leagueId: seat.leagueId, age: Math.max(AGE_FLOOR, Math.round(seat.age)) };
    }
  }
  return next;
}

function numericMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const next: Record<string, number> = {};
  for (const [id, fans] of Object.entries(value as Record<string, unknown>)) {
    if (typeof fans === 'number') next[id] = Math.max(0, Math.round(fans));
  }
  return next;
}

function isLeague(value: unknown): value is LeagueId {
  return typeof value === 'string' && (LEAGUE_IDS as readonly string[]).includes(value);
}

function isLook(value: unknown): value is WrestlerLook {
  if (!value || typeof value !== 'object') return false;
  const look = value as WrestlerLook;
  return (
    AVATAR_PRESETS.includes(look.preset) &&
    ATTIRE_OPTIONS.includes(look.attire) &&
    LOOK_COLORS.includes(look.primary as (typeof LOOK_COLORS)[number])
  );
}
