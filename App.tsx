import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Dimensions, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Hud } from './src/components/Hud';
import { RootTabs } from './src/navigation/RootTabs';
import { AuthScreen } from './src/screens/AuthScreen';
import { VerifyScreen } from './src/screens/VerifyScreen';
import { CreateWrestlerScreen } from './src/screens/CreateWrestlerScreen';
import { PortalScreen } from './src/screens/PortalScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SessionProvider, useSession } from './src/session/SessionContext';
import { UiContext } from './src/state/UiContext';
import { colors } from './src/theme/colors';

const window = Dimensions.get('window');
/** Render the tree before the native inset event. The splash blocks that event on some Android phones. */
const initialMetrics = {
  frame: { x: 0, y: 0, width: window.width, height: window.height },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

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
    <BootBoundary>
      <SafeAreaProvider initialMetrics={initialMetrics}>
        <SessionProvider>
          <StatusBar style="light" />
          <Gate />
        </SessionProvider>
      </SafeAreaProvider>
    </BootBoundary>
  );
}

function Gate() {
  const session = useSession();
  const [entered, setEntered] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [, setDrawn] = useState(0);

  useEffect(() => {
    void SplashScreen.hideAsync();
    const kick = requestAnimationFrame(() => {
      void SplashScreen.hideAsync();
      setDrawn(1);
    });
    return () => cancelAnimationFrame(kick);
  }, []);

  if (!session.ready) {
    return (
      <View style={styles.boot}>
        <Image source={require('./assets/splash-icon.png')} style={styles.bootLogo} resizeMode="contain" accessibilityLabel="Ringlox" />
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  if (session.unreachable) {
    return (
      <View style={styles.boot} accessibilityLabel="Can't reach the server - Retry">
        <Image source={require('./assets/splash-icon.png')} style={styles.bootLogo} resizeMode="contain" accessibilityLabel="Ringlox" />
        <Text style={styles.offline}>Can't reach the server</Text>
        <Pressable style={styles.retry} onPress={session.retry} accessibilityRole="button">
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!entered) {
    return <PortalScreen ringName={session.world?.me?.ringName ?? null} onEnter={() => setEntered(true)} />;
  }

  if (!session.token) return <AuthScreen />;

  if (session.world && !session.world.emailVerified) return <VerifyScreen />;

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

class BootBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message || 'The app failed to start.' };
  }

  componentDidCatch() {
    void SplashScreen.hideAsync();
  }

  render() {
    if (!this.state.message) return this.props.children;
    return (
      <View style={styles.boot}>
        <Text style={styles.offline}>Ringlox could not start</Text>
        <Text style={styles.detail}>{this.state.message}</Text>
        <Pressable style={styles.retry} onPress={() => this.setState({ message: null })} accessibilityRole="button">
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  shell: { flex: 1, backgroundColor: colors.background },
  tabs: { flex: 1 },
  profile: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  boot: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 },
  bootLogo: { width: '72%', maxWidth: 320, aspectRatio: 1 },
  offline: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  detail: { color: colors.secondary, textAlign: 'center' },
  retry: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 28 },
  retryText: { color: colors.background, fontWeight: '800', fontSize: 16 },
  error: { color: colors.heel, padding: 16, fontWeight: '700' },
});
