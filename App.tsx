import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Hud } from './src/components/Hud';
import { RootTabs } from './src/navigation/RootTabs';
import { CreateWrestlerScreen } from './src/screens/CreateWrestlerScreen';
import { PortalScreen } from './src/screens/PortalScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { PlayerProvider, usePlayer } from './src/state/PlayerContext';
import { UiContext } from './src/state/UiContext';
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
        <Gate />
      </PlayerProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const { ready, state } = usePlayer();
  const [entered, setEntered] = useState(false);
  const [creating, setCreating] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);

  if (!ready) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={colors.gold} />
        <Text style={styles.bootText}>Apex Wrestling</Text>
      </View>
    );
  }

  if (!entered) {
    return (
      <PortalScreen
        continuing={state.hasCreated}
        ringName={state.hasCreated ? state.wrestler.ringName : null}
        onEnter={() => setEntered(true)}
      />
    );
  }

  if (!state.hasCreated || creating) {
    return <CreateWrestlerScreen allowCancel={state.hasCreated} onDone={() => setCreating(false)} />;
  }

  return (
    <UiContext.Provider value={{ openProfile: setProfileId, openCreator: () => setCreating(true) }}>
      <NavigationContainer theme={navigationTheme}>
        <SafeAreaView style={styles.safe} edges={['top']}>
          <Hud />
          <View style={styles.tabs}>
            <RootTabs />
            {profileId ? (
              <View style={styles.profile}>
                <ProfileScreen wrestlerId={profileId} onClose={() => setProfileId(null)} />
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </NavigationContainer>
    </UiContext.Provider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  tabs: { flex: 1 },
  profile: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  boot: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  bootText: { color: colors.text, fontSize: 22, fontWeight: '800' },
});
