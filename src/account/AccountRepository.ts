export interface HallOfFameEntry {
  id: string;
  ringName: string;
  nickname: string;
  alignment: 'face' | 'heel';
  look: {
    preset: 'comet' | 'visor' | 'crownlet' | 'sash' | 'spiral';
    primary: string;
    attire: 'trunks' | 'jacket' | 'robe' | 'vest';
  };
  stats: { power: number; agility: number; technique: number; micSkill: number };
  signatureMove: string;
  finisher: string;
  age: number;
  record: { wins: number; losses: number; draws: number };
  fans: number;
  leagueId: 'apex' | 'vanguard' | 'heartland' | 'yard';
  titles: string[];
  retiredOn: string;
}

/** One local account. A hosted login can replace the repository without changing this shape. */
export interface AccountRecord {
  id: string;
  activeWrestlerId: string | null;
  hallOfFame: HallOfFameEntry[];
}

export interface AccountRepository {
  load(): Promise<AccountRecord | null>;
  save(account: AccountRecord): Promise<void>;
}

export function createAccountId(now = Date.now()): string {
  return `acct-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
