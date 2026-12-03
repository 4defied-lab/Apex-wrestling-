import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { Alignment } from '../engine/matchEngine';
import type { WrestlerLook } from '../game/creation';
import { colors } from '../theme/colors';

export function Avatar({
  ringName,
  alignment,
  look,
  size = 84,
}: {
  ringName: string;
  alignment: Alignment;
  look?: WrestlerLook;
  size?: number;
}) {
  const ink = look?.primary ?? (alignment === 'face' ? colors.face : colors.heel);
  const initials = ringName
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase();
  const center = size / 2;
  return (
    <View style={[styles.frame, { width: size + 8, height: size + 8, borderColor: ink }]}>
      <Svg width={size} height={size}>
        <Circle cx={center} cy={center} r={center} fill={colors.background} />
        <Circle cx={center} cy={center} r={center - 4} fill={ink} opacity={0.18} />
        {look ? <AttireMark attire={look.attire} size={size} ink={ink} /> : null}
        {look ? <PresetMark preset={look.preset} size={size} ink={ink} /> : null}
        <SvgText
          x={center}
          y={center + size * 0.1}
          fill={colors.text}
          fontSize={size * 0.28}
          fontWeight="800"
          textAnchor="middle"
        >
          {initials}
        </SvgText>
      </Svg>
    </View>
  );
}

function PresetMark({ preset, size, ink }: { preset: WrestlerLook['preset']; size: number; ink: string }) {
  const center = size / 2;
  if (preset === 'comet') {
    return <Circle cx={center} cy={size * 0.16} r={size * 0.06} stroke={ink} strokeWidth={2} fill="none" />;
  }
  if (preset === 'visor') {
    return <Rect x={size * 0.22} y={size * 0.28} width={size * 0.56} height={size * 0.1} rx={3} fill={ink} />;
  }
  if (preset === 'crownlet') {
    return (
      <Path
        d={`M ${size * 0.28} ${size * 0.3} L ${size * 0.38} ${size * 0.16} L ${center} ${size * 0.28} L ${size * 0.62} ${size * 0.16} L ${size * 0.72} ${size * 0.3}`}
        stroke={ink}
        strokeWidth={2}
        fill="none"
      />
    );
  }
  if (preset === 'sash') {
    return (
      <Path
        d={`M ${size * 0.18} ${size * 0.2} L ${size * 0.78} ${size * 0.82}`}
        stroke={ink}
        strokeWidth={3}
        fill="none"
      />
    );
  }
  return (
    <>
      <Circle cx={size * 0.32} cy={size * 0.3} r={2} fill={ink} />
      <Circle cx={center} cy={size * 0.22} r={2} fill={ink} />
      <Circle cx={size * 0.68} cy={size * 0.3} r={2} fill={ink} />
      <Circle cx={size * 0.76} cy={center} r={2} fill={ink} />
    </>
  );
}

function AttireMark({ attire, size, ink }: { attire: WrestlerLook['attire']; size: number; ink: string }) {
  if (attire === 'trunks') {
    return <Rect x={size * 0.3} y={size * 0.72} width={size * 0.4} height={size * 0.1} rx={3} fill={ink} opacity={0.85} />;
  }
  if (attire === 'jacket') {
    return (
      <Path
        d={`M ${size * 0.18} ${size * 0.62} L ${size * 0.32} ${size * 0.5} L ${size / 2} ${size * 0.66} L ${size * 0.68} ${size * 0.5} L ${size * 0.82} ${size * 0.62}`}
        stroke={ink}
        strokeWidth={2}
        fill="none"
      />
    );
  }
  if (attire === 'robe') {
    return (
      <Path
        d={`M ${size * 0.2} ${size * 0.48} L ${size * 0.12} ${size * 0.86} L ${size * 0.88} ${size * 0.86} L ${size * 0.8} ${size * 0.48}`}
        stroke={ink}
        strokeWidth={2}
        fill={ink}
        opacity={0.25}
      />
    );
  }
  return (
    <Path
      d={`M ${size * 0.28} ${size * 0.7} L ${size / 2} ${size * 0.56} L ${size * 0.72} ${size * 0.7}`}
      stroke={ink}
      strokeWidth={3}
      fill="none"
    />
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
