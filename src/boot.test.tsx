import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

import App from '../App';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(async () => undefined),
  preventAutoHideAsync: jest.fn(async () => true),
}));

jest.mock('socket.io-client', () => ({
  io: () => ({ on() {}, close() {} }),
}));

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));

const storage = AsyncStorage as unknown as {
  getItem: {
    mockReset: () => void;
    mockResolvedValue: (value: string | null) => void;
    mockImplementation: (fn: (key: string) => Promise<string | null>) => void;
  };
};

function collect(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children as unknown;
      if (Array.isArray(children)) return children.join('');
      return children == null ? '' : String(children);
    })
    .join('\n');
}

async function renderApp(): Promise<TestRenderer.ReactTestRenderer> {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<App />);
  });
  for (let i = 0; i < 30; i += 1) {
    const text = collect(renderer);
    if (text.includes('Continue') || text.includes("Can't reach the server")) return renderer;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  return renderer;
}

describe('boot', () => {
  beforeEach(() => {
    storage.getItem.mockReset();
    storage.getItem.mockResolvedValue(null);
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    })) as unknown as typeof fetch;
  });

  it('reaches the portal when storage is empty', async () => {
    const renderer = await renderApp();
    const text = collect(renderer);
    expect(text).toContain('LIVE BROADCAST');
    expect(text).toContain('Continue');
  });

  it('shows retry when a saved session cannot reach the server', async () => {
    jest.useFakeTimers();
    storage.getItem.mockImplementation(async (key: string) => (key === 'apex-online-token' ? 'saved-token' : null));
    globalThis.fetch = jest.fn((_url: string | URL | Request, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const abort = () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        };
        if (init?.signal?.aborted) abort();
        else init?.signal?.addEventListener('abort', abort);
      });
    }) as unknown as typeof fetch;

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(11_000);
    });
    const text = collect(renderer);
    jest.useRealTimers();
    expect(text).toContain("Can't reach the server");
    expect(text).toContain('Retry');
  });
});
