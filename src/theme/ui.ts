import { StyleSheet } from 'react-native';

import { cardBorderWidth, colors } from './colors';

export const ui = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: cardBorderWidth,
    borderRadius: 14,
    padding: 14,
  },
  header: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  label: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  body: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
  },
});
