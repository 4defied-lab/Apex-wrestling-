import AsyncStorage from '@react-native-async-storage/async-storage';

import { migratePlayerState } from './migrate';
import type { PlayerState } from './types';

const STORAGE_KEY = 'apex-wrestling-player-v1';

export async function loadPlayerState(): Promise<PlayerState | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return migratePlayerState(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function savePlayerState(state: PlayerState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Persistence is best-effort. The in-memory career still plays.
  }
}
