import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../theme/colors';

export function PortalScreen({
  ringName,
  onEnter,
}: {
  ringName: string | null;
  onEnter: () => void;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <LinearGradient colors={['#1A1608', colors.background, '#12080C']} style={styles.fill}>
        <Text style={styles.kicker}>LIVE BROADCAST</Text>
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="Ringlox" />
        <LinearGradient
          colors={[colors.gold, colors.heel, colors.background]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.rule}
        />
        <Text style={styles.subtitle}>A career told in the booth. Original names. One bell at a time.</Text>
        <Pressable style={styles.button} onPress={onEnter}>
          <Text style={styles.buttonText}>Continue</Text>
        </Pressable>
        <Text style={styles.note}>
          {ringName ? `${ringName} is in the locker room.` : 'Create your wrestler to step through.'}
        </Text>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  fill: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'center',
  },
  kicker: {
    color: colors.gold,
    letterSpacing: 3,
    fontWeight: '700',
    fontSize: 12,
  },
  logo: {
    width: '86%',
    maxWidth: 340,
    aspectRatio: 1.04,
    marginTop: 12,
  },
  rule: {
    height: 3,
    borderRadius: 2,
    marginTop: 16,
    width: '70%',
  },
  subtitle: {
    color: colors.secondary,
    fontSize: 16,
    lineHeight: 22,
    marginTop: 16,
  },
  button: {
    marginTop: 28,
    backgroundColor: colors.gold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: {
    color: colors.background,
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 0.4,
  },
  note: {
    color: colors.secondary,
    marginTop: 12,
  },
});
