import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme/colors';

export function StatBar({ label, value }: { label: string; value: number }) {
  const width = `${Math.max(0, Math.min(100, value))}%` as const;
  return (
    <View style={styles.row}>
      <View style={styles.caption}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginBottom: 10,
  },
  caption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  label: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  value: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  track: {
    height: 8,
    borderRadius: 99,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 99,
    backgroundColor: colors.gold,
  },
});
