import { createAccountId, type AccountRecord } from './AccountRepository';
import type { PlayerState } from '../state/types';

/**
 * Bind a career to one account. An existing save with no account id becomes that
 * account's wrestler. A missing career still gets a stable account id.
 */
export function linkAccount(
  account: AccountRecord | null,
  career: PlayerState | null,
  now = Date.now(),
): { account: AccountRecord; career: PlayerState | null } {
  const id = account?.id || career?.accountId || createAccountId(now);
  if (!career) {
    return {
      account: { id, activeWrestlerId: null, hallOfFame: account?.hallOfFame ?? [] },
      career: null,
    };
  }
  const hallOfFame = career.hallOfFame?.length ? career.hallOfFame : (account?.hallOfFame ?? []);
  const activeWrestlerId = career.hasCreated ? career.wrestler.id : null;
  return {
    account: { id, activeWrestlerId, hallOfFame },
    career: { ...career, accountId: id, hallOfFame },
  };
}

export function accountFromCareer(career: PlayerState): AccountRecord {
  return {
    id: career.accountId,
    activeWrestlerId: career.hasCreated ? career.wrestler.id : null,
    hallOfFame: career.hallOfFame,
  };
}
