import type { HallOfFameEntry } from '../account/AccountRepository';
import type { Strategy, StatBuffs, Wrestler } from '../engine/matchEngine';
import type { WrestlerLook } from '../game/creation';
import type { LeagueId, Seat } from '../game/leagues';
import type { TitleId } from '../game/titles';

export type StatKey = 'power' | 'agility' | 'technique' | 'micSkill';

export interface NewsItem {
  id: string;
  text: string;
}

export interface PromoBuffState {
  buffs: StatBuffs;
  label: string;
  cheers: number;
  boos: number;
}

export interface Challenge {
  opponentId: string;
  titleId: TitleId;
}

export interface RecordBook {
  wins: number;
  losses: number;
  draws: number;
}

export interface PlayerState {
  wrestler: Wrestler;
  look: WrestlerLook;
  hasCreated: boolean;
  playerAge: number;
  playerLeague: LeagueId;
  gameDate: string;
  rosterSeats: Record<string, Seat>;
  energy: number;
  energyUpdatedAt: number;
  cash: number;
  tokens: number;
  record: RecordBook;
  rosterRecords: Record<string, RecordBook>;
  titleHolders: Record<TitleId, string>;
  promoBuff: PromoBuffState | null;
  lastPromoDay: string | null;
  news: NewsItem[];
  elo: Record<string, number>;
  playerFans: number;
  rosterFans: Record<string, number>;
  accountId: string;
  hallOfFame: HallOfFameEntry[];
  opponentId: string;
  challenge: Challenge | null;
  tournamentEntry: TournamentEntry | null;
  tournamentResults: TournamentResult[];
  lastSettledSeed: number | null;
}

export type TournamentSlotId = 'morning' | 'afternoon' | 'evening';

export interface TournamentResult {
  id: string;
  date: string;
  leagueId: LeagueId;
  slot: TournamentSlotId;
  titleId: TitleId;
  championId: string;
  challengerId: string;
  winnerId: string;
  stake: number;
}

export interface TournamentEntry {
  date: string;
  slot: TournamentSlotId;
  titleId: TitleId;
  championId: string;
}

export interface FinishPayload {
  opponentId: string;
  outcome: 'win' | 'loss' | 'draw';
  cash: number;
  titleId: TitleId | null;
  seed: number;
  summary: string;
  finishersLanded?: number;
  reversals?: number;
  bigSpots?: number;
  stake?: number;
}

export type PlayerAction =
  | { type: 'hydrate'; state: PlayerState }
  | { type: 'syncEnergy'; now: number }
  | { type: 'train'; stat: StatKey; now: number }
  | { type: 'setStrategy'; strategy: Strategy }
  | { type: 'setOpponent'; opponentId: string }
  | { type: 'cycleOpponent' }
  | { type: 'queueChallenge'; opponentId: string; titleId: TitleId }
  | { type: 'clearChallenge' }
  | { type: 'submitPromo'; day: string; promo: PromoBuffState }
  | { type: 'createWrestler'; wrestler: Wrestler; look: WrestlerLook; age: number; newsId: string }
  | { type: 'syncCalendar'; today: string; nowMs?: number }
  | { type: 'retireWrestler'; retiredOn: string }
  | { type: 'enterTournament'; date: string; slot: TournamentSlotId }
  | { type: 'finishMatch'; payload: FinishPayload };
