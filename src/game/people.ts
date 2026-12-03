import { findRosterWrestler, ROSTER } from '../data/roster';
import type { WrestlerLook } from './creation';
import { applyStage, careerStage, type CareerStage } from './career';
import { leagueById, type LeagueId } from './leagues';
import { TITLES } from './titles';
import type { PlayerState, RecordBook } from '../state/types';
import type { Alignment, WrestlerStats } from '../engine/matchEngine';

export interface WrestlerProfile {
  id: string;
  ringName: string;
  nickname: string;
  alignment: Alignment;
  look: WrestlerLook;
  stats: WrestlerStats;
  inRing: WrestlerStats;
  signatureMove: string;
  finisher: string;
  record: RecordBook;
  elo: number;
  fans: number;
  titles: string[];
  champion: boolean;
  age: number;
  stage: CareerStage;
  leagueId: LeagueId;
  leagueName: string;
  retired?: boolean;
}

export function profileFor(state: PlayerState, id: string): WrestlerProfile | null {
  const retired = state.hallOfFame.find((entry) => entry.id === id);
  if (retired && !(state.hasCreated && id === state.wrestler.id)) {
    return {
      id,
      ringName: retired.ringName,
      nickname: retired.nickname,
      alignment: retired.alignment,
      look: retired.look,
      stats: retired.stats,
      inRing: applyStage(retired.stats, retired.age),
      signatureMove: retired.signatureMove,
      finisher: retired.finisher,
      record: retired.record,
      elo: state.elo[id] ?? 0,
      fans: retired.fans,
      titles: retired.titles,
      champion: false,
      age: retired.age,
      stage: careerStage(retired.age),
      leagueId: retired.leagueId,
      leagueName: `${leagueById(retired.leagueId).name} · Hall of Fame`,
      retired: true,
    };
  }
  if (id === state.wrestler.id) {
    return {
      id,
      ringName: state.wrestler.ringName,
      nickname: state.wrestler.nickname,
      alignment: state.wrestler.alignment,
      look: state.look,
      stats: state.wrestler.stats,
      inRing: applyStage(state.wrestler.stats, state.playerAge),
      signatureMove: state.wrestler.signatureMove,
      finisher: state.wrestler.finisher,
      record: state.record,
      elo: state.elo[id] ?? 0,
      fans: state.playerFans,
      titles: beltNames(state, id),
      champion: beltNames(state, id).length > 0,
      age: state.playerAge,
      stage: careerStage(state.playerAge),
      leagueId: state.playerLeague,
      leagueName: leagueById(state.playerLeague).name,
    };
  }
  const wrestler = findRosterWrestler(id);
  const seat = state.rosterSeats[id];
  if (!wrestler || !seat) return null;
  return {
    id,
    ringName: wrestler.ringName,
    nickname: wrestler.nickname,
    alignment: wrestler.alignment,
    look: rosterLook(id),
    stats: wrestler.stats,
    inRing: applyStage(wrestler.stats, seat.age),
    signatureMove: wrestler.signatureMove,
    finisher: wrestler.finisher,
    record: state.rosterRecords[id] ?? { wins: 0, losses: 0, draws: 0 },
    elo: state.elo[id] ?? 0,
    fans: state.rosterFans[id] ?? 0,
    titles: beltNames(state, id),
    champion: beltNames(state, id).length > 0,
    age: seat.age,
    stage: careerStage(seat.age),
    leagueId: seat.leagueId,
    leagueName: leagueById(seat.leagueId).name,
  };
}

export function rosterIdsInLeague(state: PlayerState, leagueId: LeagueId): string[] {
  return ROSTER.map((wrestler) => wrestler.id).filter((id) => state.rosterSeats[id]?.leagueId === leagueId);
}

function beltNames(state: PlayerState, id: string): string[] {
  return TITLES.filter((title) => state.titleHolders[title.id] === id).map((title) => title.belt);
}

export function rosterLook(id: string): WrestlerLook {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 33 + id.charCodeAt(index)) >>> 0;
  const presets = ['comet', 'visor', 'crownlet', 'sash', 'spiral'] as const;
  const colors = ['#FFD700', '#3B82F6', '#EF4444', '#A1A1AA', '#22D3EE', '#A78BFA'] as const;
  const attire = ['trunks', 'jacket', 'robe', 'vest'] as const;
  return {
    preset: presets[hash % presets.length],
    primary: colors[hash % colors.length],
    attire: attire[Math.floor(hash / 7) % attire.length],
  };
}
