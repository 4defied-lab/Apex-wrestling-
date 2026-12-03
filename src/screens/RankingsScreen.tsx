import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { TitleBadge } from '../components/TitleBadge';
import { findRosterWrestler } from '../data/roster';
import { formatGameDate } from '../game/calendar';
import { LEAGUES, leagueById, membersOf, type LeagueId } from '../game/leagues';
import { profileFor } from '../game/people';
import { buildLeaderboard } from '../game/rankings';
import { TITLES, type TitleId } from '../game/titles';
import { formatCountdown, localDay, nextSundayShow } from '../game/time';
import { DEFAULT_STAKE } from '../game/stakes';
import { defenceCount, nextTournament, primaryTitleId, slotsForDay } from '../game/tournaments';
import type { RootTabParamList } from '../navigation/RootTabs';
import { usePlayer } from '../state/PlayerContext';
import { useUi } from '../state/UiContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

export function RankingsScreen() {
  const { state, dispatch } = usePlayer();
  const uiActions = useUi();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const [now, setNow] = useState(() => new Date());
  const [leagueId, setLeagueId] = useState<LeagueId>(state.playerLeague);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const show = nextSundayShow(now);
  const league = leagueById(leagueId);
  const today = localDay(now);
  const schedule = slotsForDay(today, leagueId);
  const upcoming = nextTournament(now);
  const titleForDay = primaryTitleId(leagueId);
  const names: Record<string, string> = { [state.wrestler.id]: state.wrestler.ringName };
  for (const id of Object.keys(state.elo)) {
    if (!names[id]) names[id] = findRosterWrestler(id)?.ringName ?? id;
  }
  const memberIds = new Set(membersOf(leagueId, state.rosterSeats, state.wrestler.id, state.playerLeague));
  const leagueElo = Object.fromEntries(Object.entries(state.elo).filter(([id]) => memberIds.has(id)));
  const rows = buildLeaderboard(leagueElo, names);
  const titles = TITLES.filter((title) => title.leagueId === leagueId);

  function challenge(titleId: TitleId) {
    const holder = state.titleHolders[titleId];
    const opponentId =
      holder === state.wrestler.id ? rows.find((row) => row.id !== state.wrestler.id)?.id ?? holder : holder;
    if (opponentId === state.wrestler.id) return;
    dispatch({ type: 'queueChallenge', opponentId, titleId });
    navigation.navigate('Arena');
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={styles.content}>
      <View style={styles.banner}>
        <Text style={ui.label}>{league.show}</Text>
        <Text style={styles.countdown}>{formatCountdown(show, now)}</Text>
        <Text style={styles.bannerSub}>In-game date {formatGameDate(state.gameDate)} · Sundays age the card</Text>
        <Text style={styles.bannerSub}>
          Next tournament {upcoming.label} · {formatCountdown(upcoming.starts, now)} · {defenceCount(state.tournamentResults, titleForDay, today)}/3 defences today
        </Text>
      </View>
      <Text style={[ui.label, styles.section]}>Today's bells</Text>
      {schedule.map((slot) => {
        const played = state.tournamentResults.find((result) => result.id === slot.id);
        const yours = state.playerLeague === leagueId;
        return (
          <View key={slot.id} style={[ui.card, styles.titleCard]}>
            <Text style={styles.belt}>{slot.label}</Text>
            <Text style={styles.holder}>{slot.hour}:00 · champion defence</Text>
            {played ? (
              <Text style={styles.locked}>Defended</Text>
            ) : yours ? (
              <Pressable
                style={styles.challenge}
                onPress={() => {
                  dispatch({ type: 'enterTournament', date: today, slot: slot.slot });
                  navigation.navigate('Arena');
                }}
              >
                <Text style={styles.challengeText}>Enter · {DEFAULT_STAKE} cash minimum</Text>
              </Pressable>
            ) : (
              <Text style={styles.locked}>Another league's card</Text>
            )}
          </View>
        );
      })}
      <Text style={[ui.header, styles.heading]}>Rankings & PPVs</Text>
      <View style={styles.filters}>
        {LEAGUES.map((entry) => (
          <Pressable key={entry.id} onPress={() => setLeagueId(entry.id)} style={[styles.filter, leagueId === entry.id && styles.filterOn]}>
            <Text style={[styles.filterText, leagueId === entry.id && styles.filterTextOn]}>{entry.name}</Text>
          </Pressable>
        ))}
      </View>
      {titles.map((title) => {
        const holderId = state.titleHolders[title.id];
        const holder =
          holderId === state.wrestler.id ? state.wrestler.ringName : (findRosterWrestler(holderId)?.ringName ?? 'Vacant');
        const yours = holderId === state.wrestler.id;
        const sameLeague = state.playerLeague === title.leagueId;
        return (
          <View key={title.id} style={[ui.card, styles.titleCard]}>
            <Text style={ui.label}>{title.division}</Text>
            <Text style={styles.belt}>{title.belt}</Text>
            <Text style={styles.holder}>{yours ? `${holder} — you` : holder}</Text>
            {sameLeague ? (
              <Pressable style={styles.challenge} onPress={() => challenge(title.id)}>
                <Text style={styles.challengeText}>{yours ? 'Defend' : 'Challenge'}</Text>
              </Pressable>
            ) : (
              <Text style={styles.locked}>Booked in {leagueById(title.leagueId).name}</Text>
            )}
          </View>
        );
      })}
      <Text style={[ui.label, styles.section]}>{league.name} standings</Text>
      {rows.map((row, index) => {
        const yours = row.id === state.wrestler.id;
        return (
          <Pressable key={row.id} style={[styles.row, yours && styles.rowYours]} onPress={() => uiActions.openProfile(row.id)}>
            <Text style={styles.rank}>{index + 1}</Text>
            <View style={styles.nameBlock}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, yours && styles.nameYours]}>{row.name}</Text>
                {profileFor(state, row.id)?.champion ? <TitleBadge size={14} /> : null}
              </View>
              <Text style={styles.fans}>{(profileFor(state, row.id)?.fans ?? 0).toLocaleString('en-US')} fans</Text>
            </View>
            <Text style={styles.elo}>{row.elo}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 28 },
  banner: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.gold,
    padding: 14,
  },
  countdown: { color: colors.gold, fontSize: 28, fontWeight: '800', marginTop: 4 },
  bannerSub: { color: colors.secondary, marginTop: 2 },
  heading: { marginTop: 16, marginBottom: 10 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  filter: { borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.card },
  filterOn: { borderColor: colors.gold },
  filterText: { color: colors.secondary, fontWeight: '700', fontSize: 12 },
  filterTextOn: { color: colors.gold },
  titleCard: { marginBottom: 10 },
  belt: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 4 },
  holder: { color: colors.secondary, marginTop: 2 },
  locked: { color: colors.secondary, marginTop: 8, fontSize: 12 },
  challenge: { marginTop: 10, alignSelf: 'flex-start', backgroundColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  challengeText: { color: colors.background, fontWeight: '800' },
  section: { marginTop: 8, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.cardBorder, gap: 10 },
  rowYours: { backgroundColor: colors.card, borderRadius: 10, paddingHorizontal: 8, borderBottomWidth: 0, borderWidth: 1, borderColor: colors.gold, marginVertical: 4 },
  rank: { width: 24, color: colors.secondary, fontWeight: '800' },
  nameBlock: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: colors.text, fontWeight: '700' },
  fans: { color: colors.secondary, fontSize: 11 },
  nameYours: { color: colors.gold },
  elo: { color: colors.secondary, fontWeight: '800' },
});
