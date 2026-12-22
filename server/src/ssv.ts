import { createVerify, type KeyObject } from 'node:crypto';

export interface SsvKey {
  keyId: string;
  pem: string | KeyObject;
}

export interface SsvOk {
  ok: true;
  userId: string;
  transactionId: string;
}

export interface SsvBad {
  ok: false;
  reason: string;
}

/**
 * AdMob rewarded server-side verification.
 * The signed message is the raw query string up to, but not including, `&signature`.
 * `signature` and `key_id` are the last two parameters. The signature is base64url ECDSA P-256 SHA-256.
 */
export function verifyAdmobQuery(rawQuery: string, keys: readonly SsvKey[]): SsvOk | SsvBad {
  const query = rawQuery.startsWith('?') ? rawQuery.slice(1) : rawQuery;
  const cut = query.indexOf('&signature=');
  if (cut <= 0) return { ok: false, reason: 'missing signature' };
  const message = query.slice(0, cut);
  const params = new URLSearchParams(query);
  const signature = params.get('signature');
  const keyId = params.get('key_id');
  const userId = params.get('user_id') || params.get('custom_data') || '';
  const transactionId = params.get('transaction_id') || '';
  if (!signature || !keyId) return { ok: false, reason: 'missing signature' };
  if (!userId || !transactionId) return { ok: false, reason: 'missing user' };
  const key = keys.find((item) => item.keyId === keyId);
  if (!key) return { ok: false, reason: 'unknown key' };
  let valid = false;
  try {
    valid = createVerify('SHA256').update(message).verify(key.pem, Buffer.from(signature, 'base64url'));
  } catch {
    return { ok: false, reason: 'bad signature' };
  }
  if (!valid) return { ok: false, reason: 'bad signature' };
  return { ok: true, userId, transactionId };
}

export const GOOGLE_SSV_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

export async function fetchGoogleSsvKeys(fetchImpl: typeof fetch = fetch): Promise<SsvKey[]> {
  const response = await fetchImpl(GOOGLE_SSV_KEYS_URL);
  if (!response.ok) throw new Error('Could not load AdMob verifier keys');
  const body = (await response.json()) as { keys?: { keyId?: number | string; pem?: string }[] };
  return (body.keys ?? [])
    .filter((key) => key.pem && key.keyId !== undefined)
    .map((key) => ({ keyId: String(key.keyId), pem: key.pem as string }));
}
