import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { findRosterWrestler } from '../data/roster';
import { formatCountdown, nextSundayShow } from '../game/time';
import { TITLES, type TitleId } from '../game/titles';
import type { RootTabParamList } from '../navigation/RootTabs';
import { usePlayer } from '../state/PlayerContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

export function RankingsScreen() {
  const { state, dispatch } = usePlayer();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const show = nextSundayShow(now);
  const rows = leaderboard(state.elo, state.wrestler.ringName, state.wrestler.id);

  function challenge(titleId: TitleId) {
    const holder = state.titleHolders[titleId];
    const opponentId =
      holder === state.wrestler.id
        ? rows.find((row) => row.id !== state.wrestler.id)?.id ?? state.opponentId
        : holder;
    dispatch({ type: 'queueChallenge', opponentId, titleId });
    navigation.navigate('Arena');
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <View style={styles.banner}>
        <Text style={ui.label}>Next Sunday show</Text>
        <Text style={styles.countdown}>{formatCountdown(show, now)}</Text>
        <Text style={styles.bannerSub}>Local bell, 7:00pm</Text>
      </View>
      <Text style={[ui.header, styles.heading]}>Rankings & PPVs</Text>
      {TITLES.map((title) => {
        const holderId = state.titleHolders[title.id];
        const holder =
          holderId === state.wrestler.id
            ? state.wrestler.ringName
            : (findRosterWrestler(holderId)?.ringName ?? 'Vacant');
        const yours = holderId === state.wrestler.id;
        return (
          <View key={title.id} style={[ui.card, styles.titleCard]}>
            <Text style={ui.label}>{title.division}</Text>
            <Text style={styles.belt}>{title.belt}</Text>
            <Text style={styles.holder}>{yours ? `${holder} — you` : holder}</Text>
            <Pressable style={styles.challenge} onPress={() => challenge(title.id)}>
              <Text style={styles.challengeText}>{yours ? 'Defend' : 'Challenge'}</Text>
            </Pressable>
          </View>
        );
      })}
      <Text style={[ui.label, styles.section]}>Division board</Text>
      {rows.map((row, index) => {
        const yours = row.id === state.wrestler.id;
        return (
          <View key={row.id} style={[styles.row, yours && styles.rowYours]}>
            <Text style={styles.rank}>{index + 1}</Text>
            <Text style={[styles.name, yours && styles.nameYours]}>{row.name}</Text>
            <Text style={styles.elo}>{row.elo}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

function leaderboard(elo: Record<string, number>, playerName: string, playerId: string) {
  return Object.entries(elo)
    .map(([id, rating]) => ({
      id,
      elo: rating,
      name: id === playerId ? playerName : (findRosterWrestler(id)?.ringName ?? id),
    }))
    .sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name));
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 28,
  },
  banner: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.gold,
    padding: 14,
  },
  countdown: {
    color: colors.gold,
    fontSize: 28,
    fontWeight: '800',
    marginTop: 4,
  },
  bannerSub: {
    color: colors.secondary,
    marginTop: 2,
  },
  heading: {
    marginTop: 16,
    marginBottom: 10,
  },
  titleCard: {
    marginBottom: 10,
  },
  belt: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 4,
  },
  holder: {
    color: colors.secondary,
    marginTop: 2,
  },
  challenge: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: colors.gold,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  challengeText: {
    color: colors.background,
    fontWeight: '800',
  },
  section: {
    marginTop: 8,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
    gap: 10,
  },
  rowYours: {
    backgroundColor: colors.card,
    borderRadius: 10,
    paddingHorizontal: 8,
    borderBottomWidth: 0,
    borderWidth: 1,
    borderColor: colors.gold,
    marginVertical: 4,
  },
  rank: {
    width: 24,
    color: colors.secondary,
    fontWeight: '800',
  },
  name: {
    flex: 1,
    color: colors.text,
    fontWeight: '700',
  },
  nameYours: {
    color: colors.gold,
  },
  elo: {
    color: colors.secondary,
    fontWeight: '800',
  },
});
