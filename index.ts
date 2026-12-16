import { registerRootComponent } from 'expo';
import * as SplashScreen from 'expo-splash-screen';
import { createElement, type ComponentType } from 'react';
import { Text, View } from 'react-native';

// Expo's Android splash refuses to draw React until the root view appears,
// and hide() only flips a flag. On Huawei that first draw is cancelled and
// never retried, so the logo stays up with no spinner underneath. Clear the
// flag before the rest of the app evaluates.
void SplashScreen.hideAsync();

function StartFailed({ message }: { message: string }) {
  return createElement(
    View,
    { style: { flex: 1, backgroundColor: '#121212', alignItems: 'center', justifyContent: 'center', padding: 28 } },
    createElement(Text, { style: { color: '#F4E4B2', fontSize: 22, fontWeight: '800' } }, 'RINGLOX'),
    createElement(
      Text,
      { style: { color: '#F5F5F5', fontSize: 16, fontWeight: '700', marginTop: 16, textAlign: 'center' } },
      'Ringlox could not start',
    ),
    createElement(Text, { style: { color: '#C8C8C8', marginTop: 10, textAlign: 'center' } }, message),
  );
}

function loadApp(): ComponentType {
  try {
    const loaded = require('./App') as { default: ComponentType };
    return loaded.default;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The app failed to start.';
    return function StartFailedScreen() {
      return createElement(StartFailed, { message });
    };
  }
}

registerRootComponent(loadApp());
