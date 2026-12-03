import { createContext, useContext, useEffect, useReducer, useState, type ReactNode } from 'react';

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
    loadPlayerState().then((saved) => {
      if (cancelled) return;
      if (saved) dispatch({ type: 'hydrate', state: saved });
      dispatch({ type: 'syncCalendar', today: localDay(new Date()) });
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void savePlayerState(state);
  }, [ready, state]);

  useEffect(() => {
    const timer = setInterval(() => {
      dispatch({ type: 'syncEnergy', now: Date.now() });
      dispatch({ type: 'syncCalendar', today: localDay(new Date()) });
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
