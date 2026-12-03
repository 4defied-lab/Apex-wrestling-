import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '../components/Avatar';
import { StatBar } from '../components/StatBar';
import { usePlayer } from '../state/PlayerContext';
import { colors } from '../theme/colors';
import { ui } from '../theme/ui';

const STRATEGY_LABEL = {
  aggressive_brawl: 'Aggressive Brawl',
  technical_counter: 'Technical Counter',
  high_risk_flyer: 'High-Risk Flyer',
} as const;

export function LockerRoomScreen() {
  const { state } = usePlayer();
  const { wrestler, record, news } = state;
  const [equipped, setEquipped] = useState<string | null>(null);
  const alignmentColor = wrestler.alignment === 'face' ? colors.face : colors.heel;
  return (
    <View style={ui.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={ui.header}>Locker Room</Text>
        <View style={[ui.card, styles.hero]}>
          <Avatar ringName={wrestler.ringName} alignment={wrestler.alignment} />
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
          </View>
        </View>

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
    maxHeight: 148,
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
