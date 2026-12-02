import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Radio } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { SAMPLE_BOUT } from './src/data/roster';
import { simulateMatch, type MatchEvent, type Wrestler } from './src/engine/matchEngine';
import { cardBorderWidth, colors } from './src/theme/colors';

const STANDARD_EVENT = '#8A8A94';

const result = simulateMatch(SAMPLE_BOUT.home, SAMPLE_BOUT.away, {
  seed: SAMPLE_BOUT.seed,
});

function eventColor(event: MatchEvent): string {
  if (event.type === 'finisher' || event.type === 'pinfall') return colors.heel;
  if (event.type === 'reversal' || event.bigSpot) return colors.gold;
  return STANDARD_EVENT;
}

function alignmentColor(wrestler: Wrestler): string {
  return wrestler.alignment === 'face' ? colors.face : colors.heel;
}

export default function App() {
  const { home, away } = SAMPLE_BOUT;
  const winner = result.winnerId === home.id ? home : result.winnerId === away.id ? away : null;
  const resultLine = winner
    ? `PINFALL — ${winner.ringName}`
    : 'TIME-LIMIT DRAW';

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.kickerRow}>
            <Radio color={colors.gold} size={18} strokeWidth={2.4} />
            <Text style={styles.kicker}>LIVE BROADCAST</Text>
          </View>
          <Text style={styles.title}>Apex Wrestling</Text>
          <Text style={styles.subtitle}>Match engine preview</Text>
          <LinearGradient
            colors={[colors.gold, colors.heel, colors.background]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.rule}
          />

          <View style={styles.card}>
            <View style={styles.boutRow}>
              <View style={styles.competitor}>
                <Text style={[styles.ringName, { color: alignmentColor(home) }]}>{home.ringName}</Text>
                <Text style={styles.nickname}>{home.nickname}</Text>
                <Text style={styles.meta}>
                  {result.finalHealth[home.id]} health · {result.finalMomentum[home.id]} momentum
                </Text>
              </View>
              <Text style={styles.versus}>VS</Text>
              <View style={styles.competitor}>
                <Text style={[styles.ringName, { color: alignmentColor(away) }]}>{away.ringName}</Text>
                <Text style={styles.nickname}>{away.nickname}</Text>
                <Text style={styles.meta}>
                  {result.finalHealth[away.id]} health · {result.finalMomentum[away.id]} momentum
                </Text>
              </View>
            </View>
            <Text style={styles.result}>{resultLine}</Text>
            <Text style={styles.seed}>
              Seed {result.seed} · {result.turns} turns · {result.method === 'pinfall' ? 'pinfall' : 'draw'}
            </Text>
          </View>

          <View style={styles.legend}>
            <Text style={[styles.legendItem, { color: STANDARD_EVENT }]}>Standard</Text>
            <Text style={[styles.legendItem, { color: colors.gold }]}>Reversal / big spot</Text>
            <Text style={[styles.legendItem, { color: colors.heel }]}>Finisher / pinfall</Text>
          </View>

          <View style={styles.card}>
            {result.events.map((event) => (
              <View key={event.index} style={[styles.eventRow, event.index === 0 && styles.eventRowFirst]}>
                <Text style={styles.turn}>{event.turn === 0 ? '—' : String(event.turn)}</Text>
                <Text style={[styles.eventText, { color: eventColor(event) }]}>{event.text}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.footer}>
            Placeholder broadcast. Locker Room, The Gym, The Arena, and Rankings come next.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  kicker: {
    color: colors.gold,
    fontSize: 12,
    letterSpacing: 2,
    fontWeight: '700',
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
    marginTop: 6,
  },
  subtitle: {
    color: colors.secondary,
    fontSize: 15,
    marginTop: 2,
  },
  rule: {
    height: 2,
    borderRadius: 1,
    marginTop: 14,
    marginBottom: 16,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: cardBorderWidth,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  boutRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  competitor: {
    flex: 1,
  },
  ringName: {
    fontSize: 16,
    fontWeight: '800',
  },
  nickname: {
    color: colors.secondary,
    fontSize: 12,
    marginTop: 2,
  },
  meta: {
    color: colors.secondary,
    fontSize: 11,
    marginTop: 6,
  },
  versus: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 4,
  },
  result: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 14,
  },
  seed: {
    color: colors.secondary,
    fontSize: 12,
    marginTop: 4,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  legendItem: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  eventRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: cardBorderWidth,
    borderTopColor: colors.cardBorder,
  },
  eventRowFirst: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  turn: {
    width: 22,
    color: colors.secondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  eventText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    color: colors.secondary,
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 2,
  },
});
