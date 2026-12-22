export interface BellEntrant {
  id: string;
  standing: number;
  online: boolean;
}

export interface BellPlan {
  vacate: boolean;
  refundIds: string[];
  burnIds: string[];
  forfeit: { winnerId: string; loserId: string } | null;
  match: { redId: string; blueId: string } | null;
  note: string;
}

function byStanding(list: BellEntrant[]): BellEntrant[] {
  return [...list].sort((a, b) => b.standing - a.standing || a.id.localeCompare(b.id));
}

function pair(a: BellEntrant, b: BellEntrant, vacate: boolean, rest: string[], note: string): BellPlan {
  const base: BellPlan = { vacate, refundIds: rest, burnIds: [], forfeit: null, match: null, note };
  if (a.online && b.online) return { ...base, match: { redId: a.id, blueId: b.id } };
  if (a.online !== b.online) {
    const winner = a.online ? a : b;
    const loser = a.online ? b : a;
    return {
      ...base,
      vacate: false,
      forfeit: { winnerId: winner.id, loserId: loser.id },
      note: 'No-show. The wrestler who answered the bell takes the stake and the belt.',
    };
  }
  return {
    ...base,
    burnIds: [a.id, b.id],
    vacate: true,
    note: 'Both booked wrestlers missed the bell. The stakes are gone and the belt is vacant.',
  };
}

/**
 * Daily bell, one bout for the league's primary belt.
 * A champion who never entered forfeits the defence and the belt goes vacant.
 * Offline booked wrestlers no-show: one side takes the stake and the belt, both sides lose the stake if neither is online.
 * Everyone who entered but was not booked is refunded.
 */
export function planBell(championId: string | null, entrants: BellEntrant[]): BellPlan {
  const champ = championId ? entrants.find((entry) => entry.id === championId) : undefined;
  const others = byStanding(entrants.filter((entry) => entry.id !== championId));
  if (championId && !champ) {
    if (others.length < 2) {
      return {
        vacate: true,
        refundIds: others.map((entry) => entry.id),
        burnIds: [],
        forfeit: null,
        match: null,
        note: 'The champion missed the bell. The belt is vacant.',
      };
    }
    return pair(others[0], others[1], true, others.slice(2).map((entry) => entry.id), 'The champion missed the bell.');
  }
  if (!championId) {
    const ranked = byStanding(entrants);
    if (ranked.length < 2) {
      return {
        vacate: false,
        refundIds: ranked.map((entry) => entry.id),
        burnIds: [],
        forfeit: null,
        match: null,
        note: 'Not enough entrants. Stake returned.',
      };
    }
    return pair(ranked[0], ranked[1], false, ranked.slice(2).map((entry) => entry.id), 'Vacant belt.');
  }
  if (!others[0] || !champ) {
    return {
      vacate: false,
      refundIds: champ ? [champ.id] : [],
      burnIds: [],
      forfeit: null,
      match: null,
      note: 'No challenger entered. Stake returned.',
    };
  }
  return pair(champ, others[0], false, others.slice(1).map((entry) => entry.id), 'Title defence.');
}
