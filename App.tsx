import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Hud } from './src/components/Hud';
import { RootTabs } from './src/navigation/RootTabs';
import { PlayerProvider, usePlayer } from './src/state/PlayerContext';
import { colors } from './src/theme/colors';

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.card,
    text: colors.text,
    border: colors.cardBorder,
    primary: colors.gold,
    notification: colors.heel,
  },
};

export default function App() {
  return (
    <SafeAreaProvider>
      <PlayerProvider>
        <StatusBar style="light" />
        <Shell />
      </PlayerProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { ready } = usePlayer();
  if (!ready) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={colors.gold} />
        <Text style={styles.bootText}>Apex Wrestling</Text>
      </View>
    );
  }
  return (
    <NavigationContainer theme={navigationTheme}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <Hud />
        <View style={styles.tabs}>
          <RootTabs />
        </View>
      </SafeAreaView>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  tabs: {
    flex: 1,
  },
  boot: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  bootText: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
});
