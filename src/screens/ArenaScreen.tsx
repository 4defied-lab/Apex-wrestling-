import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AlignmentBadge } from '../components/AlignmentBadge';
import { TitleBadge } from '../components/TitleBadge';
import { MIN_STAKE } from '../../shared/protocol';
import type { Strategy } from '../engine/matchEngine';
import { useSession } from '../session/SessionContext';
import { useUi } from '../state/UiContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'aggressive_brawl', label: 'Aggressive Brawl' },
  { id: 'technical_counter', label: 'Technical Counter' },
  { id: 'high_risk_flyer', label: 'High-Risk Flyer' },
];

export function ArenaScreen() {
  const { world, findMatch, cancelFind, pick, dismiss, respond, error } = useSession();
  const uiActions = useUi();
  const me = world?.me;
  const match = world?.match ?? null;
  const [stake, setStake] = useState(MIN_STAKE);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!me) return null;
  if (match) {
    const left = Math.max(0, Math.ceil((match.deadline - now) / 1000));
    return (
      <View style={ui.screen}>
        <View style={styles.pad}>
          <Text style={ui.label}>{match.titleName ? `${match.titleName}` : 'Singles'} · {match.stake} cash</Text>
          <View style={styles.row}>
            <Text style={styles.name}>{me.ringName}</Text>
            <AlignmentBadge alignment={me.alignment} />
            <Text style={styles.vs}>vs</Text>
            <Text style={styles.name}>{match.opponentName}</Text>
            <AlignmentBadge alignment={match.opponentAlignment} />
            {match.opponentChampion ? <TitleBadge size={14} /> : null}
          </View>
          <Text style={styles.meta}>You {match.yourHealth} · Them {match.theirHealth}</Text>
          {match.result ? <Text style={styles.gold}>{match.result.summary} Cash {match.result.cash >= 0 ? '+' : ''}{match.result.cash}</Text> : null}
        </View>
        <ScrollView contentContainerStyle={styles.feed}>
          {match.events.map((event) => {
            const banner = event.type === 'finisher' || event.type === 'pinfall';
            const gold = !banner && (event.type === 'reversal' || event.bigSpot);
            return (
              <Text key={event.index} style={[styles.line, banner && styles.banner, gold && styles.gold]}>
                {event.text}
              </Text>
            );
          })}
        </ScrollView>
        {match.phase === 'picking' ? (
          <View style={styles.pad}>
            <Text style={styles.meta}>Lock a strategy · {left}s · a miss is called as brawl</Text>
            {STRATEGIES.map((option) => (
              <Pressable key={option.id} style={[styles.choice, match.yourPick === option.id && styles.choiceOn]} onPress={() => void pick(option.id)}>
                <Text style={styles.choiceText}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable style={styles.bell} onPress={() => void dismiss()}>
            <Text style={styles.bellText}>Back to the card</Text>
          </Pressable>
        )}
      </View>
    );
  }
  const online = (world?.players ?? []).filter((player) => player.id !== me.id && player.online);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.pad}>
      <Text style={ui.header}>The Arena</Text>
      <Text style={styles.meta}>Nobody wrestles without cash down. Minimum {MIN_STAKE}.</Text>
      {world?.notice ? <Text style={styles.gold}>{world.notice}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={[ui.label, styles.section]}>Stake</Text>
      <View style={styles.stakeRow}>
        <Pressable style={styles.step} onPress={() => setStake((value) => Math.max(MIN_STAKE, value - MIN_STAKE))}>
          <Text style={styles.choiceText}>−{MIN_STAKE}</Text>
        </Pressable>
        <Text style={styles.stake}>{stake} cash</Text>
        <Pressable style={styles.step} onPress={() => setStake((value) => value + MIN_STAKE)}>
          <Text style={styles.choiceText}>+{MIN_STAKE}</Text>
        </Pressable>
      </View>
      <Pressable style={styles.bell} onPress={() => void (world?.queued ? cancelFind() : findMatch(stake))}>
        <Text style={styles.bellText}>{world?.queued ? 'Leave the queue' : 'Find a match'}</Text>
      </Pressable>
      {(world?.challenges ?? []).map((challenge) => (
        <View key={challenge.id} style={[ui.card, styles.card]}>
          <Text style={styles.name}>{challenge.incoming ? challenge.fromName : challenge.toName}</Text>
          <Text style={styles.meta}>{challenge.titleName ?? 'Open challenge'} · {challenge.stake} cash</Text>
          {challenge.incoming ? (
            <View style={styles.row}>
              <Pressable onPress={() => void respond(challenge.id, true)}><Text style={styles.link}>Accept</Text></Pressable>
              <Pressable onPress={() => void respond(challenge.id, false)}><Text style={styles.link}>Decline</Text></Pressable>
            </View>
          ) : (
            <Text style={styles.meta}>Waiting on them.</Text>
          )}
        </View>
      ))}
      <Text style={[ui.label, styles.section]}>Online</Text>
      {online.length === 0 ? <Text style={styles.meta}>Waiting for players.</Text> : null}
      {online.map((player) => (
        <Pressable key={player.id} style={[ui.card, styles.card]} onPress={() => uiActions.openProfile(player.id)}>
          <View style={styles.row}>
            <Text style={styles.name}>{player.ringName}</Text>
            <AlignmentBadge alignment={player.alignment} />
            {player.champion ? <TitleBadge size={14} /> : null}
          </View>
          <Text style={styles.meta}>Elo {player.elo} · {player.fans.toLocaleString('en-US')} fans</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { color: colors.text, fontWeight: '800', fontSize: 16 },
  vs: { color: colors.secondary },
  meta: { color: colors.secondary },
  gold: { color: colors.gold, fontWeight: '700' },
  error: { color: colors.heel, fontWeight: '700' },
  section: { marginTop: 12 },
  stakeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'flex-start' },
  stake: { color: colors.gold, fontWeight: '800', fontSize: 18 },
  step: { backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.cardBorder, paddingHorizontal: 12, paddingVertical: 8 },
  bell: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 14, alignItems: 'center', margin: 16 },
  bellText: { color: colors.background, fontWeight: '800' },
  choice: { borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, borderRadius: 10, padding: 12, marginTop: 6 },
  choiceOn: { borderColor: colors.gold },
  choiceText: { color: colors.text, fontWeight: '700' },
  card: { marginTop: 8, gap: 4 },
  link: { color: colors.gold, fontWeight: '800', marginRight: 16 },
  feed: { paddingHorizontal: 16, paddingBottom: 12 },
  line: { color: colors.secondary, marginBottom: 8, lineHeight: 20 },
  banner: { color: colors.text, backgroundColor: colors.heel, padding: 8, fontWeight: '800' },
});
