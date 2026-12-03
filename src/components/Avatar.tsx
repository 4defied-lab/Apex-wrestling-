import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';

import type { Alignment } from '../engine/matchEngine';
import { colors } from '../theme/colors';

export function Avatar({
  ringName,
  alignment,
  size = 84,
}: {
  ringName: string;
  alignment: Alignment;
  size?: number;
}) {
  const ink = alignment === 'face' ? colors.face : colors.heel;
  const initials = ringName
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase();
  return (
    <View style={[styles.frame, { width: size + 8, height: size + 8, borderColor: ink }]}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={colors.background} />
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 4} fill={ink} opacity={0.2} />
        {Array.from({ length: 8 }, (_, index) => (
          <Circle
            key={index}
            cx={12 + (index % 4) * (size / 5)}
            cy={16 + Math.floor(index / 4) * (size / 2.2)}
            r={2.2}
            fill={colors.text}
            opacity={0.18}
          />
        ))}
        <SvgText
          x={size / 2}
          y={size / 2 + 8}
          fill={colors.text}
          fontSize={size * 0.32}
          fontWeight="800"
          textAnchor="middle"
        >
          {initials}
        </SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 2,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
});
