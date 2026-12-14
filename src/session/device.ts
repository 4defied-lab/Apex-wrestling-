import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'apex-device-id';

/** Stable id for this install. Clearing app storage starts a new one. */
export async function deviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem(KEY);
  if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
  const created = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  await AsyncStorage.setItem(KEY, created);
  return created;
}
