import { StyleSheet, Text, View } from 'react-native';

import type { Alignment } from '../engine/matchEngine';
import { colors } from '../theme/colors';

export function alignmentColor(alignment: Alignment): string {
  if (alignment === 'face') return colors.face;
  if (alignment === 'heel') return colors.heel;
  return colors.secondary;
}

export function alignmentLabel(alignment: Alignment): string {
  if (alignment === 'face') return 'Face';
  if (alignment === 'heel') return 'Heel';
  return 'Neutral';
}

export function AlignmentBadge({ alignment }: { alignment: Alignment }) {
  const neutral = alignment === 'neutral';
  return (
    <View style={[styles.badge, { backgroundColor: alignmentColor(alignment) }]}>
      <Text style={[styles.text, neutral && styles.dark]}>{alignmentLabel(alignment)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  text: { color: colors.text, fontSize: 12, fontWeight: '800' },
  dark: { color: colors.background },
});
