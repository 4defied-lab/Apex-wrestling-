export interface RankingRow {
  id: string;
  name: string;
  elo: number;
}

export function buildLeaderboard(elo: Record<string, number>, names: Record<string, string>): RankingRow[] {
  return Object.entries(elo)
    .map(([id, rating]) => ({ id, elo: rating, name: names[id] ?? id }))
    .sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name));
}

export function keySpotLines(
  events: { type: string; bigSpot: boolean; text: string }[],
): string[] {
  return events
    .filter((event) => event.type === 'finisher' || event.type === 'pinfall' || event.type === 'reversal' || event.bigSpot)
    .map((event) => event.text)
    .slice(0, 6);
}
