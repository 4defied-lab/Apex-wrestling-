import { createContext, useContext, useEffect, useReducer, useState, type ReactNode } from 'react';

import { accountFromCareer, linkAccount } from '../account/linkAccount';
import { localAccountRepository } from '../account/LocalAccountRepository';
import { localDay } from '../game/time';
import { createInitialState } from './initialState';
import { playerReducer } from './playerReducer';
import { loadPlayerState, savePlayerState } from './storage';
import type { PlayerAction, PlayerState } from './types';

interface PlayerContextValue {
  state: PlayerState;
  ready: boolean;
  dispatch: (action: PlayerAction) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(playerReducer, undefined, () => createInitialState());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadPlayerState(), localAccountRepository.load()]).then(([saved, account]) => {
      if (cancelled) return;
      const linked = linkAccount(account, saved);
      void localAccountRepository.save(linked.account);
      if (linked.career) dispatch({ type: 'hydrate', state: linked.career });
      else if (linked.account.id) {
        dispatch({
          type: 'hydrate',
          state: { ...createInitialState(), accountId: linked.account.id, hallOfFame: linked.account.hallOfFame },
        });
      }
      dispatch({ type: 'syncCalendar', today: localDay(new Date()), nowMs: Date.now() });
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void savePlayerState(state);
    if (state.accountId) void localAccountRepository.save(accountFromCareer(state));
  }, [ready, state]);

  useEffect(() => {
    const timer = setInterval(() => {
      dispatch({ type: 'syncEnergy', now: Date.now() });
      dispatch({ type: 'syncCalendar', today: localDay(new Date()), nowMs: Date.now() });
    }, 20000);
    return () => clearInterval(timer);
  }, []);

  return <PlayerContext.Provider value={{ state, ready, dispatch }}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const value = useContext(PlayerContext);
  if (!value) throw new Error('usePlayer must be used inside PlayerProvider');
  return value;
}
