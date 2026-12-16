import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Hud } from './src/components/Hud';
import { RootTabs } from './src/navigation/RootTabs';
import { AuthScreen } from './src/screens/AuthScreen';
import { CreateWrestlerScreen } from './src/screens/CreateWrestlerScreen';
import { PortalScreen } from './src/screens/PortalScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SessionProvider, useSession } from './src/session/SessionContext';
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
      <SessionProvider>
        <StatusBar style="light" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function Gate() {
  const session = useSession();
  const [entered, setEntered] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);

  if (!session.ready) {
    return (
      <View style={styles.boot}>
        <Image source={require('./assets/splash-icon.png')} style={styles.bootLogo} resizeMode="contain" accessibilityLabel="Ringlox" />
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  if (!entered) {
    return <PortalScreen ringName={session.world?.me?.ringName ?? null} onEnter={() => setEntered(true)} />;
  }

  if (!session.token) return <AuthScreen />;

  if (!session.world?.me) {
    return (
      <View style={styles.shell}>
        {session.error ? <Text style={styles.error}>{session.error}</Text> : null}
        <CreateWrestlerScreen allowCancel={false} onDone={() => undefined} />
      </View>
    );
  }

  return (
    <UiContext.Provider value={{ openProfile: setProfileId, openCreator: () => undefined }}>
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
  shell: { flex: 1, backgroundColor: colors.background },
  tabs: { flex: 1 },
  profile: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  boot: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 18 },
  bootLogo: { width: '72%', maxWidth: 320, aspectRatio: 1.04 },
  error: { color: colors.heel, padding: 16, fontWeight: '700' },
});
