import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AlignmentBadge } from '../components/AlignmentBadge';
import { TitleBadge } from '../components/TitleBadge';
import { formatCountdown } from '../game/time';
import { LEAGUES, leagueById, type LeagueId } from '../game/leagues';
import { MIN_STAKE } from '../../shared/protocol';
import { useSession } from '../session/SessionContext';
import { useUi } from '../state/UiContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

export function RankingsScreen() {
  const { world, enterBell, challenge, error } = useSession();
  const uiActions = useUi();
  const me = world?.me;
  const [leagueId, setLeagueId] = useState<LeagueId>(me?.leagueId ?? 'yard');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  if (!me || !world) return null;
  const bells = world.bells.filter((bell) => bell.leagueId === me.leagueId);
  const rows = [...world.players].filter((player) => player.leagueId === leagueId).sort((a, b) => b.elo - a.elo || a.ringName.localeCompare(b.ringName));
  const titles = world.titles.filter((title) => title.leagueId === leagueId);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <View style={[ui.card, styles.banner]}>
        <Text style={ui.label}>{leagueById(me.leagueId).show}</Text>
        <Text style={styles.count}>{formatCountdown(new Date(world.nextBellAt), new Date(now))}</Text>
        <Text style={styles.sub}>Next tournament {world.nextBellLabel}</Text>
        <Text style={styles.sub}>In-game date {world.gameDate}</Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={[ui.label, styles.section]}>Today's bells</Text>
      {bells.map((bell) => (
        <View key={bell.slot} style={[ui.card, styles.card]}>
          <Text style={styles.belt}>{bell.label}</Text>
          <Text style={styles.sub}>{bell.hour}:00 SAST · champion defence</Text>
          {bell.note ? <Text style={styles.sub}>{bell.note}</Text> : null}
          {bell.status === 'resolved' ? (
            <Text style={styles.sub}>Called</Text>
          ) : bell.entered ? (
            <Text style={styles.sub}>You are entered</Text>
          ) : (
            <Pressable style={styles.button} onPress={() => void enterBell(bell.slot)}>
              <Text style={styles.buttonText}>Enter · {MIN_STAKE} cash</Text>
            </Pressable>
          )}
        </View>
      ))}
      <Text style={ui.header}>Rankings & PPVs</Text>
      <View style={styles.filters}>
        {LEAGUES.map((league) => (
          <Pressable key={league.id} onPress={() => setLeagueId(league.id)} style={[styles.filter, leagueId === league.id && styles.filterOn]}>
            <Text style={[styles.filterText, leagueId === league.id && styles.filterTextOn]}>{league.name}</Text>
          </Pressable>
        ))}
      </View>
      {titles.map((title) => (
        <View key={title.id} style={[ui.card, styles.card]}>
          <Text style={ui.label}>{title.division}</Text>
          <Text style={styles.belt}>{title.belt}</Text>
          <Text style={styles.sub}>{title.holderName ?? 'Vacant'}</Text>
          {me.leagueId === title.leagueId && title.holderId && title.holderId !== me.id ? (
            <Pressable style={styles.button} onPress={() => void challenge(title.holderId!, title.id, MIN_STAKE)}>
              <Text style={styles.buttonText}>Challenge · {MIN_STAKE}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <Text style={[ui.label, styles.section]}>{leagueById(leagueId).name} standings</Text>
      {rows.length === 0 ? <Text style={styles.sub}>Waiting for players.</Text> : null}
      {rows.map((row, index) => (
        <Pressable key={row.id} style={styles.line} onPress={() => uiActions.openProfile(row.id)}>
          <Text style={styles.rank}>{index + 1}</Text>
          <View style={styles.flex}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{row.ringName}</Text>
              {row.champion ? <TitleBadge size={14} /> : null}
              <AlignmentBadge alignment={row.alignment} />
            </View>
            <Text style={styles.sub}>{row.fans.toLocaleString('en-US')} fans</Text>
          </View>
          <Text style={styles.elo}>{row.elo}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 28, gap: 8 },
  banner: { gap: 4 },
  count: { color: colors.gold, fontSize: 28, fontWeight: '800' },
  sub: { color: colors.secondary },
  error: { color: colors.heel, fontWeight: '700' },
  section: { marginTop: 8 },
  card: { gap: 4 },
  belt: { color: colors.text, fontSize: 18, fontWeight: '800' },
  button: { alignSelf: 'flex-start', backgroundColor: colors.gold, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 6 },
  buttonText: { color: colors.background, fontWeight: '800' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 },
  filterOn: { borderColor: colors.gold },
  filterText: { color: colors.secondary, fontWeight: '700' },
  filterTextOn: { color: colors.gold },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.cardBorder },
  rank: { color: colors.gold, width: 22, fontWeight: '800' },
  flex: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { color: colors.text, fontWeight: '800' },
  elo: { color: colors.text, fontWeight: '700' },
});
