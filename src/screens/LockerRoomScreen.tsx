import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { TitleBadge } from '../components/TitleBadge';

import { Avatar } from '../components/Avatar';
import { StatBar } from '../components/StatBar';
import { careerStage } from '../game/career';
import { leagueById } from '../game/leagues';
import { profileFor, rosterIdsInLeague } from '../game/people';
import { findRosterWrestler } from '../data/roster';
import { usePlayer } from '../state/PlayerContext';
import { useUi } from '../state/UiContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STRATEGY_LABEL = {
  aggressive_brawl: 'Aggressive Brawl',
  technical_counter: 'Technical Counter',
  high_risk_flyer: 'High-Risk Flyer',
} as const;

export function LockerRoomScreen() {
  const { state, dispatch } = usePlayer();
  const uiActions = useUi();
  const { wrestler, record, news } = state;
  const mates = rosterIdsInLeague(state, state.playerLeague);
  const [equipped, setEquipped] = useState<string | null>(null);
  const [confirmRetire, setConfirmRetire] = useState(false);
  const alignmentColor = wrestler.alignment === 'face' ? colors.face : colors.heel;
  return (
    <View style={ui.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={ui.header}>Locker Room</Text>
        <Pressable style={[ui.card, styles.hero]} onPress={() => uiActions.openProfile(wrestler.id)}>
          <Avatar ringName={wrestler.ringName} alignment={wrestler.alignment} look={state.look} />
          <View style={styles.identity}>
            <Text style={styles.ringName}>{wrestler.ringName}</Text>
            <Text style={styles.nickname}>{wrestler.nickname}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: alignmentColor }]}>
                <Text style={styles.badgeText}>{wrestler.alignment === 'face' ? 'Face' : 'Heel'}</Text>
              </View>
              <Text style={styles.record}>
                {record.wins}-{record.losses}-{record.draws}
              </Text>
            </View>
            <Text style={styles.strategy}>{STRATEGY_LABEL[wrestler.strategy]}</Text>
            <Text style={styles.league}>
              Age {state.playerAge} · {careerStage(state.playerAge)} · {leagueById(state.playerLeague).name}
            </Text>
          </View>
        </Pressable>
        {confirmRetire ? (
          <View style={styles.retireBox}>
            <Text style={styles.retireCopy}>Retire {wrestler.ringName}? They move to the Hall of Fame. This cannot be undone.</Text>
            <View style={styles.retireActions}>
              <Pressable onPress={() => setConfirmRetire(false)}>
                <Text style={styles.mateNick}>Keep going</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  dispatch({ type: 'retireWrestler', retiredOn: new Date().toISOString().slice(0, 10) });
                  setConfirmRetire(false);
                }}
              >
                <Text style={styles.retireYes}>Retire</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable onPress={() => setConfirmRetire(true)}>
            <Text style={styles.recast}>Retire wrestler</Text>
          </Pressable>
        )}

        <Text style={[ui.label, styles.section]}>Stats</Text>
        <View style={ui.card}>
          <StatBar label="Power" value={wrestler.stats.power} />
          <StatBar label="Agility" value={wrestler.stats.agility} />
          <StatBar label="Technique" value={wrestler.stats.technique} />
          <StatBar label="Mic Skill" value={wrestler.stats.micSkill} />
        </View>

        <View style={styles.moveRow}>
          <Pressable
            style={[ui.card, styles.move]}
            onPress={() => setEquipped(`${wrestler.signatureMove} is the equipped signature.`)}
          >
            <Text style={ui.label}>Signature</Text>
            <Text style={styles.moveName}>{wrestler.signatureMove}</Text>
          </Pressable>
          <Pressable
            style={[ui.card, styles.move]}
            onPress={() => setEquipped(`${wrestler.finisher} is the equipped finisher.`)}
          >
            <Text style={ui.label}>Finisher</Text>
            <Text style={styles.moveName}>{wrestler.finisher}</Text>
          </Pressable>
        </View>
        {equipped ? <Text style={styles.equipped}>{equipped}</Text> : null}
        <Text style={[ui.label, styles.section]}>{leagueById(state.playerLeague).name}</Text>
        {mates.map((id) => {
          const wrestlerCard = findRosterWrestler(id);
          if (!wrestlerCard) return null;
          return (
            <Pressable key={id} style={styles.mate} onPress={() => uiActions.openProfile(id)}>
              <View style={styles.mateNameRow}>
                <Text style={styles.mateName}>{wrestlerCard.ringName}</Text>
                {profileFor(state, id)?.champion ? <TitleBadge size={14} /> : null}
              </View>
              <Text style={styles.mateNick}>
                {wrestlerCard.nickname} · {(state.rosterFans[id] ?? 0).toLocaleString('en-US')} fans
              </Text>
            </Pressable>
          );
        })}
        {state.hallOfFame.length > 0 ? <Text style={[ui.label, styles.section]}>Hall of Fame</Text> : null}
        {state.hallOfFame.map((entry) => (
          <Pressable key={entry.id} style={styles.mate} onPress={() => uiActions.openProfile(entry.id)}>
            <Text style={styles.mateName}>{entry.ringName}</Text>
            <Text style={styles.mateNick}>Retired {entry.retiredOn}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.ticker}>
        <Text style={ui.label}>Dirt Sheet</Text>
        <ScrollView style={styles.tickerScroll} nestedScrollEnabled>
          {news.map((item) => (
            <Text key={item.id} style={styles.tickerItem}>
              {item.text}
            </Text>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 12,
  },
  hero: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 14,
    alignItems: 'center',
  },
  identity: {
    flex: 1,
  },
  ringName: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
  nickname: {
    color: colors.secondary,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  badge: {
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  record: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 16,
  },
  strategy: {
    color: colors.gold,
    marginTop: 6,
    fontSize: 12,
    fontWeight: '700',
  },
  league: {
    color: colors.secondary,
    marginTop: 4,
    fontSize: 12,
  },
  recast: {
    color: colors.gold,
    fontWeight: '800',
    marginTop: 10,
  },
  mate: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
  mateNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mateName: { color: colors.text, fontWeight: '700' },
  retireBox: { marginTop: 10, gap: 8 },
  retireCopy: { color: colors.secondary, lineHeight: 18 },
  retireActions: { flexDirection: 'row', gap: 16 },
  retireYes: { color: colors.heel, fontWeight: '800' },
  mateNick: { color: colors.secondary, fontSize: 12 },
  section: {
    marginTop: 16,
    marginBottom: 8,
  },
  moveRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  move: {
    flex: 1,
  },
  moveName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 6,
  },
  equipped: {
    color: colors.gold,
    marginTop: 8,
    fontWeight: '700',
  },
  ticker: {
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    maxHeight: 112,
  },
  tickerScroll: {
    marginTop: 6,
  },
  tickerItem: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 8,
  },
});
