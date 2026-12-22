import type { Alignment, Strategy } from '../src/engine/matchEngine';
import type { LeagueId } from '../src/game/leagues';
import type { TitleId } from '../src/game/titles';
import type { BellSlotId } from './clock';

export const MIN_STAKE = 50;
export const CHAMPION_STAKE = 150;
export const FREE_COIN_CAP = 300;
export const START_CASH = 500;
export const ROUND_MS = 20_000;
export const TALK_MAX = 200;
export const PROMO_MAX = 280;
export const POST_GAP_MS = 15_000;
export const POST_WINDOW_MS = 10 * 60 * 1000;
export const POST_WINDOW_MAX = 8;

export type FlexKind = 'record' | 'fans' | 'elo' | 'title' | 'win';
export type VoteSide = 'face' | 'heel';
export type PromoSide = 'cheer' | 'boo';

export interface Look {
  preset: 'comet' | 'visor' | 'crownlet' | 'sash' | 'spiral';
  primary: string;
  attire: 'trunks' | 'jacket' | 'robe' | 'vest';
}

export interface PublicWrestler {
  id: string;
  ringName: string;
  nickname: string;
  alignment: Alignment;
  look: Look;
  stats: { power: number; agility: number; technique: number; micSkill: number };
  signatureMove: string;
  finisher: string;
  strategy: Strategy;
  age: number;
  leagueId: LeagueId;
  elo: number;
  fans: number;
  wins: number;
  losses: number;
  draws: number;
  online: boolean;
  retired: boolean;
  champion: boolean;
  /** Votes you still have today on this wrestler. Null on yourself and on retired rows. */
  votesLeft: number | null;
  /** Admin viewers only. Omitted entirely for everyone else. */
  faceVotes?: number;
  heelVotes?: number;
}

export interface BanView {
  warning: number;
  minutes: number;
  until: number;
  message: string;
}

export interface SponsorCard {
  id: string;
  name: string;
  logoUrl: string | null;
  linkUrl: string | null;
  label: string | null;
  mediaUrl: string | null;
  mediaKind: 'image' | 'video' | null;
}

export interface RewardOffer {
  reward: number;
  cap: number;
  remaining: number;
  freeCap: number;
  freeCapped: boolean;
  mode: 'admob' | 'sponsor';
  sponsor: SponsorCard | null;
}

export interface SponsorAdmin extends SponsorCard {
  slot: 'title' | 'banner' | 'presented' | 'rewarded';
  titleId: string | null;
  enabled: boolean;
  impressions: number;
  clicks: number;
}

export interface Me extends PublicWrestler {
  accountId: string;
  email: string;
  cash: number;
  tokens: number;
  energy: number;
  lastPromoDay: string | null;
  promoBuff: { label: string; cheers: number; boos: number } | null;
  boothOpen: boolean;
  isAdmin: boolean;
  ban: BanView | null;
  flagCount: number;
  coinRate: number;
}

export interface TitleView {
  id: TitleId;
  division: string;
  belt: string;
  leagueId: LeagueId;
  holderId: string | null;
  holderName: string | null;
}

export interface BellView {
  leagueId: LeagueId;
  slot: BellSlotId;
  label: string;
  hour: number;
  startsAt: number;
  status: 'open' | 'resolved';
  entered: boolean;
  note: string | null;
}

export interface ChallengeView {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  titleId: TitleId | null;
  titleName: string | null;
  stake: number;
  incoming: boolean;
}

export interface MatchEventView {
  index: number;
  text: string;
  type: 'standard' | 'reversal' | 'finisher' | 'pinfall';
  bigSpot: boolean;
  attackerId: string;
  defenderId: string;
  attackerHealth: number;
  defenderHealth: number;
  attackerMomentum: number;
  defenderMomentum: number;
}

export interface MatchView {
  id: string;
  opponentName: string;
  opponentAlignment: Alignment;
  opponentChampion: boolean;
  youAre: 'red' | 'blue';
  stake: number;
  titleName: string | null;
  partnerName: string | null;
  phase: 'picking' | 'done';
  round: number;
  deadline: number;
  yourPick: Strategy | null;
  events: MatchEventView[];
  yourHealth: number;
  yourMomentum: number;
  theirHealth: number;
  theirMomentum: number;
  result: { outcome: 'win' | 'loss' | 'draw'; cash: number; summary: string } | null;
}

export interface FeedPost {
  id: string;
  kind: 'talk' | 'flex' | 'promo';
  authorId: string;
  authorName: string;
  alignment: Alignment;
  champion: boolean;
  body: string;
  flexLabel: string | null;
  flexDetail: string | null;
  targetId: string | null;
  targetName: string | null;
  cheers: number;
  boos: number;
  yourVote: 'cheer' | 'boo' | null;
  createdAt: number;
}

export interface World {
  me: Me | null;
  email: string | null;
  emailVerified: boolean;
  gameDate: string;
  serverNow: number;
  players: PublicWrestler[];
  hall: PublicWrestler[];
  titles: TitleView[];
  bells: BellView[];
  nextBellAt: number;
  nextBellLabel: string;
  challenges: ChallengeView[];
  queued: boolean;
  match: MatchView | null;
  news: string[];
  notice: string | null;
  feed: FeedPost[];
  rewards: RewardOffer;
  banner: SponsorCard | null;
  presentedBy: string | null;
  tag: { id: string; name: string; partner: string; wins: number; losses: number; draws: number; titles: string[] } | null;
  tagInvites: { id: string; fromName: string; name: string }[];
}

export interface FlagRow {
  id: number;
  accountId: string;
  username: string;
  surface: string;
  sample: string;
  term: string;
  warning: number;
  banMinutes: number;
  bannedUntil: number;
  createdAt: number;
  active: boolean;
}

export interface TallyRow {
  id: string;
  ringName: string;
  leagueId: LeagueId;
  alignment: Alignment;
  faceVotes: number;
  heelVotes: number;
}
