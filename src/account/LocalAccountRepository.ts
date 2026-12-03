import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AccountRecord, AccountRepository } from './AccountRepository';

const ACCOUNT_KEY = 'apex-wrestling-account-v1';

export const localAccountRepository: AccountRepository = {
  async load() {
    try {
      const raw = await AsyncStorage.getItem(ACCOUNT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AccountRecord;
      if (!parsed || typeof parsed.id !== 'string') return null;
      return {
        id: parsed.id,
        activeWrestlerId: typeof parsed.activeWrestlerId === 'string' ? parsed.activeWrestlerId : null,
        hallOfFame: Array.isArray(parsed.hallOfFame) ? parsed.hallOfFame : [],
      };
    } catch {
      return null;
    }
  },
  async save(account) {
    try {
      await AsyncStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    } catch {
      // The in-memory account still lasts for this session.
    }
  },
};
