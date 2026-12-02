/**
 * Broadcast dark-mode palette for Apex Wrestling.
 * Card outlines in the UI are 1px (`cardBorderWidth`).
 */
export const colors = {
  background: '#121212',
  card: '#1E1E24',
  cardBorder: '#2C2C35',
  gold: '#FFD700',
  face: '#3B82F6',
  heel: '#EF4444',
  text: '#FFFFFF',
  secondary: '#A1A1AA',
} as const;

export const cardBorderWidth = 1;

export type AppColor = keyof typeof colors;
