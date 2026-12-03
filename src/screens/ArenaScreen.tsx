import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { findRosterWrestler } from '../data/roster';
import { matchPurse } from '../game/rewards';
import { TITLES } from '../game/titles';
import { simulateMatch, type MatchEvent, type MatchResult, type Strategy, type Wrestler } from '../engine/matchEngine';
import { usePlayer } from '../state/PlayerContext';
import { cardBorderWidth, colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'aggressive_brawl', label: 'Aggressive Brawl' },
  { id: 'technical_counter', label: 'Technical Counter' },
  { id: 'high_risk_flyer', label: 'High-Risk Flyer' },
];

type Pace = 'drip' | 'instant';

export function ArenaScreen() {
  const { state, dispatch } = usePlayer();
  const [pace, setPace] = useState<Pace>('drip');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [shown, setShown] = useState(0);
  const [booked, setBooked] = useState<string | null>(null);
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
    setBooked(null);
    settled.current = false;
  }, [challengeKey]);

  function ringBell() {
    if (!opponent || result) return;
    const fighter: Wrestler = {
      ...state.wrestler,
      buffs: state.promoBuff?.buffs,
    };
    const bout = simulateMatch(fighter, opponent, { seed: Date.now() % 2147483647 });
    settled.current = false;
    setBooked(null);
    setShown(1);
    setResult(bout);
  }

  function resetCard() {
    setResult(null);
    setShown(0);
    setBooked(null);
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
    const cash = matchPurse(outcome, playerElo, opponentElo);
    const titleId = challenge && challenge.opponentId === opponent.id ? challenge.titleId : null;
    const verb = outcome === 'win' ? 'defeats' : outcome === 'loss' ? 'falls to' : 'draws with';
    const summary = `Dirt Sheet: ${state.wrestler.ringName} ${verb} ${opponent.ringName}${
      titleId && outcome === 'win' ? ' and takes the title' : ''
    }.`;
    dispatch({
      type: 'finishMatch',
      payload: { opponentId: opponent.id, outcome, cash, titleId, seed: result.seed, summary },
    });
    setBooked(
      outcome === 'draw'
        ? `Time-limit draw. Purse +${cash}.`
        : outcome === 'win'
          ? `You win. Purse +${cash}.`
          : `You lose. Purse +${cash}.`,
    );
  }, [challenge, dispatch, opponent, pace, result, shown, state.elo, state.wrestler.id, state.wrestler.ringName]);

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
          <Text style={ui.label}>{bookedTitle ? bookedTitle.belt : 'Singles'}</Text>
          <Text style={styles.versus}>
            <Text style={{ color: alignmentColor(state.wrestler.alignment) }}>{state.wrestler.ringName}</Text>
            <Text style={styles.vs}>  vs  </Text>
            <Text style={{ color: alignmentColor(opponent.alignment) }}>{opponent.ringName}</Text>
          </Text>
          <Text style={styles.nick}>{opponent.nickname}</Text>
          {state.promoBuff ? <Text style={styles.buff}>Promo buff live: {state.promoBuff.label}</Text> : null}
        </View>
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
        <Pressable onPress={() => dispatch({ type: 'cycleOpponent' })} style={styles.linkHit}>
          <Text style={styles.link}>Different opponent</Text>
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
        {booked ? (
          <View style={ui.card}>
            <Text style={styles.booked}>{booked}</Text>
            <Pressable onPress={resetCard} style={styles.linkHit}>
              <Text style={styles.link}>Back to the card</Text>
            </Pressable>
          </View>
        ) : null}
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
