import { Coins, Crown, Gem, Zap } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { heldTitleIds } from '../state/initialState';
import { usePlayer } from '../state/PlayerContext';
import { cardBorderWidth, colors } from '../theme/colors';

export function Hud() {
  const { state } = usePlayer();
  const titles = heldTitleIds(state);
  return (
    <View style={styles.bar}>
      <View style={styles.cluster}>
        <Zap color={colors.gold} size={16} />
        <Text style={styles.value}>
          {state.energy}/{100}
        </Text>
      </View>
      <View style={styles.center}>
        <View style={styles.cluster}>
          <Coins color={colors.gold} size={16} />
          <Text style={styles.value}>{state.cash.toLocaleString('en-US')}</Text>
        </View>
        <View style={styles.cluster}>
          <Gem color={colors.face} size={16} />
          <Text style={styles.value}>{state.tokens}</Text>
        </View>
      </View>
      {titles.length > 0 ? (
        <View style={styles.belt}>
          <Crown color={colors.background} size={16} />
        </View>
      ) : (
        <View style={styles.beltSpacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  cluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  center: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  value: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  belt: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: '#FFF4A8',
    shadowColor: colors.gold,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  beltSpacer: {
    width: 32,
  },
});
