import { createContext, useContext } from 'react';

interface UiActions {
  openProfile: (id: string) => void;
  openCreator: () => void;
}

const empty: UiActions = {
  openProfile: () => undefined,
  openCreator: () => undefined,
};

export const UiContext = createContext<UiActions>(empty);

export function useUi(): UiActions {
  return useContext(UiContext);
}
