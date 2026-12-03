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
  opponentId: string;
  challenge: Challenge | null;
  lastSettledSeed: number | null;
}

export interface FinishPayload {
  opponentId: string;
  outcome: 'win' | 'loss' | 'draw';
  cash: number;
  titleId: TitleId | null;
  seed: number;
  summary: string;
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
  | { type: 'syncCalendar'; today: string }
  | { type: 'finishMatch'; payload: FinishPayload };
