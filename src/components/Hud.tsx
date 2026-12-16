import { Coins, Crown, Gem, Zap } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '../session/SessionContext';
import { cardBorderWidth, colors } from '../theme/colors';

export function Hud() {
  const { world } = useSession();
  const me = world?.me;
  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Text style={styles.mark}>RINGLOX</Text>
        <View style={styles.cluster}>
          <Zap color={colors.gold} size={16} />
          <Text style={styles.value}>{me ? `${me.energy}/100` : '—'}</Text>
        </View>
        <View style={styles.center}>
          <View style={styles.cluster}>
            <Coins color={colors.gold} size={16} />
            <Text style={styles.value}>{me ? me.cash.toLocaleString('en-US') : '—'}</Text>
            {me ? <Text style={styles.rate}>{me.coinRate}/h</Text> : null}
          </View>
          <View style={styles.cluster}>
            <Gem color={colors.face} size={16} />
            <Text style={styles.value}>{me?.tokens ?? 0}</Text>
          </View>
        </View>
        {me?.champion ? (
          <View style={styles.belt}>
            <Crown color={colors.background} size={16} />
          </View>
        ) : (
          <View style={styles.beltSpacer} />
        )}
      </View>
      {world?.rewards.freeCapped ? <Text style={styles.cap}>Free coins capped at {world.rewards.freeCap}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card },
  rate: { color: colors.secondary, fontSize: 11, fontWeight: '700' },
  cap: { color: colors.gold, fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingBottom: 8 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderBottomColor: colors.cardBorder,
    borderBottomWidth: cardBorderWidth,
  },
  mark: { color: colors.gold, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  cluster: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  center: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  value: { color: colors.text, fontWeight: '800' },
  belt: { backgroundColor: colors.gold, borderRadius: 99, padding: 6 },
  beltSpacer: { width: 28 },
});
