import Svg, { Circle, Rect } from 'react-native-svg';

import { colors } from '../theme/colors';

/** A small gold belt. Shown only for the current champion of a league title. */
export function TitleBadge({ size = 16 }: { size?: number }) {
  const height = Math.round(size * 0.68);
  return (
    <Svg width={size} height={height} viewBox="0 0 24 16">
      <Rect x="1" y="4" width="22" height="8" rx="2" fill={colors.gold} />
      <Circle cx="12" cy="8" r="3.2" fill={colors.background} />
      <Circle cx="12" cy="8" r="1.5" fill={colors.gold} />
    </Svg>
  );
}
