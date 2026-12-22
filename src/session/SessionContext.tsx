import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';

import { API_URL } from '../config';
import type { WrestlerDraft } from '../game/creation';
import type { BellSlotId } from '../../shared/clock';
import type { Strategy } from '../engine/matchEngine';
import type { FlagRow, FlexKind, PromoSide, VoteSide, World } from '../../shared/protocol';
import type { TitleId } from '../game/titles';
import { deviceId } from './device';

const TOKEN_KEY = 'apex-online-token';
const REQUEST_TIMEOUT_MS = 10_000;

interface Envelope {
  ok: boolean;
  offline?: boolean;
  message?: string;
  token?: string;
  world?: World;
  flags?: FlagRow[];
}

interface SessionValue {
  ready: boolean;
  unreachable: boolean;
  token: string | null;
  world: World | null;
  error: string | null;
  flags: FlagRow[];
  register: (email: string, password: string) => Promise<boolean>;
  login: (email: string, password: string) => Promise<boolean>;
  verifyEmail: (code: string) => Promise<boolean>;
  resendCode: () => Promise<boolean>;
  changeEmail: (email: string) => Promise<boolean>;
  logout: () => void;
  refresh: () => Promise<void>;
  createWrestler: (draft: WrestlerDraft) => Promise<boolean>;
  retire: () => Promise<boolean>;
  deleteAccount: (password: string) => Promise<boolean>;
  train: (stat: 'power' | 'agility' | 'technique' | 'micSkill') => Promise<boolean>;
  booth: (text: string) => Promise<boolean>;
  vote: (wrestlerId: string, side: VoteSide) => Promise<boolean>;
  challenge: (wrestlerId: string, titleId: TitleId | null, stake: number) => Promise<boolean>;
  respond: (challengeId: string, accept: boolean) => Promise<boolean>;
  findMatch: (stake: number) => Promise<boolean>;
  cancelFind: () => Promise<boolean>;
  enterBell: (slot: BellSlotId) => Promise<boolean>;
  pick: (strategy: Strategy) => Promise<boolean>;
  dismiss: () => Promise<boolean>;
  talk: (body: string) => Promise<boolean>;
  flex: (kind: FlexKind) => Promise<boolean>;
  promo: (body: string, targetId: string | null) => Promise<boolean>;
  react: (postId: string, side: PromoSide) => Promise<boolean>;
  report: (postId: string) => Promise<boolean>;
  deletePost: (postId: string) => Promise<boolean>;
  lift: (accountId: string) => Promise<boolean>;
  clearFlags: (accountId: string) => Promise<boolean>;
  loadFlags: () => Promise<void>;
  retry: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [boot, setBoot] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flags, setFlags] = useState<FlagRow[]>([]);
  const [install, setInstall] = useState('device-pending');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [saved, id] = await withTimeout(Promise.all([AsyncStorage.getItem(TOKEN_KEY), deviceId()]), REQUEST_TIMEOUT_MS);
        if (cancelled) return;
        setInstall(id);
        if (!saved) {
          setUnreachable(false);
          return;
        }
        setToken(saved);
        const next = await request('/me', saved, id);
        if (cancelled) return;
        if (next.offline) {
          setUnreachable(true);
          return;
        }
        setUnreachable(false);
        if (next.ok && next.world) setWorld(next.world);
        else {
          await AsyncStorage.removeItem(TOKEN_KEY);
          setToken(null);
        }
      } catch {
        if (!cancelled) setUnreachable(true);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [boot]);

  useEffect(() => {
    if (!token) return;
    let closed = false;
    let socket: Socket | null = null;
    void import('socket.io-client')
      .then(({ io }) => {
        if (closed) return;
        socket = io(API_URL, { auth: { token }, transports: ['websocket'] });
        socket.on('world', (next: World) => setWorld(next));
        socket.on('problem', (body: { message?: string }) => setError(body.message ?? 'The booth lost that.'));
      })
      .catch(() => {
        if (!closed) setError("Can't reach the server.");
      });
    return () => {
      closed = true;
      socket?.close();
    };
  }, [token]);

  async function apply(path: string, body?: unknown, auth = token): Promise<boolean> {
    const next = await request(path, auth, install, body);
    if (next.world) setWorld(next.world);
    if (next.token) {
      setToken(next.token);
      await AsyncStorage.setItem(TOKEN_KEY, next.token);
    }
    if (!next.ok) {
      setError(next.message ?? 'The server refused that.');
      return false;
    }
    setError(null);
    return true;
  }

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      unreachable,
      token,
      world,
      error,
      flags,
      register: (email, password) => apply('/auth/register', { email, password, deviceId: install }, null),
      login: (email, password) => apply('/auth/login', { email, password, deviceId: install }, null),
      verifyEmail: (code) => apply('/auth/verify', { code }),
      resendCode: () => apply('/auth/resend', {}),
      changeEmail: (email) => apply('/auth/change-email', { email }),
      logout: () => {
        setToken(null);
        setWorld(null);
        setFlags([]);
        void AsyncStorage.removeItem(TOKEN_KEY);
      },
      refresh: async () => {
        if (!token) return;
        const next = await request('/me', token, install);
        if (next.world) setWorld(next.world);
        if (!next.ok) setError(next.message ?? 'Cannot reach the server.');
      },
      createWrestler: (wrestler) => apply('/wrestler', { draft: wrestler }),
      retire: () => apply('/retire', {}),
      deleteAccount: async (password) => {
        const ok = await apply('/account/delete', { password });
        if (ok) {
          setToken(null);
          setWorld(null);
          await AsyncStorage.removeItem(TOKEN_KEY);
        }
        return ok;
      },
      train: (stat) => apply('/train', { stat }),
      booth: (text) => apply('/booth', { text }),
      vote: (wrestlerId, side) => apply('/vote', { wrestlerId, side }),
      challenge: (wrestlerId, titleId, stake) => apply('/challenge', { wrestlerId, titleId, stake }),
      respond: (challengeId, accept) => apply('/challenge/respond', { challengeId, accept }),
      findMatch: (stake) => apply('/queue', { stake }),
      cancelFind: () => apply('/queue/cancel', {}),
      enterBell: (slot) => apply('/bells/enter', { slot }),
      pick: (strategy) => apply('/match/pick', { strategy }),
      dismiss: () => apply('/match/dismiss', {}),
      talk: (body) => apply('/feed/talk', { body }),
      flex: (kind) => apply('/feed/flex', { kind }),
      promo: (body, targetId) => apply('/feed/promo', { body, targetId }),
      react: (postId, side) => apply('/feed/react', { postId, side }),
      report: (postId) => apply('/feed/report', { postId }),
      deletePost: (postId) => apply('/admin/delete-post', { postId }),
      lift: async (accountId) => {
        const ok = await apply('/admin/lift', { accountId });
        if (ok && token) {
          const next = await request('/admin/flags', token, install);
          if (next.flags) setFlags(next.flags);
        }
        return ok;
      },
      clearFlags: async (accountId) => {
        const ok = await apply('/admin/clear', { accountId });
        if (ok && token) {
          const next = await request('/admin/flags', token, install);
          if (next.flags) setFlags(next.flags);
        }
        return ok;
      },
      loadFlags: async () => {
        if (!token) return;
        const next = await request('/admin/flags', token, install);
        if (next.flags) setFlags(next.flags);
        if (!next.ok) setError(next.message ?? 'Admins only.');
      },
      retry: () => {
        setReady(false);
        setUnreachable(false);
        setError(null);
        setBoot((current) => current + 1);
      },
    }),
    [error, flags, install, ready, token, unreachable, world],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('Session is missing');
  return value;
}

async function request(path: string, token: string | null, install: string, body?: unknown): Promise<Envelope> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: body === undefined && path !== '/auth/register' ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Apex-Device': install,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await response.json()) as Envelope;
    if (!data || typeof data.ok !== 'boolean') return { ok: false, offline: true, message: "Can't reach the server." };
    return data;
  } catch {
    return { ok: false, offline: true, message: "Can't reach the server." };
  } finally {
    clearTimeout(timer);
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error('timeout'));
      },
    );
  });
}
