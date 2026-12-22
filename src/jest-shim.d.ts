declare const jest: {
  fn: <T extends (...args: never[]) => unknown>(implementation?: T) => T;
  mock: (moduleName: string, factory?: () => unknown) => void;
  useFakeTimers: () => void;
  useRealTimers: () => void;
  advanceTimersByTimeAsync: (ms: number) => Promise<void>;
};
