/**
 * Apex Wrestling match engine.
 *
 * A pure, seedable simulation of a singles match. The same two wrestlers
 * and the same seed always produce the same play-by-play. Pass a seed to
 * replay a bout; omit it and the engine draws a live seed.
 *
 * Balance knobs live on `MATCH_BALANCE`. Strategy is a triangle:
 * aggressive brawl beats high-risk flyer, flyer beats technical counter,
 * and technical counter beats brawl.
 */

export type Alignment = 'face' | 'heel' | 'neutral';

export type Strategy = 'aggressive_brawl' | 'technical_counter' | 'high_risk_flyer';

export interface WrestlerStats {
  power: number;
  agility: number;
  technique: number;
  micSkill: number;
}

/** Temporary promo modifiers. Added to base stats, then clamped to 0–100. */
export type StatBuffs = Partial<WrestlerStats>;

export interface Wrestler {
  id: string;
  ringName: string;
  nickname: string;
  alignment: Alignment;
  stats: WrestlerStats;
  signatureMove: string;
  finisher: string;
  strategy: Strategy;
  buffs?: StatBuffs;
}

export type MoveCategory = 'strike' | 'grapple' | 'aerial' | 'submission';

export type EventType = 'standard' | 'reversal' | 'finisher' | 'pinfall';

export type EventMoveKind =
  | MoveCategory
  | 'signature'
  | 'finisher'
  | 'pin'
  | 'kickout'
  | 'bell'
  | 'draw';

export interface MatchEvent {
  type: EventType;
  text: string;
  attackerHealth: number;
  defenderHealth: number;
  attackerMomentum: number;
  defenderMomentum: number;
  /** Exchange number. The opening bell is turn 0 and does not count toward the limit. */
  turn: number;
  /**
   * Wrestler who initiated the exchange. On a reversal they are the one
   * who got countered; `damageToId` names whoever actually lost health.
   */
  attackerId: string;
  defenderId: string;
  bigSpot: boolean;
  /** Position in the play-by-play, starting at 0. */
  index: number;
  moveName: string | null;
  moveCategory: EventMoveKind | null;
  damage: number;
  damageToId: string | null;
  kickout: boolean;
  /** A finisher was attempted and escaped. */
  escaped: boolean;
  /** Mic-driven hope spot fired on this exchange. */
  comeback: boolean;
}

export interface MatchResult {
  events: MatchEvent[];
  winnerId: string | null;
  loserId: string | null;
  method: 'pinfall' | 'time_limit_draw';
  /** Exchange turns actually played, not counting the opening bell. */
  turns: number;
  seed: number;
  finalHealth: Record<string, number>;
  finalMomentum: Record<string, number>;
}

export interface SimulateOptions {
  /** Any integer. The same seed replays the same match. */
  seed?: number;
}

export interface Move {
  name: string;
  category: MoveCategory;
  min: number;
  max: number;
  /** Base whiff weight before agility shrinks it. */
  risk: number;
}

/**
 * Every dial the simulation listens to. Damage, momentum, and pin odds
 * all read from here so a balance pass does not require a scavenger hunt.
 */
export const MATCH_BALANCE = {
  maxTurns: 40,
  startingHealth: 100,
  /** Opening momentum = base + micSkill * perMic, then clamped. */
  openingMomentumBase: 6,
  openingMomentumPerMic: 0.12,
  finisherMomentum: 80,
  finisherHealthThreshold: 45,
  signatureMomentum: 55,
  /** Chance to spend a signature on a turn where it is available. */
  signatureAttemptChance: 0.72,
  maxSignatures: 2,
  signatureDamageMultiplier: 1.4,
  /** Signatures are a little harder to catch and reverse. */
  signatureReversalScale: 0.75,
  pinHealthThreshold: 18,
  /** At or below this, a hurt wrestler is covered after any clean hit. */
  forcedCoverHealth: 8,
  normalCoverChance: 0.72,
  signatureCoverChance: 0.88,
  /** Brawl > flyer > counter > brawl. Kept small so equal-stat matchups stay near 60%. */
  strategyEdgeMultiplier: 1.03,
  /** Extra momentum on a hit when the attacker's strategy has the edge. */
  edgeMomentumBonus: 1,
  /** Attacker with the edge is slightly harder to reverse. */
  edgeReversalSuppression: 0.01,
  /** Defender whose strategy beats the attacker reverses more often. */
  edgeReversalBonus: 0.012,
  /** Technical counter with the matchup: a modest specialist bump, not a lock. */
  counterEdgeReversalBonus: 0.006,
  /** No free reversal bonus outside the matchup, so flyers can still beat counters. */
  counterFlatReversalBonus: 0,
  /** Flyers' own aerials and finishers hit harder. This is craft, separate from the triangle. */
  flyerCraftMultiplier: 1.14,
  /** Who initiates: agility and momentum tilt, the roll keeps a 50-point gap from owning the match. */
  initiativeAgility: 0.07,
  initiativeMomentum: 0.06,
  initiativeRoll: 64,
  minReversal: 0.03,
  maxReversal: 0.42,
  comebackHealth: 34,
  comebackMomentum: 38,
  comebackChanceBase: 0.05,
  comebackChancePerMic: 1 / 320,
  momentumGainBase: 4,
  momentumGainSpread: 3,
  /** Ordinary hits are scaled down so matches have time for kickouts. Finishers skip this. */
  standardDamageScale: 0.44,
  /** Hit momentum is multiplied by 1 + micSkill / this. */
  micMomentumDivisor: 240,
  hitMomentumDrain: 5,
  submissionMomentumDrain: 3,
  missMomentumLoss: 7,
  missMomentumGain: 3,
  reversalMomentumLoss: 12,
  reversalMomentumGain: 14,
  finisherEscapeMomentumLoss: 18,
  finisherEscapeMomentumGain: 16,
  kickoutMomentumGain: 14,
  kickoutMomentumLoss: 10,
  finisherKickoutPenalty: 0.26,
} as const;

export const STRATEGY_BEATS: Record<Strategy, Strategy> = {
  aggressive_brawl: 'high_risk_flyer',
  high_risk_flyer: 'technical_counter',
  technical_counter: 'aggressive_brawl',
};

export const STRATEGY_WEIGHTS: Record<Strategy, Record<MoveCategory, number>> = {
  aggressive_brawl: { strike: 0.46, grapple: 0.36, aerial: 0.06, submission: 0.12 },
  technical_counter: { strike: 0.16, grapple: 0.22, aerial: 0.08, submission: 0.54 },
  high_risk_flyer: { strike: 0.14, grapple: 0.12, aerial: 0.64, submission: 0.1 },
};

/** Original move names. Generic wrestling words only — no real-world trademarks. */
export const MOVES: readonly Move[] = [
  { name: 'Pocket Rocket Elbow', category: 'strike', min: 9, max: 14, risk: 0.08 },
  { name: 'Lantern Lariat', category: 'strike', min: 9, max: 14, risk: 0.09 },
  { name: 'Quarry Forearm', category: 'strike', min: 8, max: 13, risk: 0.07 },
  { name: 'Split-Second Chop', category: 'strike', min: 8, max: 13, risk: 0.06 },
  { name: 'Broadcast Club', category: 'strike', min: 10, max: 15, risk: 0.1 },
  { name: 'Spine Rake Slam', category: 'grapple', min: 10, max: 15, risk: 0.11 },
  { name: 'Wharf Side Suplex', category: 'grapple', min: 11, max: 16, risk: 0.12 },
  { name: 'Switchback Scoop', category: 'grapple', min: 10, max: 15, risk: 0.1 },
  { name: 'Dockside Driver', category: 'grapple', min: 11, max: 16, risk: 0.13 },
  { name: 'Beartrap Powerslam', category: 'grapple', min: 10, max: 15, risk: 0.11 },
  { name: 'Springboard Cutter', category: 'aerial', min: 14, max: 19, risk: 0.18 },
  { name: 'Corkscrew Crossbody', category: 'aerial', min: 13, max: 18, risk: 0.16 },
  { name: 'Moonsault Press', category: 'aerial', min: 14, max: 20, risk: 0.2 },
  { name: 'Ropewalk Knee', category: 'aerial', min: 13, max: 18, risk: 0.15 },
  { name: 'Phoenix Dive', category: 'aerial', min: 12, max: 18, risk: 0.14 },
  { name: 'Ink Spiral Lock', category: 'submission', min: 8, max: 12, risk: 0.07 },
  { name: 'Calf Compass', category: 'submission', min: 7, max: 12, risk: 0.06 },
  { name: 'Overhead Wrist Clutch', category: 'submission', min: 8, max: 13, risk: 0.08 },
  { name: 'Figure Loom', category: 'submission', min: 8, max: 12, risk: 0.07 },
  { name: 'Lantern Stretch', category: 'submission', min: 9, max: 13, risk: 0.09 },
];

const STRATEGIES: readonly Strategy[] = [
  'aggressive_brawl',
  'technical_counter',
  'high_risk_flyer',
];

const ALIGNMENTS: readonly Alignment[] = ['face', 'heel', 'neutral'];

const STAT_KEYS = ['power', 'agility', 'technique', 'micSkill'] as const;

type StatKey = (typeof STAT_KEYS)[number];

type Rng = () => number;

interface FighterState {
  wrestler: Wrestler;
  stats: WrestlerStats;
  health: number;
  momentum: number;
  signaturesUsed: number;
}

interface Cover {
  coverer: FighterState;
  fallen: FighterState;
  finisher: boolean;
  fromReversal: boolean;
}

interface Exchange {
  event: MatchEvent;
  cover: Cover | null;
}

export function strategyBeats(attacker: Strategy, defender: Strategy): boolean {
  return STRATEGY_BEATS[attacker] === defender;
}

/** mulberry32. Returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  return rngFromState(seed).next;
}

export interface RngStream {
  next: () => number;
  snapshot: () => number;
}

/** Same sequence as `mulberry32`. `snapshot()` is the state before the next call. */
export function rngFromState(state: number): RngStream {
  let current = state >>> 0;
  return {
    snapshot: () => current >>> 0,
    next: () => {
      current = (current + 0x6d2b79f5) | 0;
      let t = Math.imul(current ^ (current >>> 15), 1 | current);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function simulateMatch(
  wrestlerA: Wrestler,
  wrestlerB: Wrestler,
  options?: SimulateOptions,
): MatchResult {
  assertWrestler(wrestlerA, 'First wrestler');
  assertWrestler(wrestlerB, 'Second wrestler');
  if (wrestlerA.id === wrestlerB.id) {
    throw new Error('A match needs two different wrestlers');
  }

  const seed = resolveSeed(options?.seed, wrestlerA, wrestlerB);
  const rng = mulberry32(seed);
  const red = toFighter(wrestlerA);
  const blue = toFighter(wrestlerB);
  const events: MatchEvent[] = [];

  pushEvent(events, bellEvent(red, blue));

  let turns = 0;
  let winner: FighterState | null = null;
  let loser: FighterState | null = null;

  for (let turn = 1; turn <= MATCH_BALANCE.maxTurns; turn += 1) {
    turns = turn;
    const { attacker, defender } = chooseAttacker(red, blue, rng);
    const exchange = playExchange(attacker, defender, turn, rng);
    pushEvent(events, exchange.event);

    if (exchange.cover) {
      const fell = playCover(exchange.cover, turn, rng, events);
      if (fell) {
        winner = exchange.cover.coverer;
        loser = exchange.cover.fallen;
        break;
      }
    }
  }

  if (!winner || !loser) {
    pushEvent(events, drawEvent(red, blue, turns));
    winner = null;
    loser = null;
  }

  return {
    events,
    winnerId: winner ? winner.wrestler.id : null,
    loserId: loser ? loser.wrestler.id : null,
    method: winner ? 'pinfall' : 'time_limit_draw',
    turns,
    seed,
    finalHealth: {
      [red.wrestler.id]: red.health,
      [blue.wrestler.id]: blue.health,
    },
    finalMomentum: {
      [red.wrestler.id]: red.momentum,
      [blue.wrestler.id]: blue.momentum,
    },
  };
}

/** Exchanges resolved each time both wrestlers lock a strategy. */
export const LIVE_EXCHANGES = 3;

/** A missed live pick. The booth calls brawl so the round still happens. */
export const MISSED_STRATEGY: Strategy = 'aggressive_brawl';

export interface LiveFighterSnapshot {
  wrestler: Wrestler;
  health: number;
  momentum: number;
  signaturesUsed: number;
}

export interface LiveMatchSnapshot {
  rng: number;
  turn: number;
  finished: boolean;
  winnerId: string | null;
  loserId: string | null;
  method: 'pinfall' | 'time_limit_draw' | null;
  red: LiveFighterSnapshot;
  blue: LiveFighterSnapshot;
}

export function openLiveMatch(
  wrestlerA: Wrestler,
  wrestlerB: Wrestler,
  seed: number,
): { snapshot: LiveMatchSnapshot; events: MatchEvent[] } {
  assertWrestler(wrestlerA, 'First wrestler');
  assertWrestler(wrestlerB, 'Second wrestler');
  if (wrestlerA.id === wrestlerB.id) throw new Error('A match needs two different wrestlers');
  const red = toFighter(wrestlerA);
  const blue = toFighter(wrestlerB);
  const events: MatchEvent[] = [];
  pushEvent(events, bellEvent(red, blue));
  return {
    events,
    snapshot: {
      rng: seed >>> 0,
      turn: 0,
      finished: false,
      winnerId: null,
      loserId: null,
      method: null,
      red: freezeFighter(red, wrestlerA),
      blue: freezeFighter(blue, wrestlerB),
    },
  };
}

/** Play the next round with the strategies both sides locked. Same seed stream, continued health. */
export function playLiveRound(
  snapshot: LiveMatchSnapshot,
  strategyRed: Strategy,
  strategyBlue: Strategy,
): { snapshot: LiveMatchSnapshot; events: MatchEvent[] } {
  if (snapshot.finished) return { snapshot, events: [] };
  const rng = rngFromState(snapshot.rng);
  const red = restoreFighter(snapshot.red, strategyRed);
  const blue = restoreFighter(snapshot.blue, strategyBlue);
  const events: MatchEvent[] = [];
  let turn = snapshot.turn;
  let winner: FighterState | null = null;
  let loser: FighterState | null = null;
  let played = 0;
  while (played < LIVE_EXCHANGES && turn < MATCH_BALANCE.maxTurns && !winner) {
    turn += 1;
    played += 1;
    const pair = chooseAttacker(red, blue, rng.next);
    const exchange = playExchange(pair.attacker, pair.defender, turn, rng.next);
    pushEvent(events, exchange.event);
    if (exchange.cover) {
      const fell = playCover(exchange.cover, turn, rng.next, events);
      if (fell) {
        winner = exchange.cover.coverer;
        loser = exchange.cover.fallen;
      }
    }
  }
  let finished = false;
  let winnerId: string | null = null;
  let loserId: string | null = null;
  let method: LiveMatchSnapshot['method'] = null;
  if (winner && loser) {
    finished = true;
    method = 'pinfall';
    winnerId = winner.wrestler.id;
    loserId = loser.wrestler.id;
  } else if (turn >= MATCH_BALANCE.maxTurns) {
    pushEvent(events, drawEvent(red, blue, turn));
    finished = true;
    method = 'time_limit_draw';
  }
  return {
    events,
    snapshot: {
      rng: rng.snapshot(),
      turn,
      finished,
      winnerId,
      loserId,
      method,
      red: freezeFighter(red, snapshot.red.wrestler),
      blue: freezeFighter(blue, snapshot.blue.wrestler),
    },
  };
}

function cloneWrestler(wrestler: Wrestler): Wrestler {
  return {
    ...wrestler,
    stats: { ...wrestler.stats },
    buffs: wrestler.buffs ? { ...wrestler.buffs } : undefined,
  };
}

function freezeFighter(fighter: FighterState, base: Wrestler): LiveFighterSnapshot {
  return {
    wrestler: cloneWrestler(base),
    health: fighter.health,
    momentum: fighter.momentum,
    signaturesUsed: fighter.signaturesUsed,
  };
}

function restoreFighter(snap: LiveFighterSnapshot, strategy: Strategy): FighterState {
  const wrestler = cloneWrestler({ ...snap.wrestler, strategy });
  return {
    wrestler,
    stats: effectiveStats(wrestler),
    health: snap.health,
    momentum: snap.momentum,
    signaturesUsed: snap.signaturesUsed,
  };
}

function playExchange(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  rng: Rng,
): Exchange {
  const comeback = maybeComeback(attacker, rng);
  const hasEdge = strategyBeats(attacker.wrestler.strategy, defender.wrestler.strategy);

  if (finisherReady(attacker, defender)) {
    return playFinisher(attacker, defender, turn, rng, comeback, hasEdge);
  }

  if (signatureReady(attacker) && rng() < MATCH_BALANCE.signatureAttemptChance) {
    return playNamedMove(attacker, defender, turn, rng, comeback, hasEdge, 'signature');
  }

  const category = pickWeighted(rng, STRATEGY_WEIGHTS[attacker.wrestler.strategy]);
  const move = pickMove(rng, category);
  return playStandardMove(attacker, defender, turn, rng, comeback, hasEdge, move);
}

function playFinisher(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  rng: Rng,
  comeback: boolean,
  hasEdge: boolean,
): Exchange {
  const finisher = attacker.wrestler.finisher;
  if (rng() < finisherEscapeChance(attacker, defender)) {
    changeMomentum(attacker, -MATCH_BALANCE.finisherEscapeMomentumLoss);
    changeMomentum(defender, MATCH_BALANCE.finisherEscapeMomentumGain);
    return {
      event: createEvent(attacker, defender, {
        type: 'reversal',
        text: escapeText(attacker, defender, finisher, turn, comeback),
        turn,
        bigSpot: true,
        moveName: finisher,
        moveCategory: 'finisher',
        damage: 0,
        damageToId: null,
        escaped: true,
        comeback,
      }),
      cover: null,
    };
  }

  const offenseStat = styleStat(attacker.wrestler.strategy);
  const offense = attacker.stats[offenseStat];
  const craftCategory: MoveCategory =
    offenseStat === 'agility' ? 'aerial' : offenseStat === 'technique' ? 'submission' : 'grapple';
  const damage = rollDamage(
    20,
    30,
    offense,
    defender.stats.technique,
    (hasEdge ? MATCH_BALANCE.strategyEdgeMultiplier : 1) * craftMultiplier(attacker, craftCategory),
    rng,
    1,
  );
  changeHealth(defender, -damage);
  changeMomentum(attacker, rolledMomentum(attacker, rng) + (hasEdge ? MATCH_BALANCE.edgeMomentumBonus : 0));
  changeMomentum(defender, -MATCH_BALANCE.hitMomentumDrain);

  return {
    event: createEvent(attacker, defender, {
      type: 'finisher',
      text: finisherText(attacker, defender, turn, comeback),
      turn,
      bigSpot: true,
      moveName: finisher,
      moveCategory: 'finisher',
      damage,
      damageToId: defender.wrestler.id,
      comeback,
    }),
    cover: { coverer: attacker, fallen: defender, finisher: true, fromReversal: false },
  };
}

function playNamedMove(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  rng: Rng,
  comeback: boolean,
  hasEdge: boolean,
  kind: 'signature',
): Exchange {
  attacker.signaturesUsed += 1;
  const move = signatureTemplate(attacker);
  return resolveOffensiveMove(attacker, defender, turn, rng, comeback, hasEdge, move, {
    typeOnHit: 'standard',
    bigSpotOnHit: true,
    reversalScale: MATCH_BALANCE.signatureReversalScale,
    damageMultiplier:
      MATCH_BALANCE.signatureDamageMultiplier *
      (hasEdge ? MATCH_BALANCE.strategyEdgeMultiplier : 1) *
      craftMultiplier(attacker, move.category),
    hitText: signatureText(attacker, defender, turn, comeback),
    coverChance: MATCH_BALANCE.signatureCoverChance,
    moveCategory: kind,
    moveName: attacker.wrestler.signatureMove,
  });
}

function playStandardMove(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  rng: Rng,
  comeback: boolean,
  hasEdge: boolean,
  move: Move,
): Exchange {
  return resolveOffensiveMove(attacker, defender, turn, rng, comeback, hasEdge, move, {
    typeOnHit: 'standard',
    bigSpotOnHit: comeback,
    reversalScale: 1,
    damageMultiplier: (hasEdge ? MATCH_BALANCE.strategyEdgeMultiplier : 1) * craftMultiplier(attacker, move.category),
    hitText: hitText(attacker, defender, move.name, turn, comeback),
    coverChance: MATCH_BALANCE.normalCoverChance,
    moveCategory: move.category,
    moveName: move.name,
  });
}

interface MoveResolution {
  typeOnHit: EventType;
  bigSpotOnHit: boolean;
  reversalScale: number;
  damageMultiplier: number;
  hitText: string;
  coverChance: number;
  moveCategory: EventMoveKind;
  moveName: string;
}

function resolveOffensiveMove(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  rng: Rng,
  comeback: boolean,
  hasEdge: boolean,
  move: Move,
  resolution: MoveResolution,
): Exchange {
  if (rng() < missChance(move.risk, attacker.stats.agility, hasEdge)) {
    changeMomentum(attacker, -MATCH_BALANCE.missMomentumLoss);
    changeMomentum(defender, MATCH_BALANCE.missMomentumGain);
    return {
      event: createEvent(attacker, defender, {
        type: 'standard',
        text: missText(attacker, defender, resolution.moveName, turn, comeback),
        turn,
        bigSpot: comeback,
        moveName: resolution.moveName,
        moveCategory: resolution.moveCategory,
        damage: 0,
        damageToId: null,
        comeback,
      }),
      cover: null,
    };
  }

  if (rng() < reversalChance(move, attacker, defender) * resolution.reversalScale) {
    const damage = reversalDamage(defender, rng);
    changeHealth(attacker, -damage);
    changeMomentum(attacker, -MATCH_BALANCE.reversalMomentumLoss);
    changeMomentum(defender, MATCH_BALANCE.reversalMomentumGain + Math.round(defender.stats.micSkill / 20));
    const cover =
      attacker.health <= MATCH_BALANCE.pinHealthThreshold
        ? { coverer: defender, fallen: attacker, finisher: false, fromReversal: true }
        : null;
    return {
      event: createEvent(attacker, defender, {
        type: 'reversal',
        text: reversalText(attacker, defender, resolution.moveName, turn, comeback),
        turn,
        bigSpot: comeback || resolution.bigSpotOnHit,
        moveName: resolution.moveName,
        moveCategory: resolution.moveCategory,
        damage,
        damageToId: attacker.wrestler.id,
        comeback,
      }),
      cover,
    };
  }

  const offense = attacker.stats[categoryStat(move.category)];
  const damage = rollDamage(
    move.min,
    move.max,
    offense,
    defender.stats.technique,
    resolution.damageMultiplier,
    rng,
  );
  changeHealth(defender, -damage);
  const gain =
    rolledMomentum(attacker, rng) +
    (hasEdge ? MATCH_BALANCE.edgeMomentumBonus : 0) +
    (comeback ? 4 : 0);
  changeMomentum(attacker, gain);
  changeMomentum(defender, -MATCH_BALANCE.hitMomentumDrain);
  if (move.category === 'submission') {
    changeMomentum(defender, -MATCH_BALANCE.submissionMomentumDrain);
  }

  const cover = wantsCover(defender.health, resolution.coverChance, rng)
    ? { coverer: attacker, fallen: defender, finisher: false, fromReversal: false }
    : null;

  return {
    event: createEvent(attacker, defender, {
      type: resolution.typeOnHit,
      text: withHeat(resolution.hitText, attacker, turn),
      turn,
      bigSpot: resolution.bigSpotOnHit,
      moveName: resolution.moveName,
      moveCategory: resolution.moveCategory,
      damage,
      damageToId: defender.wrestler.id,
      comeback,
    }),
    cover,
  };
}

function playCover(cover: Cover, turn: number, rng: Rng, events: MatchEvent[]): boolean {
  const { coverer, fallen, finisher, fromReversal } = cover;
  if (rng() < kickoutChance(fallen, finisher)) {
    changeMomentum(fallen, MATCH_BALANCE.kickoutMomentumGain + Math.round(fallen.stats.micSkill / 12));
    changeMomentum(coverer, -MATCH_BALANCE.kickoutMomentumLoss);
    pushEvent(
      events,
      createEvent(coverer, fallen, {
        type: 'standard',
        text: kickoutText(coverer, fallen, turn, finisher),
        turn,
        bigSpot: true,
        moveName: null,
        moveCategory: 'kickout',
        damage: 0,
        damageToId: null,
        kickout: true,
      }),
    );
    return false;
  }

  pushEvent(
    events,
    createEvent(coverer, fallen, {
      type: 'pinfall',
      text: pinfallText(coverer, fallen, turn, finisher, fromReversal),
      turn,
      bigSpot: true,
      moveName: finisher ? coverer.wrestler.finisher : null,
      moveCategory: 'pin',
      damage: 0,
      damageToId: null,
    }),
  );
  return true;
}

function wantsCover(health: number, chance: number, rng: Rng): boolean {
  if (health > MATCH_BALANCE.pinHealthThreshold) return false;
  if (health <= MATCH_BALANCE.forcedCoverHealth) return true;
  return rng() < chance;
}

function chooseAttacker(
  red: FighterState,
  blue: FighterState,
  rng: Rng,
): { attacker: FighterState; defender: FighterState } {
  // The random term is wide on purpose: agility and momentum tilt pace,
  // but one wrestler should not take every exchange.
  const score = (fighter: FighterState) =>
    fighter.stats.agility * MATCH_BALANCE.initiativeAgility +
    fighter.momentum * MATCH_BALANCE.initiativeMomentum +
    rng() * MATCH_BALANCE.initiativeRoll;
  const redScore = score(red);
  const blueScore = score(blue);
  if (redScore === blueScore) {
    return rng() < 0.5
      ? { attacker: red, defender: blue }
      : { attacker: blue, defender: red };
  }
  return redScore > blueScore
    ? { attacker: red, defender: blue }
    : { attacker: blue, defender: red };
}

function maybeComeback(attacker: FighterState, rng: Rng): boolean {
  if (attacker.health > MATCH_BALANCE.comebackHealth) return false;
  if (attacker.momentum > MATCH_BALANCE.comebackMomentum) return false;
  const chance =
    MATCH_BALANCE.comebackChanceBase + attacker.stats.micSkill * MATCH_BALANCE.comebackChancePerMic;
  if (rng() >= chance) return false;
  const surged = 48 + Math.round(attacker.stats.micSkill * 0.2);
  attacker.momentum = clamp(Math.max(attacker.momentum, surged), 0, 100);
  return true;
}

function finisherReady(attacker: FighterState, defender: FighterState): boolean {
  return (
    attacker.momentum >= MATCH_BALANCE.finisherMomentum &&
    defender.health <= MATCH_BALANCE.finisherHealthThreshold
  );
}

function signatureReady(attacker: FighterState): boolean {
  return (
    attacker.momentum >= MATCH_BALANCE.signatureMomentum &&
    attacker.signaturesUsed < MATCH_BALANCE.maxSignatures
  );
}

function finisherEscapeChance(attacker: FighterState, defender: FighterState): number {
  const offense = attacker.stats[styleStat(attacker.wrestler.strategy)];
  let chance = 0.14 + (defender.stats.technique - offense) / 280;
  if (strategyBeats(defender.wrestler.strategy, attacker.wrestler.strategy)) {
    chance += defender.wrestler.strategy === 'technical_counter' ? 0.02 : 0.015;
  }
  return clamp(chance, 0.06, 0.5);
}

function missChance(risk: number, agility: number, hasEdge: boolean): number {
  let chance = risk * (1.02 - agility / 260);
  if (hasEdge) chance *= 0.94;
  return clamp(chance, 0.02, 0.45);
}

function reversalChance(move: Move, attacker: FighterState, defender: FighterState): number {
  const offense = attacker.stats[categoryStat(move.category)];
  let chance = 0.05 + (defender.stats.technique - offense) / 420;
  chance += (defender.momentum - attacker.momentum) / 1200;
  if (strategyBeats(attacker.wrestler.strategy, defender.wrestler.strategy)) {
    chance -= MATCH_BALANCE.edgeReversalSuppression;
  }
  const defenderEdge = strategyBeats(defender.wrestler.strategy, attacker.wrestler.strategy);
  if (defenderEdge && defender.wrestler.strategy === 'technical_counter') {
    chance += MATCH_BALANCE.counterEdgeReversalBonus;
  } else if (defenderEdge) {
    chance += MATCH_BALANCE.edgeReversalBonus;
  } else if (defender.wrestler.strategy === 'technical_counter') {
    chance += MATCH_BALANCE.counterFlatReversalBonus;
  }
  return clamp(chance, MATCH_BALANCE.minReversal, MATCH_BALANCE.maxReversal);
}

function reversalDamage(reverser: FighterState, rng: Rng): number {
  const scaled = (4 + rng() * 6) * (0.7 + reverser.stats.technique / 200);
  return Math.max(3, Math.round(scaled * MATCH_BALANCE.standardDamageScale));
}

function rollDamage(
  min: number,
  max: number,
  offense: number,
  defenseTechnique: number,
  multiplier: number,
  rng: Rng,
  pace: number = MATCH_BALANCE.standardDamageScale,
): number {
  const base = min + rng() * Math.max(0, max - min);
  const statFactor = 0.55 + offense * 0.009;
  const mitigation = 1 - defenseTechnique / 450;
  return Math.max(1, Math.round(base * statFactor * mitigation * multiplier * pace));
}

function rolledMomentum(attacker: FighterState, rng: Rng): number {
  const roll = MATCH_BALANCE.momentumGainBase + rng() * MATCH_BALANCE.momentumGainSpread;
  return Math.round(roll * (1 + attacker.stats.micSkill / MATCH_BALANCE.micMomentumDivisor));
}

function kickoutChance(fallen: FighterState, finisher: boolean): number {
  let chance =
    0.22 +
    fallen.health / 55 +
    fallen.stats.technique / 800 +
    fallen.stats.micSkill / 700 +
    fallen.momentum / 800;
  if (finisher) chance -= MATCH_BALANCE.finisherKickoutPenalty;
  return clamp(chance, 0.06, 0.9);
}

function craftMultiplier(attacker: FighterState, category: MoveCategory): number {
  if (attacker.wrestler.strategy === 'high_risk_flyer' && category === 'aerial') {
    return MATCH_BALANCE.flyerCraftMultiplier;
  }
  return 1;
}

function categoryStat(category: MoveCategory): StatKey {
  if (category === 'aerial') return 'agility';
  if (category === 'submission') return 'technique';
  return 'power';
}

function styleStat(strategy: Strategy): StatKey {
  if (strategy === 'high_risk_flyer') return 'agility';
  if (strategy === 'technical_counter') return 'technique';
  return 'power';
}

function signatureTemplate(attacker: FighterState): Move {
  const stat = styleStat(attacker.wrestler.strategy);
  const category: MoveCategory =
    stat === 'agility' ? 'aerial' : stat === 'technique' ? 'submission' : 'grapple';
  return {
    name: attacker.wrestler.signatureMove,
    category,
    min: 11,
    max: 16,
    risk: 0.08,
  };
}

function toFighter(wrestler: Wrestler): FighterState {
  const stats = effectiveStats(wrestler);
  return {
    wrestler,
    stats,
    health: MATCH_BALANCE.startingHealth,
    momentum: clamp(
      Math.round(MATCH_BALANCE.openingMomentumBase + stats.micSkill * MATCH_BALANCE.openingMomentumPerMic),
      0,
      100,
    ),
    signaturesUsed: 0,
  };
}

function effectiveStats(wrestler: Wrestler): WrestlerStats {
  const buffs = wrestler.buffs ?? {};
  return {
    power: clamp(Math.round(wrestler.stats.power + (buffs.power ?? 0)), 0, 100),
    agility: clamp(Math.round(wrestler.stats.agility + (buffs.agility ?? 0)), 0, 100),
    technique: clamp(Math.round(wrestler.stats.technique + (buffs.technique ?? 0)), 0, 100),
    micSkill: clamp(Math.round(wrestler.stats.micSkill + (buffs.micSkill ?? 0)), 0, 100),
  };
}

function changeHealth(fighter: FighterState, delta: number): void {
  fighter.health = clamp(Math.round(fighter.health + delta), 0, 100);
}

function changeMomentum(fighter: FighterState, delta: number): void {
  fighter.momentum = clamp(Math.round(fighter.momentum + delta), 0, 100);
}

function pickWeighted<T extends string>(rng: Rng, weights: Record<T, number>): T {
  const keys = Object.keys(weights) as T[];
  let total = 0;
  for (const key of keys) total += weights[key];
  let roll = rng() * total;
  for (const key of keys) {
    roll -= weights[key];
    if (roll < 0) return key;
  }
  return keys[keys.length - 1];
}

function pickMove(rng: Rng, category: MoveCategory): Move {
  const pool = MOVES.filter((move) => move.category === category);
  const index = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[index];
}

function article(name: string): 'a' | 'an' {
  return /^[aeiou]/i.test(name) ? 'an' : 'a';
}

function narrate(lines: readonly string[], turn: number, _salt: number): string {
  // Cycle on the turn so the next exchange uses a different line.
  return lines[Math.abs(turn) % lines.length];
}

function bellEvent(red: FighterState, blue: FighterState): MatchEvent {
  const a = red.wrestler;
  const b = blue.wrestler;
  return createEvent(red, blue, {
    type: 'standard',
    text: `${a.ringName}, "${a.nickname}", locks eyes with ${b.ringName}, "${b.nickname}". The bell rings.`,
    turn: 0,
    bigSpot: false,
    moveName: null,
    moveCategory: 'bell',
    damage: 0,
    damageToId: null,
  });
}

function drawEvent(red: FighterState, blue: FighterState, turn: number): MatchEvent {
  const text = narrate(
    [
      'The timekeeper rings the bell. No fall. This match is a draw.',
      'Time expires with both wrestlers still in it. The officials call a draw.',
      'The limit hits before a three-count. Draw.',
    ],
    turn,
    red.health + blue.health,
  );
  return createEvent(red, blue, {
    type: 'standard',
    text,
    turn,
    bigSpot: false,
    moveName: null,
    moveCategory: 'draw',
    damage: 0,
    damageToId: null,
  });
}

function comebackPrefix(attacker: FighterState, comeback: boolean, turn: number): string {
  if (!comeback) return '';
  const name = attacker.wrestler.ringName;
  return narrate(
    [
      `The crowd drags ${name} back into this. `,
      `${attacker.wrestler.nickname} finds a second wind and the noise doubles. `,
      `Hope spot. ${name} is not done. `,
    ],
    turn,
    attacker.momentum + 3,
  );
}

function withHeat(text: string, attacker: FighterState, turn: number): string {
  if (attacker.momentum < 82) return text;
  if ((turn * 5 + attacker.momentum) % 4 !== 0) return text;
  if (attacker.wrestler.alignment === 'face') {
    return `${text} ${attacker.wrestler.ringName} has the building in their pocket.`;
  }
  if (attacker.wrestler.alignment === 'heel') {
    return `${text} The heat rolls off ${attacker.wrestler.ringName}.`;
  }
  return text;
}

function hitText(
  attacker: FighterState,
  defender: FighterState,
  move: string,
  turn: number,
  comeback: boolean,
): string {
  const atk = attacker.wrestler.ringName;
  const def = defender.wrestler.ringName;
  const line = narrate(
    [
      `${atk} cracks ${def} with ${article(move)} ${move}. The ringside camera shakes.`,
      `${atk} connects with ${move} and ${def} staggers toward the ropes.`,
      `${def} eats ${article(move)} ${move} from ${atk} and reels into the corner.`,
      `Clean hit. ${attacker.wrestler.nickname} drills ${def} with ${move}.`,
      `${move} lands flush. ${def} drops to a knee and ${atk} keeps coming.`,
      `${atk} finds the opening for ${move}. The crowd feels that one.`,
    ],
    turn,
    hashString(move) + attacker.health + defender.health,
  );
  return `${comebackPrefix(attacker, comeback, turn)}${line}`;
}

function missText(
  attacker: FighterState,
  defender: FighterState,
  move: string,
  turn: number,
  comeback: boolean,
): string {
  const atk = attacker.wrestler.ringName;
  const def = defender.wrestler.ringName;
  const line = narrate(
    [
      `${atk} springs for ${move} and finds nothing but canvas.`,
      `${move} misses. ${def} rolls clear and the moment hangs.`,
      `${atk} overreaches on ${move}. ${def} is still standing.`,
    ],
    turn,
    defender.health + turn,
  );
  return `${comebackPrefix(attacker, comeback, turn)}${line}`;
}

function reversalText(
  attacker: FighterState,
  defender: FighterState,
  move: string,
  turn: number,
  comeback: boolean,
): string {
  const atk = attacker.wrestler.ringName;
  const def = defender.wrestler.ringName;
  const line = narrate(
    [
      `${atk} goes for ${move} and ${def} snatches it. Reversal!`,
      `Counter! ${def} turns ${move} around and ${atk} hits the mat.`,
      `${def} reads ${move} a beat early. ${atk} is the one on the canvas.`,
    ],
    turn,
    defender.stats.technique + attacker.momentum,
  );
  return `${comebackPrefix(attacker, comeback, turn)}${line}`;
}

function signatureText(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  comeback: boolean,
): string {
  const atk = attacker.wrestler.ringName;
  const move = attacker.wrestler.signatureMove;
  const line = narrate(
    [
      `Signature move! ${atk} hits ${move}. ${defender.wrestler.ringName} is in deep water.`,
      `${atk} calls for it and lands ${move}. The match just changed temperature.`,
      `${move}! ${attacker.wrestler.nickname} plants ${defender.wrestler.ringName}.`,
    ],
    turn,
    attacker.signaturesUsed + defender.health,
  );
  return `${comebackPrefix(attacker, comeback, turn)}${line}`;
}

function finisherText(
  attacker: FighterState,
  defender: FighterState,
  turn: number,
  comeback: boolean,
): string {
  const atk = attacker.wrestler.ringName;
  const move = attacker.wrestler.finisher;
  const line = narrate(
    [
      `${atk} hits ${move}! Cover — this could be it.`,
      `Finisher! ${move} from ${atk}. ${defender.wrestler.ringName} is down and the referee slides in.`,
      `${attacker.wrestler.nickname} unloads ${move}. The arena knows that one.`,
    ],
    turn,
    defender.health + attacker.momentum,
  );
  return withHeat(`${comebackPrefix(attacker, comeback, turn)}${line}`, attacker, turn);
}

function escapeText(
  attacker: FighterState,
  defender: FighterState,
  finisher: string,
  turn: number,
  comeback: boolean,
): string {
  const def = defender.wrestler.ringName;
  const line = narrate(
    [
      `${def} slips ${finisher}! ${attacker.wrestler.ringName} crashes and the comeback door swings open.`,
      `Escape! ${finisher} finds empty mat. ${def} scrambles up, eyes wide.`,
      `${def} ducks ${finisher} at the last breath. ${attacker.wrestler.ringName} cannot believe it.`,
    ],
    turn,
    defender.stats.technique + turn,
  );
  return `${comebackPrefix(attacker, comeback, turn)}${line}`;
}

function kickoutText(
  coverer: FighterState,
  fallen: FighterState,
  turn: number,
  finisher: boolean,
): string {
  const name = fallen.wrestler.ringName;
  const lines = finisher
    ? [
        `Kickout! ${name} gets a shoulder up at two and the building erupts.`,
        `${name} refuses ${coverer.wrestler.finisher}. A shoulder up at two!`,
        `Two! ${name} kicks out of the finisher. ${coverer.wrestler.ringName} sits back in disbelief.`,
        `${coverer.wrestler.finisher} was supposed to end it. ${name} says no.`,
        `The referee's hand never hits three. ${name} survives ${coverer.wrestler.finisher}.`,
      ]
    : [
        `Kickout! ${name} gets a shoulder up at two.`,
        `${name} digs a shoulder off the mat. The count stops.`,
        `Two and a half — ${name} kicks out. ${coverer.wrestler.ringName} pounds the canvas.`,
        `Near fall. ${name} gets out and the arena exhales.`,
        `${coverer.wrestler.ringName} thought that was it. ${name} kicks out.`,
      ];
  return narrate(lines, turn, fallen.health * 3 + fallen.momentum + (finisher ? 17 : 3));
}

function pinfallText(
  winner: FighterState,
  loser: FighterState,
  turn: number,
  finisher: boolean,
  fromReversal: boolean,
): string {
  const name = winner.wrestler.ringName;
  if (fromReversal) {
    return narrate(
      [
        `${name} rolls ${loser.wrestler.ringName} up. One. Two. Three.`,
        `Reversal into the cover! Three. ${name} steals it.`,
        `${name} turns the counter into a pin. The referee counts three.`,
      ],
      turn,
      loser.health + 11,
    );
  }
  if (finisher) {
    return narrate(
      [
        `One. Two. Three. ${name} wins it with ${winner.wrestler.finisher}.`,
        `The finisher holds. Three. ${name} takes the fall.`,
        `${winner.wrestler.finisher} ends it. Pinfall, ${name}.`,
      ],
      turn,
      loser.health + 7,
    );
  }
  return narrate(
    [
      `One. Two. Three. ${name} wins it. The referee's hand hits the mat.`,
      `The count is done. Three. ${name} takes the fall.`,
      `Pinfall. ${name} stays on the cover and the bell sounds.`,
    ],
    turn,
    loser.health + winner.momentum,
  );
}

function createEvent(
  attacker: FighterState,
  defender: FighterState,
  fields: {
    type: EventType;
    text: string;
    turn: number;
    bigSpot: boolean;
    moveName: string | null;
    moveCategory: EventMoveKind | null;
    damage: number;
    damageToId: string | null;
    kickout?: boolean;
    escaped?: boolean;
    comeback?: boolean;
  },
): MatchEvent {
  return {
    type: fields.type,
    text: fields.text,
    attackerHealth: attacker.health,
    defenderHealth: defender.health,
    attackerMomentum: attacker.momentum,
    defenderMomentum: defender.momentum,
    turn: fields.turn,
    attackerId: attacker.wrestler.id,
    defenderId: defender.wrestler.id,
    bigSpot: fields.bigSpot,
    index: 0,
    moveName: fields.moveName,
    moveCategory: fields.moveCategory,
    damage: fields.damage,
    damageToId: fields.damageToId,
    kickout: fields.kickout ?? false,
    escaped: fields.escaped ?? false,
    comeback: fields.comeback ?? false,
  };
}

function pushEvent(events: MatchEvent[], event: MatchEvent): void {
  event.index = events.length;
  events.push(event);
}

function assertWrestler(wrestler: Wrestler, label: string): void {
  if (!wrestler || typeof wrestler !== 'object') {
    throw new Error(`${label} is missing`);
  }
  if (!isNonEmpty(wrestler.id)) throw new Error(`${label} is missing an id`);
  if (!isNonEmpty(wrestler.ringName)) throw new Error(`${label} is missing a ring name`);
  if (!isNonEmpty(wrestler.nickname)) throw new Error(`${label} is missing a nickname`);
  if (!ALIGNMENTS.includes(wrestler.alignment)) {
    throw new Error(`${label} has an unknown alignment`);
  }
  if (!STRATEGIES.includes(wrestler.strategy)) {
    throw new Error(`${label} has an unknown strategy`);
  }
  if (!isNonEmpty(wrestler.signatureMove)) throw new Error(`${label} is missing a signature move`);
  if (!isNonEmpty(wrestler.finisher)) throw new Error(`${label} is missing a finisher`);
  for (const key of STAT_KEYS) {
    const value = wrestler.stats?.[key];
    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new Error(`${label} stat ${key} must be a number`);
    }
  }
}

function isNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function resolveSeed(seed: number | undefined, a: Wrestler, b: Wrestler): number {
  if (seed !== undefined) return seed >>> 0;
  return hashString(`${a.id}|${b.id}|${Date.now()}`);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
