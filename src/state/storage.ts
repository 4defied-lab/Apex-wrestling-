import AsyncStorage from '@react-native-async-storage/async-storage';

import { createInitialState } from './initialState';
import type { PlayerState } from './types';

const STORAGE_KEY = 'apex-wrestling-player-v1';

export async function loadPlayerState(): Promise<PlayerState | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.wrestler?.id) return null;
    return { ...createInitialState(), ...parsed, wrestler: { ...createInitialState().wrestler, ...parsed.wrestler } };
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
