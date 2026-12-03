import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { TitleBadge } from '../components/TitleBadge';
import { findRosterWrestler } from '../data/roster';
import { applyStage } from '../game/career';
import { nextElo } from '../game/elo';
import { leagueById } from '../game/leagues';
import { profileFor, rosterIdsInLeague } from '../game/people';
import { keySpotLines } from '../game/rankings';
import { matchPurse } from '../game/rewards';
import { canAfford, DEFAULT_STAKE, MIN_STAKE, stakeSettlement } from '../game/stakes';
import { TITLES } from '../game/titles';
import { simulateMatch, type MatchEvent, type MatchResult, type Strategy, type Wrestler } from '../engine/matchEngine';
import { usePlayer } from '../state/PlayerContext';
import { useUi } from '../state/UiContext';
import { cardBorderWidth, colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'aggressive_brawl', label: 'Aggressive Brawl' },
  { id: 'technical_counter', label: 'Technical Counter' },
  { id: 'high_risk_flyer', label: 'High-Risk Flyer' },
];

type Pace = 'drip' | 'instant';

interface Settlement {
  outcome: 'win' | 'loss' | 'draw';
  cash: number;
  eloBefore: number;
  eloAfter: number;
  spots: string[];
  titleName: string | null;
  recordLabel: string;
}

export function ArenaScreen() {
  const { state, dispatch } = usePlayer();
  const uiActions = useUi();
  const [pace, setPace] = useState<Pace>('drip');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [shown, setShown] = useState(0);
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [stake, setStake] = useState(DEFAULT_STAKE);
  const [stakeNote, setStakeNote] = useState<string | null>(null);
  const lockedStake = useRef(DEFAULT_STAKE);
  const settled = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const challenge = state.challenge;
  const challengeKey = challenge ? `${challenge.titleId}:${challenge.opponentId}` : '';
  const bookedTitle = challenge ? TITLES.find((title) => title.id === challenge.titleId) : undefined;
  const opponent = findRosterWrestler(challenge?.opponentId ?? state.opponentId);

  useEffect(() => {
    if (!challengeKey) return;
    setResult(null);
    setShown(0);
    setSettlement(null);
    settled.current = false;
  }, [challengeKey]);

  function ringBell() {
    if (!opponent || result) return;
    const check = canAfford(state.cash, stake);
    if (!check.ok) {
      setStakeNote(check.message);
      return;
    }
    lockedStake.current = stake;
    setStakeNote(null);
    const fighter: Wrestler = {
      ...state.wrestler,
      stats: applyStage(state.wrestler.stats, state.playerAge),
      buffs: state.promoBuff?.buffs,
    };
    const seat = state.rosterSeats[opponent.id];
    const bookedOpponent: Wrestler = seat ? { ...opponent, stats: applyStage(opponent.stats, seat.age) } : opponent;
    const bout = simulateMatch(fighter, bookedOpponent, { seed: Date.now() % 2147483647 });
    settled.current = false;
    setSettlement(null);
    setShown(1);
    setResult(bout);
  }

  function resetCard() {
    setResult(null);
    setShown(0);
    setSettlement(null);
    settled.current = false;
    dispatch({ type: 'clearChallenge' });
  }

  useEffect(() => {
    if (!result || pace !== 'drip') return;
    if (shown >= result.events.length) return;
    const timer = setTimeout(() => setShown((count) => count + 1), 1500);
    return () => clearTimeout(timer);
  }, [pace, result, shown]);

  useEffect(() => {
    if (!result || !opponent) return;
    const opening = result.events[0];
    const boutIds = new Set(opening ? [opening.attackerId, opening.defenderId] : []);
    if (!boutIds.has(opponent.id)) return;
    const finished = pace === 'instant' || shown >= result.events.length;
    if (!finished || settled.current) return;
    settled.current = true;
    const outcome =
      result.method === 'time_limit_draw' ? 'draw' : result.winnerId === state.wrestler.id ? 'win' : 'loss';
    const playerElo = state.elo[state.wrestler.id] ?? 1000;
    const opponentElo = state.elo[opponent.id] ?? 1000;
    const purse = matchPurse(outcome, playerElo, opponentElo);
    const cash = stakeSettlement(outcome, lockedStake.current, purse);
    const score = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
    const titleId = challenge && challenge.opponentId === opponent.id ? challenge.titleId : null;
    const titleName = titleId ? (TITLES.find((title) => title.id === titleId)?.belt ?? null) : null;
    const nextRecord = {
      wins: state.record.wins + (outcome === 'win' ? 1 : 0),
      losses: state.record.losses + (outcome === 'loss' ? 1 : 0),
      draws: state.record.draws + (outcome === 'draw' ? 1 : 0),
    };
    setSettlement({
      outcome,
      cash,
      eloBefore: playerElo,
      eloAfter: nextElo(playerElo, opponentElo, score),
      spots: keySpotLines(result.events),
      titleName: outcome === 'win' ? titleName : null,
      recordLabel: `${nextRecord.wins}-${nextRecord.losses}-${nextRecord.draws}`,
    });
    const verb = outcome === 'win' ? 'defeats' : outcome === 'loss' ? 'falls to' : 'draws with';
    const summary = `Dirt Sheet: ${state.wrestler.ringName} ${verb} ${opponent.ringName}${
      titleId && outcome === 'win' ? ' and takes the title' : ''
    }.`;
    dispatch({
      type: 'finishMatch',
      payload: {
        opponentId: opponent.id,
        outcome,
        cash,
        titleId,
        seed: result.seed,
        summary,
        finishersLanded: result.events.filter(
          (event) => event.type === 'finisher' && event.attackerId === state.wrestler.id && !event.escaped,
        ).length,
        reversals: result.events.filter(
          (event) => event.type === 'reversal' && event.defenderId === state.wrestler.id && event.damageToId !== state.wrestler.id,
        ).length,
        bigSpots: result.events.filter(
          (event) => event.bigSpot && event.type === 'standard' && event.attackerId === state.wrestler.id,
        ).length,
        stake: lockedStake.current,
      },
    });
  }, [challenge, dispatch, opponent, pace, result, shown, state.elo, state.record.draws, state.record.losses, state.record.wins, state.wrestler.id, state.wrestler.ringName]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [shown, pace, result]);

  if (!opponent) {
    return (
      <View style={[ui.screen, styles.pad]}>
        <Text style={ui.header}>The Arena</Text>
        <Text style={styles.missing}>No opponent is booked.</Text>
      </View>
    );
  }

  if (!result) {
    return (
      <ScrollView style={ui.screen} contentContainerStyle={styles.pad}>
        <Text style={ui.header}>The Arena</Text>
        <View style={[ui.card, styles.faceoff]}>
          <Text style={ui.label}>
            {state.tournamentEntry ? 'Tournament defence' : bookedTitle ? bookedTitle.belt : 'Singles'}
          </Text>
          <Text style={styles.versus}>
            <Text style={{ color: alignmentColor(state.wrestler.alignment) }}>{state.wrestler.ringName}</Text>
            <Text style={styles.vs}>  vs  </Text>
            <Text style={{ color: alignmentColor(opponent.alignment) }}>{opponent.ringName}</Text>
          </Text>
          <Text style={styles.nick}>{opponent.nickname}</Text>
          <Text style={styles.detail}>
            {opponent.alignment === 'face' ? 'Face' : 'Heel'} · Age {state.rosterSeats[opponent.id]?.age ?? 18} · Elo {state.elo[opponent.id] ?? 0}
          </Text>
          <Text style={styles.detail}>
            Record {state.rosterRecords[opponent.id]?.wins ?? 0}-{state.rosterRecords[opponent.id]?.losses ?? 0}-{state.rosterRecords[opponent.id]?.draws ?? 0}
            {'  '}· {opponent.stats.power}/{opponent.stats.agility}/{opponent.stats.technique}/{opponent.stats.micSkill}
          </Text>
          {state.promoBuff ? <Text style={styles.buff}>Promo buff live: {state.promoBuff.label}</Text> : null}
        </View>
        {challenge ? null : (
          <>
            <Text style={[ui.label, styles.section]}>{leagueById(state.playerLeague).name}</Text>
            {rosterIdsInLeague(state, state.playerLeague).map((id) => {
              const card = findRosterWrestler(id);
              if (!card) return null;
              const selected = id === opponent.id;
              return (
                <Pressable key={id} onPress={() => dispatch({ type: 'setOpponent', opponentId: id })} style={[styles.opp, selected && styles.oppOn]}>
                  <View style={styles.nameRow}>
                    <Text style={styles.oppName}>{card.ringName}</Text>
                    {profileFor(state, id)?.champion ? <TitleBadge size={14} /> : null}
                  </View>
                  <Text style={styles.oppMeta}>
                    Elo {state.elo[id] ?? 0} · {(state.rosterFans[id] ?? 0).toLocaleString('en-US')} fans
                  </Text>
                </Pressable>
              );
            })}
          </>
        )}
        <Text style={[ui.label, styles.section]}>Stake</Text>
        <View style={styles.stakeRow}>
          <Pressable style={styles.strategy} onPress={() => setStake((value) => Math.max(MIN_STAKE, value - MIN_STAKE))}>
            <Text style={styles.strategyText}>−{MIN_STAKE}</Text>
          </Pressable>
          <Text style={styles.stakeValue}>{stake} cash</Text>
          <Pressable style={styles.strategy} onPress={() => setStake((value) => value + MIN_STAKE)}>
            <Text style={styles.strategyText}>+{MIN_STAKE}</Text>
          </Pressable>
        </View>
        <Text style={styles.detail}>Both sides put this down. The winner takes the other stake.</Text>
        {stakeNote ? <Text style={styles.stakeNote}>{stakeNote}</Text> : null}
        <Text style={[ui.label, styles.section]}>Strategy</Text>
        <View style={styles.strategies}>
          {STRATEGIES.map((option) => {
            const selected = state.wrestler.strategy === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => dispatch({ type: 'setStrategy', strategy: option.id })}
                style={[styles.strategy, selected && styles.strategyOn]}
              >
                <Text style={[styles.strategyText, selected && styles.strategyTextOn]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable style={styles.bell} onPress={ringBell}>
          <Text style={styles.bellText}>Ring the Bell</Text>
        </Pressable>
        {challenge ? (
          <Pressable onPress={() => dispatch({ type: 'clearChallenge' })} style={styles.linkHit}>
            <Text style={styles.link}>Cancel title match</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    );
  }

  if (settlement) {
    const eloDelta = settlement.eloAfter - settlement.eloBefore;
    return (
      <ScrollView style={ui.screen} contentContainerStyle={styles.pad}>
        <Text style={ui.header}>{settlement.outcome === 'win' ? 'Winner' : settlement.outcome === 'loss' ? 'Defeat' : 'Draw'}</Text>
        <View style={[ui.card, styles.faceoff]}>
          <Pressable onPress={() => uiActions.openProfile(state.wrestler.id)} style={styles.nameRow}>
            <Text style={[styles.versus, { color: alignmentColor(state.wrestler.alignment) }]}>{state.wrestler.ringName}</Text>
            {profileFor(state, state.wrestler.id)?.champion ? <TitleBadge /> : null}
          </Pressable>
          <Text style={styles.vs}>vs</Text>
          <Pressable onPress={() => uiActions.openProfile(opponent.id)} style={styles.nameRow}>
            <Text style={[styles.versus, { color: alignmentColor(opponent.alignment) }]}>{opponent.ringName}</Text>
            {profileFor(state, opponent.id)?.champion ? <TitleBadge /> : null}
          </Pressable>
          <Text style={styles.booked}>
            {settlement.outcome === 'draw'
              ? 'Time-limit draw.'
              : settlement.outcome === 'win'
                ? `${state.wrestler.ringName} wins.`
                : `${opponent.ringName} wins.`}
          </Text>
          {settlement.titleName ? <Text style={styles.buff}>New champion: {settlement.titleName}</Text> : null}
          <Text style={styles.detail}>
            Cash {settlement.cash >= 0 ? '+' : ''}{settlement.cash} · Elo {eloDelta >= 0 ? '+' : ''}{eloDelta}
          </Text>
          <Text style={styles.detail}>Record {settlement.recordLabel}</Text>
        </View>
        <Text style={[ui.label, styles.section]}>Key spots</Text>
        {settlement.spots.map((spot, index) => (
          <Text key={`${index}-${spot.slice(0, 24)}`} style={styles.spot}>{spot}</Text>
        ))}
        <Pressable onPress={resetCard} style={styles.bell}>
          <Text style={styles.bellText}>Back to the card</Text>
        </Pressable>
      </ScrollView>
    );
  }

  const visible = pace === 'instant' ? result.events : result.events.slice(0, shown);
  const latest = visible[visible.length - 1];
  const meters = latest ? metersFrom(latest, state.wrestler.id, opponent.id) : null;

  return (
    <View style={ui.screen}>
      <View style={styles.matchHud}>
        <Meter name={state.wrestler.ringName} health={meters?.playerHealth ?? 100} momentum={meters?.playerMomentum ?? 0} align="left" />
        <Meter name={opponent.ringName} health={meters?.opponentHealth ?? 100} momentum={meters?.opponentMomentum ?? 0} align="right" />
      </View>
      <View style={styles.paceRow}>
        <PaceButton label="Live Drip" active={pace === 'drip'} onPress={() => setPace('drip')} />
        <PaceButton label="Instant Read" active={pace === 'instant'} onPress={() => setPace('instant')} />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.feed}>
        {visible.map((event) => (
          <BroadcastLine key={event.index} event={event} />
        ))}
      </ScrollView>
    </View>
  );
}

function metersFrom(event: MatchEvent, playerId: string, opponentId: string) {
  const playerIsAttacker = event.attackerId === playerId;
  return {
    playerHealth: playerIsAttacker ? event.attackerHealth : event.defenderHealth,
    playerMomentum: playerIsAttacker ? event.attackerMomentum : event.defenderMomentum,
    opponentHealth: event.attackerId === opponentId ? event.attackerHealth : event.defenderHealth,
    opponentMomentum: event.attackerId === opponentId ? event.attackerMomentum : event.defenderMomentum,
  };
}

function alignmentColor(alignment: Wrestler['alignment']): string {
  return alignment === 'face' ? colors.face : colors.heel;
}

function Meter({
  name,
  health,
  momentum,
  align,
}: {
  name: string;
  health: number;
  momentum: number;
  align: 'left' | 'right';
}) {
  return (
    <View style={styles.meter}>
      <Text style={[styles.meterName, align === 'right' && styles.alignRight]} numberOfLines={1}>
        {name}
      </Text>
      <View style={styles.track}>
        <View style={[styles.health, { width: `${health}%` }]} />
      </View>
      <View style={styles.trackThin}>
        <View style={[styles.momentum, { width: `${momentum}%` }]} />
      </View>
    </View>
  );
}

function PaceButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.pace, active && styles.paceOn]}>
      <Text style={[styles.paceText, active && styles.paceTextOn]}>{label}</Text>
    </Pressable>
  );
}

function BroadcastLine({ event }: { event: MatchEvent }) {
  const banner = event.type === 'finisher' || event.type === 'pinfall';
  const gold = event.type === 'reversal' || event.bigSpot;
  return (
    <View style={[styles.line, banner && styles.banner, !banner && gold && styles.goldLine]}>
      <Text style={[styles.lineText, banner && styles.bannerText, !banner && gold && styles.goldText, !banner && !gold && styles.standardText]}>
        {event.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: {
    padding: 16,
    paddingBottom: 28,
  },
  missing: {
    color: colors.secondary,
    marginTop: 12,
  },
  faceoff: {
    marginTop: 14,
  },
  versus: {
    marginTop: 8,
    fontSize: 22,
    fontWeight: '800',
  },
  vs: {
    color: colors.gold,
    fontSize: 14,
  },
  nick: {
    color: colors.secondary,
    marginTop: 4,
  },
  detail: {
    color: colors.secondary,
    marginTop: 6,
  },
  opp: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  oppOn: {
    borderBottomColor: colors.gold,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  oppName: { color: colors.text, fontWeight: '700' },
  oppMeta: { color: colors.secondary },
  spot: { color: colors.text, marginBottom: 8, lineHeight: 20 },
  stakeRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 12 },
  stakeValue: { color: colors.gold, fontWeight: '800', fontSize: 18 },
  stakeNote: { color: colors.heel, marginTop: 8, fontWeight: '700' },
  buff: {
    color: colors.gold,
    marginTop: 8,
    fontWeight: '700',
  },
  section: {
    marginTop: 16,
    marginBottom: 8,
  },
  strategies: {
    gap: 8,
  },
  strategy: {
    borderRadius: 12,
    borderWidth: cardBorderWidth,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  strategyOn: {
    borderColor: colors.gold,
  },
  strategyText: {
    color: colors.secondary,
    fontWeight: '700',
  },
  strategyTextOn: {
    color: colors.gold,
  },
  bell: {
    marginTop: 16,
    backgroundColor: colors.gold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  bellText: {
    color: colors.background,
    fontWeight: '800',
    fontSize: 16,
  },
  linkHit: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  link: {
    color: colors.secondary,
    fontWeight: '700',
  },
  matchHud: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  meter: {
    flex: 1,
  },
  meterName: {
    color: colors.text,
    fontWeight: '800',
    marginBottom: 4,
  },
  alignRight: {
    textAlign: 'right',
  },
  track: {
    height: 10,
    borderRadius: 99,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  trackThin: {
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.card,
    overflow: 'hidden',
    marginTop: 4,
  },
  health: {
    height: 10,
    backgroundColor: colors.heel,
  },
  momentum: {
    height: 4,
    backgroundColor: colors.gold,
  },
  paceRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  pace: {
    flex: 1,
    borderRadius: 10,
    borderWidth: cardBorderWidth,
    borderColor: colors.cardBorder,
    paddingVertical: 8,
    alignItems: 'center',
    backgroundColor: colors.card,
  },
  paceOn: {
    borderColor: colors.gold,
  },
  paceText: {
    color: colors.secondary,
    fontWeight: '700',
    fontSize: 12,
  },
  paceTextOn: {
    color: colors.gold,
  },
  feed: {
    paddingHorizontal: 12,
    paddingBottom: 24,
    gap: 8,
  },
  line: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: cardBorderWidth,
    borderColor: colors.cardBorder,
    padding: 12,
  },
  goldLine: {
    borderColor: colors.gold,
  },
  banner: {
    backgroundColor: colors.heel,
    borderColor: colors.heel,
  },
  lineText: {
    fontSize: 15,
    lineHeight: 21,
  },
  standardText: {
    color: '#8A8A94',
  },
  goldText: {
    color: colors.gold,
  },
  bannerText: {
    color: colors.text,
    fontWeight: '800',
  },
  booked: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
  },
});
