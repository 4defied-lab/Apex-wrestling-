import type { Wrestler } from '../engine/matchEngine';
import { EXTRA_ROSTER } from './rosterExtra';

/**
 * Original Apex Wrestling roster. Ring names, nicknames, and moves are
 * fictional. Nothing here is a real-world promotion, performer, or trademark.
 */

export const KADEN_VORTEX: Wrestler = {
  id: 'kaden-vortex',
  ringName: 'Kaden Vortex',
  nickname: 'The Cyclone of Soweto',
  alignment: 'face',
  stats: { power: 70, agility: 88, technique: 76, micSkill: 79 },
  signatureMove: 'Storm Surge',
  finisher: 'Eye of the Cyclone',
  strategy: 'high_risk_flyer',
};

export const MALACHAI_GRAVES: Wrestler = {
  id: 'malachai-graves',
  ringName: 'Malachai Graves',
  nickname: 'The Iron Undertow',
  alignment: 'heel',
  stats: { power: 91, agility: 64, technique: 73, micSkill: 86 },
  signatureMove: 'Gravedigger Slam',
  finisher: 'Final Tide Driver',
  strategy: 'aggressive_brawl',
};

export const SABLE_QUILL: Wrestler = {
  id: 'sable-quill',
  ringName: 'Sable Quill',
  nickname: 'The Velvet Guillotine',
  alignment: 'heel',
  stats: { power: 60, agility: 72, technique: 91, micSkill: 80 },
  signatureMove: 'Ink Spiral',
  finisher: 'Last Sentence',
  strategy: 'technical_counter',
};

export const RIO_CALDER: Wrestler = {
  id: 'rio-calder',
  ringName: 'Rio Calder',
  nickname: 'The Sunburst Saint',
  alignment: 'face',
  stats: { power: 64, agility: 86, technique: 69, micSkill: 73 },
  signatureMove: 'Halo Split',
  finisher: 'Solar Eclipse',
  strategy: 'high_risk_flyer',
};

export const BRONT_VOSS: Wrestler = {
  id: 'bront-voss',
  ringName: 'Bront Voss',
  nickname: 'The Quarry Hymn',
  alignment: 'heel',
  stats: { power: 93, agility: 54, technique: 66, micSkill: 58 },
  signatureMove: 'Bedrock Lariat',
  finisher: 'Quarry Breaker',
  strategy: 'aggressive_brawl',
};

export const NIA_SOLENNE: Wrestler = {
  id: 'nia-solenne',
  ringName: 'Nia Solenne',
  nickname: 'The Quiet Arithmetic',
  alignment: 'face',
  stats: { power: 63, agility: 75, technique: 92, micSkill: 70 },
  signatureMove: 'Proof of Pain',
  finisher: 'Zero-Sum Lock',
  strategy: 'technical_counter',
};

export const JETT_MARROW: Wrestler = {
  id: 'jett-marrow',
  ringName: 'Jett Marrow',
  nickname: 'The Midnight Relay',
  alignment: 'face',
  stats: { power: 70, agility: 89, technique: 71, micSkill: 67 },
  signatureMove: 'Switchback Knee',
  finisher: 'Blackout Spiral',
  strategy: 'high_risk_flyer',
};

export const HESPER_DANE: Wrestler = {
  id: 'hesper-dane',
  ringName: 'Hesper Dane',
  nickname: 'The Lantern',
  alignment: 'heel',
  stats: { power: 66, agility: 70, technique: 88, micSkill: 77 },
  signatureMove: 'Wick Snap',
  finisher: 'Last Ember Lock',
  strategy: 'technical_counter',
};

export const AMOS_PIKE: Wrestler = {
  id: 'amos-pike',
  ringName: 'Amos Pike',
  nickname: 'The Mile Marker',
  alignment: 'face',
  stats: { power: 86, agility: 60, technique: 68, micSkill: 64 },
  signatureMove: 'Roadsign Club',
  finisher: 'Mile Marker Bomb',
  strategy: 'aggressive_brawl',
};

export const VESPER_QUINN: Wrestler = {
  id: 'vesper-quinn',
  ringName: 'Vesper Quinn',
  nickname: 'The Glass Overture',
  alignment: 'heel',
  stats: { power: 58, agility: 91, technique: 73, micSkill: 82 },
  signatureMove: 'Crystal Cutter',
  finisher: 'Shattered Encore',
  strategy: 'high_risk_flyer',
};

export function findRosterWrestler(id: string): Wrestler | undefined {
  return ROSTER.find((wrestler) => wrestler.id === id);
}

export const ROSTER: readonly Wrestler[] = [
  KADEN_VORTEX,
  MALACHAI_GRAVES,
  SABLE_QUILL,
  RIO_CALDER,
  BRONT_VOSS,
  NIA_SOLENNE,
  JETT_MARROW,
  HESPER_DANE,
  AMOS_PIKE,
  VESPER_QUINN,
  ...EXTRA_ROSTER,
];

/** Fixed bout so the placeholder screen and replays stay stable. */
export const SAMPLE_SEED = 20261202;

export const SAMPLE_BOUT = {
  seed: SAMPLE_SEED,
  home: KADEN_VORTEX,
  away: MALACHAI_GRAVES,
} as const;
