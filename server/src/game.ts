import { randomInt } from 'node:crypto';

import type Database from 'better-sqlite3';

import { alignmentFromVotes, VOTES_PER_DAY } from '../../shared/alignment.ts';
import { BELL_SLOTS, banMinutes, slotStartMs, zoneClock, zoneDate, type BellSlotId } from '../../shared/clock.ts';
import {
  MISSED_STRATEGY,
  openLiveMatch,
  playLiveRound,
  type LiveMatchSnapshot,
  type MatchEvent,
  type Strategy,
  type Wrestler,
} from '../../shared/matchEngine.ts';
import {
  MIN_STAKE,
  POST_GAP_MS,
  POST_WINDOW_MAX,
  POST_WINDOW_MS,
  PROMO_MAX,
  ROUND_MS,
  START_CASH,
  TALK_MAX,
  type BanView,
  type BellView,
  type ChallengeView,
  type FeedPost,
  type FlagRow,
  type FlexKind,
  type MatchView,
  type Me,
  type PromoSide,
  type PublicWrestler,
  type TallyRow,
  type TitleView,
  type VoteSide,
  type World,
} from '../../shared/protocol.ts';
import { sundaysCrossed } from '../../src/game/calendar.ts';
import { applyStage } from '../../src/game/career.ts';
import { validateDraft, type WrestlerDraft } from '../../src/game/creation.ts';
import { nextElo, openingElo } from '../../src/game/elo.ts';
import { applyEnergyRegen, TRAIN_COST } from '../../src/game/energy.ts';
import {
  applyFanDelta,
  fanDeltaForMatch,
  fanDeltaForPromo,
  PLAYER_START_FANS,
  standingScore,
} from '../../src/game/fans.ts';
import {
  LEAGUE_IDS,
  PLAYER_START_LEAGUE,
  leagueById,
  promoteAll,
  reachableLeagues,
  type LeagueId,
  type Seat,
} from '../../src/game/leagues.ts';
import { evaluatePromo } from '../../src/game/promo.ts';
import { matchPurse } from '../../src/game/rewards.ts';
import { canAfford, stakeSettlement } from '../../src/game/stakes.ts';
import { TITLES, type TitleId } from '../../src/game/titles.ts';
import { planBell } from './bells.ts';
import { canonicalEmail, loginEmail, validEmail } from './email.ts';
import { hashPassword, newId, verifyPassword } from './passwords.ts';
import { findHateSpeech } from './speech.ts';

export class GameError extends Error {}

interface AccountRow {
  id: string;
  email: string;
  canonical_email: string;
  password_hash: string;
  flag_count: number;
  ban_warning: number;
  ban_minutes: number;
  banned_until: number;
  created_at: number;
}

interface WrestlerRow {
  id: string;
  account_id: string;
  ring_name: string;
  nickname: string;
  look_json: string;
  stats_json: string;
  signature_move: string;
  finisher: string;
  strategy: Strategy;
  age: number;
  league_id: LeagueId;
  elo: number;
  fans: number;
  cash: number;
  tokens: number;
  energy: number;
  energy_updated_at: number;
  wins: number;
  losses: number;
  draws: number;
  last_promo_day: string | null;
  promo_json: string | null;
  last_win: string | null;
  retired: number;
  retired_on: string | null;
  created_at: number;
}

interface Penalty {
  flag_count: number;
  ban_warning: number;
  ban_minutes: number;
  banned_until: number;
}

interface Room {
  id: string;
  redId: string;
  blueId: string;
  stake: number;
  titleId: TitleId | null;
  snapshot: LiveMatchSnapshot;
  events: MatchEvent[];
  phase: 'picking' | 'done';
  round: number;
  deadline: number;
  picks: Partial<Record<'red' | 'blue', Strategy>>;
  missed: string[];
  nets: Record<string, number>;
  summary: string;
}

const EMPTY_PENALTY: Penalty = { flag_count: 0, ban_warning: 0, ban_minutes: 0, banned_until: 0 };

export class Game {
  readonly online = new Map<string, number>();
  private readonly queue = new Map<string, number>();
  private readonly rooms = new Map<string, Room>();
  private readonly seat = new Map<string, string>();
  onChange: (() => void) | null = null;

  constructor(
    readonly db: Database.Database,
    private readonly opts: { adminEmails: string[]; now: () => Date; timers: boolean },
  ) {
    if (!this.meta('game_date')) this.setMeta('game_date', zoneDate(this.opts.now()));
    this.voidLiveMatches();
  }

  now(): number {
    return this.opts.now().getTime();
  }

  private emitting = false;

  notify(): void {
    if (this.emitting) return;
    this.emitting = true;
    try {
      this.onChange?.();
    } finally {
      this.emitting = false;
    }
  }

  setOnline(accountId: string, delta: number): void {
    const next = (this.online.get(accountId) ?? 0) + delta;
    if (next <= 0) this.online.delete(accountId);
    else this.online.set(accountId, next);
    this.notify();
  }

  register(rawEmail: string, password: string, deviceId: string): { token: string } {
    const email = this.cleanEmail(rawEmail);
    const canonical = canonicalEmail(email);
    this.assertDevice(deviceId);
    this.screenLoose(canonical, deviceId, 'email', email);
    if (password.length < 6 || password.length > 72) throw new GameError('Password needs 6 to 72 characters.');
    const taken = this.db.prepare('SELECT id FROM accounts WHERE canonical_email = ?').get(canonical);
    if (taken) throw new GameError('That email is already registered. Sign in instead.');
    const inherited = this.mergedPenalty(canonical, deviceId);
    const id = newId('acct');
    this.db
      .prepare(
        `INSERT INTO accounts (id, email, canonical_email, password_hash, flag_count, ban_warning, ban_minutes, banned_until, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        email,
        canonical,
        hashPassword(password),
        inherited.flag_count,
        inherited.ban_warning,
        inherited.ban_minutes,
        inherited.banned_until,
        this.now(),
      );
    this.linkDevice(id, deviceId);
    const token = newId('tok');
    this.db.prepare('INSERT INTO sessions (token, account_id, created_at) VALUES (?, ?, ?)').run(token, id, this.now());
    return { token };
  }

  login(rawEmail: string, password: string, deviceId: string): { token: string } {
    const canonical = canonicalEmail(this.cleanEmail(rawEmail));
    this.assertDevice(deviceId);
    const account = this.db.prepare('SELECT * FROM accounts WHERE canonical_email = ?').get(canonical) as AccountRow | undefined;
    if (!account || !verifyPassword(password, account.password_hash)) throw new GameError('Email or password is wrong.');
    this.linkDevice(account.id, deviceId);
    const token = newId('tok');
    this.db.prepare('INSERT INTO sessions (token, account_id, created_at) VALUES (?, ?, ?)').run(token, account.id, this.now());
    return { token };
  }

  accountIdForToken(token: string): string | null {
    const row = this.db.prepare('SELECT account_id FROM sessions WHERE token = ?').get(token) as { account_id: string } | undefined;
    return row?.account_id ?? null;
  }

  deleteAccount(accountId: string, password: string): void {
    const account = this.account(accountId);
    if (!verifyPassword(password, account.password_hash)) throw new GameError('Password is wrong.');
    const wrestler = this.activeRow(accountId);
    if (wrestler && this.seat.has(wrestler.id)) throw new GameError('Finish the match before deleting the account.');
    this.db.prepare('DELETE FROM sessions WHERE account_id = ?').run(accountId);
    if (wrestler) this.vacateHeld(wrestler.id);
    this.db.prepare('DELETE FROM wrestlers WHERE account_id = ?').run(accountId);
    this.db.prepare('DELETE FROM account_devices WHERE account_id = ?').run(accountId);
    this.db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId);
    this.notify();
  }

  createWrestler(accountId: string, draft: WrestlerDraft): void {
    const account = this.account(accountId);
    if (this.activeRow(accountId)) throw new GameError('This account already has a wrestler. Retire them first.');
    const gate = validateDraft(draft);
    if (!gate.ok) throw new GameError(gate.errors[0] ?? 'That wrestler is not bookable.');
    this.screen(account, 'ring name', gate.ringName);
    this.screen(account, 'nickname', gate.nickname);
    this.screen(account, 'signature', gate.signatureMove);
    this.screen(account, 'finisher', gate.finisher);
    const id = newId('w');
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO wrestlers (
          id, account_id, ring_name, nickname, look_json, stats_json, signature_move, finisher, strategy,
          age, league_id, elo, fans, cash, tokens, energy, energy_updated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 100, ?, ?)`,
      )
      .run(
        id,
        accountId,
        gate.ringName,
        gate.nickname,
        JSON.stringify(gate.look),
        JSON.stringify(gate.stats),
        gate.signatureMove,
        gate.finisher,
        gate.strategy,
        gate.age,
        PLAYER_START_LEAGUE,
        openingElo(gate.stats),
        PLAYER_START_FANS,
        START_CASH,
        now,
        now,
      );
    this.news(`${gate.ringName} walks into The Yard.`);
    this.notify();
  }

  retire(accountId: string): void {
    const row = this.requireActive(accountId);
    if (this.seat.has(row.id)) throw new GameError('Finish the match before you retire.');
    this.vacateHeld(row.id);
    this.db
      .prepare(`UPDATE wrestlers SET retired = 1, retired_on = ? WHERE id = ?`)
      .run(zoneDate(this.opts.now()), row.id);
    this.news(`${row.ring_name} retires.`);
    this.notify();
  }

  train(accountId: string, stat: 'power' | 'agility' | 'technique' | 'micSkill'): void {
    const row = this.refreshEnergy(this.requireActive(accountId));
    const stats = JSON.parse(row.stats_json) as Wrestler['stats'];
    if (stats[stat] >= 100) throw new GameError('That attribute is already at the ceiling.');
    if (row.energy < TRAIN_COST) throw new GameError('Not enough energy. A session costs 10.');
    stats[stat] += 1;
    this.db
      .prepare('UPDATE wrestlers SET stats_json = ?, energy = ? WHERE id = ?')
      .run(JSON.stringify(stats), row.energy - TRAIN_COST, row.id);
    this.notify();
  }

  async booth(accountId: string, text: string): Promise<void> {
    const account = this.account(accountId);
    const row = this.requireActive(accountId);
    this.screen(account, 'promo', text);
    const today = zoneDate(this.opts.now());
    if (row.last_promo_day === today) throw new GameError('The booth is dark until tomorrow.');
    const evaluation = await evaluatePromo({
      text,
      alignment: this.alignmentOf(row.id),
      micSkill: (JSON.parse(row.stats_json) as Wrestler['stats']).micSkill,
    });
    this.db
      .prepare('UPDATE wrestlers SET last_promo_day = ?, promo_json = ? WHERE id = ?')
      .run(
        today,
        JSON.stringify({ label: evaluation.label, cheers: evaluation.cheers, boos: evaluation.boos, buffs: evaluation.buffs }),
        row.id,
      );
    this.notify();
  }

  vote(accountId: string, targetId: string, side: VoteSide): void {
    const row = this.requireActive(accountId);
    if (row.id === targetId) throw new GameError('You cannot vote on yourself.');
    const target = this.wrestler(targetId);
    if (!target || target.retired) throw new GameError('That wrestler is not on the card.');
    if (side !== 'face' && side !== 'heel') throw new GameError('Vote Face or Heel.');
    const today = zoneDate(this.opts.now());
    const used = this.db
      .prepare('SELECT COUNT(*) AS n FROM alignment_votes WHERE voter_id = ? AND target_id = ? AND zone_date = ?')
      .get(row.id, targetId, today) as { n: number };
    if (used.n >= VOTES_PER_DAY) throw new GameError('You have used both votes on this wrestler today.');
    this.db
      .prepare('INSERT INTO alignment_votes (voter_id, target_id, side, zone_date, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(row.id, targetId, side, today, this.now());
    this.notify();
  }

  challenge(accountId: string, targetId: string, titleId: TitleId | null, stake: number): void {
    const row = this.requireActive(accountId);
    const target = this.requireBookable(targetId);
    this.assertStake(stake);
    if (row.id === target.id) throw new GameError('Pick someone else.');
    if (!this.isOnline(target.account_id)) throw new GameError('That wrestler is offline.');
    if (!this.reachable(row).includes(target.league_id)) throw new GameError('That league is not open to you right now.');
    if (titleId) this.assertTitleChallenge(titleId, target);
    const check = canAfford(row.cash, stake);
    if (!check.ok) throw new GameError(check.message);
    if (target.cash < stake) throw new GameError('They cannot cover that stake.');
    if (this.seat.has(row.id) || this.seat.has(target.id)) throw new GameError('One of you is already in a match.');
    this.db
      .prepare(
        `INSERT INTO challenges (id, from_id, to_id, title_id, stake, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(newId('ch'), row.id, target.id, titleId, stake, this.now());
    this.notify();
  }

  respond(accountId: string, challengeId: string, accept: boolean): void {
    const row = this.requireActive(accountId);
    const challenge = this.db.prepare(`SELECT * FROM challenges WHERE id = ?`).get(challengeId) as
      | { id: string; from_id: string; to_id: string; title_id: TitleId | null; stake: number; status: string }
      | undefined;
    if (!challenge || challenge.status !== 'pending' || challenge.to_id !== row.id) throw new GameError('That challenge is gone.');
    if (!accept) {
      this.db.prepare(`UPDATE challenges SET status = 'declined' WHERE id = ?`).run(challengeId);
      this.notify();
      return;
    }
    const from = this.wrestler(challenge.from_id);
    if (!from || from.cash < challenge.stake || row.cash < challenge.stake) {
      throw new GameError(`You need ${challenge.stake} cash on the table. You have ${row.cash}.`);
    }
    this.db.prepare(`UPDATE challenges SET status = 'accepted' WHERE id = ?`).run(challengeId);
    this.startMatch(from.id, row.id, challenge.stake, challenge.title_id, false);
  }

  enqueue(accountId: string, stake: number): void {
    const row = this.requireActive(accountId);
    this.assertStake(stake);
    const check = canAfford(row.cash, stake);
    if (!check.ok) throw new GameError(check.message);
    if (this.seat.has(row.id)) throw new GameError('You are already in a match.');
    this.queue.set(row.id, stake);
    const pool = this.reachable(row);
    for (const [otherId, otherStake] of this.queue) {
      if (otherId === row.id || otherStake !== stake) continue;
      const other = this.wrestler(otherId);
      if (!other || !pool.includes(other.league_id)) continue;
      if (!this.reachable(other).includes(row.league_id)) continue;
      if (other.cash < stake) continue;
      this.queue.delete(row.id);
      this.queue.delete(otherId);
      this.startMatch(row.id, otherId, stake, null, false);
      return;
    }
    this.notify();
  }

  cancelQueue(accountId: string): void {
    const row = this.activeRow(accountId);
    if (row) this.queue.delete(row.id);
    this.notify();
  }

  enterBell(accountId: string, slot: BellSlotId): void {
    const row = this.requireActive(accountId);
    this.runTick();
    const today = zoneDate(this.opts.now());
    const spec = BELL_SLOTS.find((item) => item.id === slot);
    if (!spec) throw new GameError('That bell is not on the card.');
    const starts = slotStartMs(today, spec.hour);
    if (this.now() >= starts) throw new GameError('That bell has already been called.');
    const done = this.db
      .prepare('SELECT id FROM bell_results WHERE bell_date = ? AND slot = ? AND league_id = ?')
      .get(today, slot, row.league_id);
    if (done) throw new GameError('That bell has already been called.');
    const existing = this.db
      .prepare('SELECT wrestler_id FROM bell_entries WHERE bell_date = ? AND slot = ? AND wrestler_id = ?')
      .get(today, slot, row.id);
    if (existing) throw new GameError('You are already entered.');
    const check = canAfford(row.cash, MIN_STAKE);
    if (!check.ok) throw new GameError(check.message);
    this.addCash(row.id, -MIN_STAKE);
    this.db
      .prepare('INSERT INTO bell_entries (bell_date, slot, wrestler_id, stake) VALUES (?, ?, ?, ?)')
      .run(today, slot, row.id, MIN_STAKE);
    this.notify();
  }

  pick(accountId: string, strategy: Strategy): void {
    const row = this.requireActive(accountId);
    const room = this.roomFor(row.id);
    if (!room || room.phase !== 'picking') throw new GameError('There is no strategy to lock.');
    if (!['aggressive_brawl', 'technical_counter', 'high_risk_flyer'].includes(strategy)) {
      throw new GameError('Pick a strategy.');
    }
    const side = room.redId === row.id ? 'red' : 'blue';
    room.picks[side] = strategy;
    if (room.picks.red && room.picks.blue) this.resolveRound(room.id);
    else this.notify();
  }

  /** Test helper. Plays the bout out with both sides on brawl. */
  playOut(wrestlerId: string): void {
    const room = this.roomFor(wrestlerId);
    if (!room) throw new GameError('No match.');
    let guard = 0;
    while (room.phase !== 'done' && guard < 40) {
      room.picks.red = 'aggressive_brawl';
      room.picks.blue = 'aggressive_brawl';
      this.resolveRound(room.id);
      guard += 1;
    }
  }

  dismiss(accountId: string): void {
    const row = this.activeRow(accountId);
    if (!row) return;
    const room = this.roomFor(row.id);
    if (room?.phase === 'done') {
      this.seat.delete(row.id);
      if (!this.seat.has(room.redId) && !this.seat.has(room.blueId)) this.rooms.delete(room.id);
    }
    this.notify();
  }

  postTalk(accountId: string, body: string): void {
    const account = this.account(accountId);
    const row = this.requireActive(accountId);
    const text = body.trim();
    if (!text || text.length > TALK_MAX) throw new GameError(`Talk is limited to ${TALK_MAX} characters.`);
    this.screen(account, 'talk', text);
    this.assertBackstage(account);
    this.assertRate(row.id);
    this.insertPost(row.id, 'talk', text, null, null, null);
  }

  postFlex(accountId: string, kind: FlexKind): void {
    const account = this.account(accountId);
    const row = this.requireActive(accountId);
    this.assertBackstage(account);
    this.assertRate(row.id);
    const card = this.flexCard(row, kind);
    this.insertPost(row.id, 'flex', card.detail, card.label, card.detail, null);
  }

  postPromo(accountId: string, body: string, targetId: string | null): void {
    const account = this.account(accountId);
    const row = this.requireActive(accountId);
    const text = body.trim();
    if (!text || text.length > PROMO_MAX) throw new GameError(`A promo is limited to ${PROMO_MAX} characters.`);
    this.screen(account, 'promo', text);
    this.assertBackstage(account);
    if (targetId) {
      const target = this.wrestler(targetId);
      if (!target || target.retired || target.id === row.id) throw new GameError('Aim that promo at another wrestler.');
    }
    this.assertRate(row.id);
    this.insertPost(row.id, 'promo', text, null, null, targetId);
  }

  react(accountId: string, postId: string, side: PromoSide): void {
    const row = this.requireActive(accountId);
    if (side !== 'cheer' && side !== 'boo') throw new GameError('Cheer or boo.');
    const post = this.db.prepare('SELECT * FROM posts WHERE id = ? AND deleted = 0').get(postId) as
      | { id: string; kind: string; author_id: string; cheers: number; boos: number; fan_applied: number }
      | undefined;
    if (!post || post.kind !== 'promo') throw new GameError('That promo is gone.');
    if (post.author_id === row.id) throw new GameError('You cannot vote on your own promo.');
    const prior = this.db.prepare('SELECT side FROM promo_votes WHERE post_id = ? AND voter_id = ?').get(postId, row.id);
    if (prior) throw new GameError('You already voted on this promo.');
    const cheers = post.cheers + (side === 'cheer' ? 1 : 0);
    const boos = post.boos + (side === 'boo' ? 1 : 0);
    const nextFormula = fanDeltaForPromo(cheers, boos);
    const author = this.wrestler(post.author_id);
    if (author) {
      const before = author.fans;
      const after = applyFanDelta(before, nextFormula - post.fan_applied);
      this.db.prepare('UPDATE wrestlers SET fans = ? WHERE id = ?').run(after, author.id);
    }
    this.db.prepare('UPDATE posts SET cheers = ?, boos = ?, fan_applied = ? WHERE id = ?').run(cheers, boos, nextFormula, postId);
    this.db
      .prepare('INSERT INTO promo_votes (post_id, voter_id, side, created_at) VALUES (?, ?, ?, ?)')
      .run(postId, row.id, side, this.now());
    this.notify();
  }

  report(accountId: string, postId: string): void {
    const row = this.requireActive(accountId);
    const post = this.db.prepare('SELECT id FROM posts WHERE id = ? AND deleted = 0').get(postId);
    if (!post) throw new GameError('That post is gone.');
    this.db
      .prepare('INSERT OR IGNORE INTO reports (post_id, reporter_id, created_at) VALUES (?, ?, ?)')
      .run(postId, row.id, this.now());
    this.notify();
  }

  deletePost(accountId: string, postId: string): void {
    this.assertAdmin(accountId);
    const post = this.db.prepare('SELECT * FROM posts WHERE id = ? AND deleted = 0').get(postId) as
      | { id: string; author_id: string; fan_applied: number }
      | undefined;
    if (!post) throw new GameError('That post is gone.');
    if (post.fan_applied) {
      const author = this.wrestler(post.author_id);
      if (author) {
        this.db
          .prepare('UPDATE wrestlers SET fans = ? WHERE id = ?')
          .run(applyFanDelta(author.fans, -post.fan_applied), author.id);
      }
    }
    this.db.prepare('UPDATE posts SET deleted = 1 WHERE id = ?').run(postId);
    this.notify();
  }

  liftBan(accountId: string, targetAccountId: string): void {
    this.assertAdmin(accountId);
    const target = this.account(targetAccountId);
    this.db.prepare('UPDATE accounts SET banned_until = 0, ban_minutes = 0 WHERE id = ?').run(target.id);
    const lifted = { ...this.penaltyOf(target), banned_until: 0, ban_minutes: 0 };
    this.writePenalty(target.canonical_email, lifted);
    this.forceDevices(target.id, lifted);
    this.notify();
  }

  clearFlags(accountId: string, targetAccountId: string): void {
    this.assertAdmin(accountId);
    const target = this.account(targetAccountId);
    this.db
      .prepare('UPDATE accounts SET flag_count = 0, ban_warning = 0, ban_minutes = 0, banned_until = 0 WHERE id = ?')
      .run(target.id);
    this.writePenalty(target.canonical_email, EMPTY_PENALTY);
    this.forceDevices(target.id, EMPTY_PENALTY);
    this.notify();
  }

  setTerm(accountId: string, term: string, enabled: boolean): void {
    this.assertAdmin(accountId);
    const clean = term.trim().toLowerCase();
    if (!/^[a-z][a-z ]{1,40}$/.test(clean)) throw new GameError('Terms are letters and spaces, 2 to 40 characters.');
    this.db.prepare('INSERT INTO speech_terms (term, enabled) VALUES (?, ?) ON CONFLICT(term) DO UPDATE SET enabled = excluded.enabled').run(clean, enabled ? 1 : 0);
    this.notify();
  }

  flags(accountId: string): FlagRow[] {
    this.assertAdmin(accountId);
    const now = this.now();
    const rows = this.db
      .prepare(
        `SELECT f.id, f.account_id, f.surface, f.sample, f.term, f.warning, f.ban_minutes, f.banned_until, f.created_at,
                a.email AS email
         FROM speech_flags f LEFT JOIN accounts a ON a.id = f.account_id
         ORDER BY f.id DESC LIMIT 100`,
      )
      .all() as {
      id: number;
      account_id: string | null;
      email: string | null;
      surface: string;
      sample: string;
      term: string;
      warning: number;
      ban_minutes: number;
      banned_until: number;
      created_at: number;
    }[];
    return rows.map((row) => ({
      id: row.id,
      accountId: row.account_id ?? '',
      username: row.email ?? 'unknown',
      surface: row.surface,
      sample: row.sample,
      term: row.term,
      warning: row.warning,
      banMinutes: row.ban_minutes,
      bannedUntil: row.banned_until,
      createdAt: row.created_at,
      active: row.banned_until > now,
    }));
  }

  tallies(accountId: string): TallyRow[] {
    this.assertAdmin(accountId);
    return this.db
      .prepare(`SELECT * FROM wrestlers WHERE retired = 0 ORDER BY league_id, ring_name`)
      .all()
      .map((row) => {
        const wrestler = row as WrestlerRow;
        const votes = this.voteTotals(wrestler.id);
        return {
          id: wrestler.id,
          ringName: wrestler.ring_name,
          leagueId: wrestler.league_id,
          alignment: alignmentFromVotes(votes.face, votes.heel),
          faceVotes: votes.face,
          heelVotes: votes.heel,
        };
      });
  }

  banInfo(accountId: string): { flagCount: number; ban: BanView | null } {
    const account = this.account(accountId);
    return { flagCount: account.flag_count, ban: this.banView(account) };
  }

  world(accountId: string): World {
    this.runTick();
    const account = this.account(accountId);
    const meRow = this.refreshEnergy(this.activeRow(accountId));
    const admin = this.isAdmin(account);
    const today = zoneDate(this.opts.now());
    const players = this.db
      .prepare('SELECT * FROM wrestlers WHERE retired = 0')
      .all()
      .map((row) => this.present(row as WrestlerRow, meRow?.id ?? null, admin, today));
    const hall = this.db
      .prepare('SELECT * FROM wrestlers WHERE retired = 1 ORDER BY retired_on DESC')
      .all()
      .map((row) => this.present(row as WrestlerRow, meRow?.id ?? null, admin, today));
    const titles = this.titleViews();
    const bells = this.bellViews(meRow?.id ?? null, today);
    const upcoming = bells
      .filter((bell) => bell.leagueId === (meRow?.league_id ?? 'yard') && bell.startsAt > this.now())
      .sort((a, b) => a.startsAt - b.startsAt)[0];
    const next = upcoming ?? this.tomorrowMorning(today);
    const onlineHere = players.filter((player) => player.leagueId === (meRow?.league_id ?? 'yard') && player.online).length;
    const notice =
      onlineHere < 2
        ? 'Fewer than two wrestlers are online in your league, so challenges and matchmaking also reach the leagues next door.'
        : players.filter((player) => player.leagueId === (meRow?.league_id ?? 'yard')).length < 2
          ? 'Waiting for players.'
          : null;
    return {
      me: meRow ? this.asMe(account, meRow, admin, today) : null,
      gameDate: this.meta('game_date') ?? today,
      serverNow: this.now(),
      players,
      hall,
      titles,
      bells,
      nextBellAt: next.startsAt,
      nextBellLabel: next.label,
      challenges: meRow ? this.challengeViews(meRow.id) : [],
      queued: meRow ? this.queue.has(meRow.id) : false,
      match: meRow ? this.matchView(meRow.id) : null,
      news: (this.db.prepare('SELECT text FROM news ORDER BY id DESC LIMIT 12').all() as { text: string }[])
        .map((row) => row.text)
        .reverse(),
      notice,
      feed: this.feed(meRow?.id ?? '', admin),
    };
  }

  runTick(): boolean {
    const today = zoneDate(this.opts.now());
    let changed = this.catchUp(today);
    if (this.resolveBells(today)) changed = true;
    return changed;
  }

  private catchUp(today: string): boolean {
    const saved = this.meta('game_date') ?? today;
    if (today <= saved) return false;
    const sundays = sundaysCrossed(saved, today);
    const rows = this.db.prepare('SELECT * FROM wrestlers WHERE retired = 0').all() as WrestlerRow[];
    for (let week = 0; week < sundays; week += 1) {
      for (const row of rows) row.age += 1;
      const seats: Record<string, Seat> = {};
      const elo: Record<string, number> = {};
      const fans: Record<string, number> = {};
      for (const row of rows) {
        seats[row.id] = { age: row.age, leagueId: row.league_id };
        elo[row.id] = row.elo;
        fans[row.id] = row.fans;
      }
      const moved = promoteAll(seats, elo, fans);
      for (const move of moved.moves) {
        const row = rows.find((item) => item.id === move.id);
        if (row) row.league_id = move.to;
        const verb = LEAGUE_IDS.indexOf(move.to) < LEAGUE_IDS.indexOf(move.from) ? 'moves up to' : 'drops to';
        this.news(`${this.wrestler(move.id)?.ring_name ?? 'A wrestler'} ${verb} ${leagueById(move.to).name}.`);
      }
    }
    const update = this.db.prepare('UPDATE wrestlers SET age = ?, league_id = ? WHERE id = ?');
    for (const row of rows) update.run(row.age, row.league_id, row.id);
    for (const title of TITLES) {
      const holder = this.holder(title.id);
      if (holder && holder.league_id !== title.leagueId) {
        this.db.prepare('UPDATE titles SET holder_id = NULL WHERE id = ?').run(title.id);
        this.news(`${title.belt} is vacant.`);
      }
    }
    this.setMeta('game_date', today);
    return true;
  }

  private resolveBells(today: string): boolean {
    let changed = false;
    for (const leagueId of LEAGUE_IDS) {
      for (const slot of BELL_SLOTS) {
        if (this.now() < slotStartMs(today, slot.hour)) continue;
        const id = `${today}:${leagueId}:${slot.id}`;
        const done = this.db.prepare('SELECT id FROM bell_results WHERE id = ?').get(id);
        if (done) continue;
        this.applyBell(today, leagueId, slot.id, id);
        changed = true;
      }
    }
    return changed;
  }

  private applyBell(today: string, leagueId: LeagueId, slot: BellSlotId, id: string): void {
    const title = TITLES.find((item) => item.leagueId === leagueId);
    if (!title) return;
    let champion = this.holder(title.id);
    if (champion && champion.league_id !== leagueId) {
      this.db.prepare('UPDATE titles SET holder_id = NULL WHERE id = ?').run(title.id);
      champion = undefined;
    }
    const entrants = (
      this.db.prepare('SELECT wrestler_id, stake FROM bell_entries WHERE bell_date = ? AND slot = ?').all(today, slot) as {
        wrestler_id: string;
        stake: number;
      }[]
    )
      .map((entry) => ({ entry, row: this.wrestler(entry.wrestler_id) }))
      .filter((item) => item.row && item.row.league_id === leagueId);
    const plan = planBell(
      champion?.id ?? null,
      entrants.map(({ row }) => ({
        id: row!.id,
        standing: standingScore(row!.elo, row!.fans),
        online: this.isOnline(row!.account_id),
      })),
    );
    const stakeOf = new Map(entrants.map(({ entry }) => [entry.wrestler_id, entry.stake]));
    for (const refundId of plan.refundIds) this.addCash(refundId, stakeOf.get(refundId) ?? MIN_STAKE);
    if (plan.forfeit) {
      const stake = stakeOf.get(plan.forfeit.loserId) ?? MIN_STAKE;
      this.addCash(plan.forfeit.winnerId, stake * 2);
      this.db.prepare('UPDATE titles SET holder_id = ? WHERE id = ?').run(plan.forfeit.winnerId, title.id);
    }
    if (plan.vacate) this.db.prepare('UPDATE titles SET holder_id = NULL WHERE id = ?').run(title.id);
    this.db
      .prepare('INSERT INTO bell_results (id, bell_date, slot, league_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, today, slot, leagueId, plan.note, this.now());
    if (plan.match) this.startMatch(plan.match.redId, plan.match.blueId, MIN_STAKE, title.id, true);
    this.news(`${leagueById(leagueId).name}: ${plan.note}`);
  }

  private startMatch(redId: string, blueId: string, stake: number, titleId: TitleId | null, escrowed: boolean): void {
    const red = this.wrestler(redId);
    const blue = this.wrestler(blueId);
    if (!red || !blue) throw new GameError('That wrestler is not on the card.');
    if (this.seat.has(redId) || this.seat.has(blueId)) throw new GameError('One of you is already in a match.');
    if (!escrowed) {
      if (red.cash < stake || blue.cash < stake) throw new GameError(`You need ${stake} cash on the table.`);
      this.addCash(redId, -stake);
      this.addCash(blueId, -stake);
    }
    const id = newId('match');
    this.db
      .prepare('INSERT INTO matches (id, red_id, blue_id, stake, title_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, redId, blueId, stake, titleId, 'live', this.now());
    const opened = openLiveMatch(this.engineOf(red), this.engineOf(blue), randomInt(1, 2147483646));
    const room: Room = {
      id,
      redId,
      blueId,
      stake,
      titleId,
      snapshot: opened.snapshot,
      events: opened.events,
      phase: 'picking',
      round: 1,
      deadline: this.now() + ROUND_MS,
      picks: {},
      missed: [],
      nets: {},
      summary: '',
    };
    this.clearBuff(redId);
    this.clearBuff(blueId);
    this.rooms.set(id, room);
    this.seat.set(redId, id);
    this.seat.set(blueId, id);
    this.queue.delete(redId);
    this.queue.delete(blueId);
    this.arm(room);
    this.notify();
  }

  private resolveRound(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || room.phase !== 'picking') return;
    const redPick = room.picks.red ?? MISSED_STRATEGY;
    const bluePick = room.picks.blue ?? MISSED_STRATEGY;
    if (!room.picks.red) room.missed.push(room.redId);
    if (!room.picks.blue) room.missed.push(room.blueId);
    const played = playLiveRound(room.snapshot, redPick, bluePick);
    room.snapshot = played.snapshot;
    room.events.push(...played.events);
    room.picks = {};
    if (played.snapshot.finished) this.finishRoom(room);
    else {
      room.round += 1;
      room.deadline = this.now() + ROUND_MS;
      this.arm(room);
    }
    this.notify();
  }

  private finishRoom(room: Room): void {
    room.phase = 'done';
    const draw = room.snapshot.method === 'time_limit_draw';
    const winner = room.snapshot.winnerId;
    const red = this.wrestler(room.redId);
    const blue = this.wrestler(room.blueId);
    if (!red || !blue) return;
    const score = (id: string) => (draw ? 0.5 : winner === id ? 1 : 0);
    const redElo = nextElo(red.elo, blue.elo, score(red.id));
    const blueElo = nextElo(blue.elo, red.elo, score(blue.id));
    this.pay(room, red, blue, redElo, blueElo, draw, winner);
    this.pay(room, blue, red, blueElo, redElo, draw, winner);
    if (room.titleId && !draw && winner) this.db.prepare('UPDATE titles SET holder_id = ? WHERE id = ?').run(winner, room.titleId);
    this.db.prepare(`UPDATE matches SET status = 'done' WHERE id = ?`).run(room.id);
    const winnerName = winner === red.id ? red.ring_name : winner === blue.id ? blue.ring_name : null;
    room.summary = draw ? `${red.ring_name} and ${blue.ring_name} wrestle to a draw.` : `${winnerName} wins.`;
    this.news(room.summary);
  }

  private pay(
    room: Room,
    row: WrestlerRow,
    other: WrestlerRow,
    nextRating: number,
    _otherRating: number,
    draw: boolean,
    winner: string | null,
  ): void {
    const outcome = draw ? 'draw' : winner === row.id ? 'win' : 'loss';
    const purse = outcome === 'loss' ? 0 : matchPurse(outcome, row.elo, other.elo);
    const net = stakeSettlement(outcome, room.stake, purse);
    this.addCash(row.id, room.stake + net);
    const titleWon = Boolean(room.titleId && outcome === 'win');
    const fans = applyFanDelta(
      row.fans,
      fanDeltaForMatch({
        outcome,
        titleWon,
        finishersLanded: room.events.filter((event) => event.type === 'finisher' && event.attackerId === row.id && !event.escaped).length,
        reversals: room.events.filter((event) => event.type === 'reversal' && event.defenderId === row.id && !event.escaped).length,
        bigSpots: room.events.filter((event) => event.bigSpot && event.type === 'standard' && event.attackerId === row.id).length,
      }),
    );
    const wins = row.wins + (outcome === 'win' ? 1 : 0);
    const losses = row.losses + (outcome === 'loss' ? 1 : 0);
    const draws = row.draws + (outcome === 'draw' ? 1 : 0);
    const lastWin = outcome === 'win' ? `Beat ${other.ring_name}` : row.last_win;
    this.db
      .prepare('UPDATE wrestlers SET cash = cash, elo = ?, fans = ?, wins = ?, losses = ?, draws = ?, last_win = ? WHERE id = ?')
      .run(nextRating, fans, wins, losses, draws, lastWin, row.id);
    this.addCash(row.id, 0);
    this.db.prepare('UPDATE wrestlers SET elo = ? WHERE id = ?').run(nextRating, row.id);
    room.nets[row.id] = net;
  }

  private insertPost(
    authorId: string,
    kind: 'talk' | 'flex' | 'promo',
    body: string,
    flexLabel: string | null,
    flexDetail: string | null,
    targetId: string | null,
  ): void {
    this.db
      .prepare(
        `INSERT INTO posts (id, kind, author_id, body, flex_label, flex_detail, target_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(newId('post'), kind, authorId, body, flexLabel, flexDetail, targetId, this.now());
    this.notify();
  }

  private flexCard(row: WrestlerRow, kind: FlexKind): { label: string; detail: string } {
    if (kind === 'record') return { label: 'Record', detail: `${row.wins}-${row.losses}-${row.draws}` };
    if (kind === 'fans') return { label: 'Fans', detail: `${row.fans.toLocaleString('en-US')} fans` };
    if (kind === 'elo') return { label: 'Rating', detail: `Elo ${row.elo}` };
    if (kind === 'win') {
      if (!row.last_win) throw new GameError('No win to flex yet.');
      return { label: 'Last win', detail: row.last_win };
    }
    const held = TITLES.filter((title) => this.holder(title.id)?.id === row.id);
    if (!held[0]) throw new GameError('No title to flex yet.');
    return { label: 'Champion', detail: held.map((title) => title.belt).join(', ') };
  }

  private screen(account: AccountRow, surface: string, text: string): void {
    const term = findHateSpeech(text, this.terms());
    if (!term) return;
    this.flag(account, surface, text, term);
  }

  private screenLoose(canonical: string, deviceId: string, surface: string, text: string): void {
    const term = findHateSpeech(text, this.terms());
    if (!term) return;
    const prev = this.readPenalty(canonical);
    const warning = prev.flag_count + 1;
    const minutes = banMinutes(warning);
    const until = this.now() + minutes * 60_000;
    const penalty = { flag_count: warning, ban_warning: warning, ban_minutes: minutes, banned_until: until };
    this.writePenalty(canonical, penalty);
    if (deviceId) this.writeDevice(deviceId, penalty);
    this.db
      .prepare(
        `INSERT INTO speech_flags (account_id, surface, sample, term, warning, ban_minutes, banned_until, created_at)
         VALUES (NULL, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(surface, text.slice(0, 280), term, warning, minutes, until, this.now());
    throw new GameError(this.banText(warning, minutes, until));
  }

  private flag(account: AccountRow, surface: string, text: string, term: string): never {
    const warning = account.flag_count + 1;
    const minutes = banMinutes(warning);
    const until = this.now() + minutes * 60_000;
    this.db
      .prepare('UPDATE accounts SET flag_count = ?, ban_warning = ?, ban_minutes = ?, banned_until = ? WHERE id = ?')
      .run(warning, warning, minutes, until, account.id);
    const penalty = { flag_count: warning, ban_warning: warning, ban_minutes: minutes, banned_until: until };
    this.writePenalty(account.canonical_email, penalty);
    this.mirrorDevices(account.id, penalty);
    this.db
      .prepare(
        `INSERT INTO speech_flags (account_id, surface, sample, term, warning, ban_minutes, banned_until, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(account.id, surface, text.slice(0, 280), term, warning, minutes, until, this.now());
    throw new GameError(this.banText(warning, minutes, until));
  }

  private assertBackstage(account: AccountRow): void {
    const ban = this.banView(account);
    if (ban) throw new GameError(ban.message);
  }

  private banView(account: AccountRow): BanView | null {
    if (account.banned_until <= this.now() || account.ban_warning <= 0) return null;
    return {
      warning: account.ban_warning,
      minutes: account.ban_minutes,
      until: account.banned_until,
      message: this.banText(account.ban_warning, account.ban_minutes, account.banned_until),
    };
  }

  private banText(warning: number, minutes: number, until: number): string {
    const unit = minutes === 1 ? 'minute' : 'minutes';
    return `Warning ${warning}: banned from Backstage for ${minutes} ${unit}. The ban ends at ${zoneClock(new Date(until))} SAST.`;
  }

  private mergedPenalty(canonical: string, deviceId: string): Penalty {
    const email = this.readPenalty(canonical);
    const device = this.db.prepare('SELECT * FROM device_penalties WHERE device_id = ?').get(deviceId) as Penalty | undefined;
    const now = this.now();
    const active = [email, device]
      .filter((item): item is Penalty => Boolean(item && item.banned_until > now))
      .sort((a, b) => b.banned_until - a.banned_until)[0];
    return {
      flag_count: Math.max(email.flag_count, device?.flag_count ?? 0),
      ban_warning: active?.ban_warning ?? 0,
      ban_minutes: active?.ban_minutes ?? 0,
      banned_until: active?.banned_until ?? 0,
    };
  }

  private readPenalty(canonical: string): Penalty {
    return (
      (this.db.prepare('SELECT flag_count, ban_warning, ban_minutes, banned_until FROM penalties WHERE canonical_email = ?').get(canonical) as
        | Penalty
        | undefined) ?? { ...EMPTY_PENALTY }
    );
  }

  private writePenalty(canonical: string, penalty: Penalty): void {
    this.db
      .prepare(
        `INSERT INTO penalties (canonical_email, flag_count, ban_warning, ban_minutes, banned_until)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(canonical_email) DO UPDATE SET
           flag_count = excluded.flag_count,
           ban_warning = excluded.ban_warning,
           ban_minutes = excluded.ban_minutes,
           banned_until = excluded.banned_until`,
      )
      .run(canonical, penalty.flag_count, penalty.ban_warning, penalty.ban_minutes, penalty.banned_until);
  }

  private forceDevices(accountId: string, penalty: Penalty): void {
    const devices = this.db.prepare('SELECT device_id FROM account_devices WHERE account_id = ?').all(accountId) as { device_id: string }[];
    for (const device of devices) {
      if (penalty.flag_count === 0 && penalty.banned_until === 0) {
        this.db.prepare('DELETE FROM device_penalties WHERE device_id = ?').run(device.device_id);
      } else {
        this.db
          .prepare(
            `INSERT INTO device_penalties (device_id, flag_count, ban_warning, ban_minutes, banned_until)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(device_id) DO UPDATE SET
               flag_count = excluded.flag_count,
               ban_warning = excluded.ban_warning,
               ban_minutes = excluded.ban_minutes,
               banned_until = excluded.banned_until`,
          )
          .run(device.device_id, penalty.flag_count, penalty.ban_warning, penalty.ban_minutes, penalty.banned_until);
      }
    }
  }

  private writeDevice(deviceId: string, penalty: Penalty): void {
    const prev = this.db.prepare('SELECT * FROM device_penalties WHERE device_id = ?').get(deviceId) as Penalty | undefined;
    const count = Math.max(prev?.flag_count ?? 0, penalty.flag_count);
    const until = Math.max(prev?.banned_until ?? 0, penalty.banned_until);
    const source = until === penalty.banned_until ? penalty : (prev ?? penalty);
    this.db
      .prepare(
        `INSERT INTO device_penalties (device_id, flag_count, ban_warning, ban_minutes, banned_until)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           flag_count = excluded.flag_count,
           ban_warning = excluded.ban_warning,
           ban_minutes = excluded.ban_minutes,
           banned_until = excluded.banned_until`,
      )
      .run(deviceId, count, until === 0 ? 0 : source.ban_warning, until === 0 ? 0 : source.ban_minutes, until);
  }

  private mirrorDevices(accountId: string, penalty?: Penalty): void {
    const account = this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as AccountRow | undefined;
    const source = penalty ?? (account ? this.penaltyOf(account) : EMPTY_PENALTY);
    const devices = this.db.prepare('SELECT device_id FROM account_devices WHERE account_id = ?').all(accountId) as { device_id: string }[];
    for (const device of devices) {
      if (!penalty && source.flag_count === 0 && source.banned_until === 0) {
        this.db.prepare('DELETE FROM device_penalties WHERE device_id = ?').run(device.device_id);
      } else this.writeDevice(device.device_id, source);
    }
  }

  private penaltyOf(account: AccountRow): Penalty {
    return {
      flag_count: account.flag_count,
      ban_warning: account.ban_warning,
      ban_minutes: account.ban_minutes,
      banned_until: account.banned_until,
    };
  }

  private linkDevice(accountId: string, deviceId: string): void {
    this.assertDevice(deviceId);
    this.db.prepare('INSERT OR IGNORE INTO account_devices (device_id, account_id) VALUES (?, ?)').run(deviceId, accountId);
  }

  private assertDevice(deviceId: string): void {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(deviceId)) throw new GameError('This install needs a device id.');
  }

  private cleanEmail(raw: string): string {
    const email = loginEmail(raw);
    if (!validEmail(email)) throw new GameError('Enter a real email address.');
    return email;
  }

  private terms(): string[] {
    return (this.db.prepare('SELECT term FROM speech_terms WHERE enabled = 1').all() as { term: string }[]).map((row) => row.term);
  }

  private assertRate(wrestlerId: string): void {
    const now = this.now();
    const recent = this.db
      .prepare('SELECT created_at FROM posts WHERE author_id = ? AND created_at > ? ORDER BY created_at DESC')
      .all(wrestlerId, now - POST_WINDOW_MS) as { created_at: number }[];
    if (recent.length >= POST_WINDOW_MAX) throw new GameError('That is enough for now. Backstage allows 8 posts every 10 minutes.');
    if (recent[0] && now - recent[0].created_at < POST_GAP_MS) throw new GameError('Give the room a second. You can post again shortly.');
  }

  private assertStake(stake: number): void {
    if (!Number.isInteger(stake) || stake < MIN_STAKE || stake % MIN_STAKE !== 0) {
      throw new GameError(`The stake starts at ${MIN_STAKE} and moves in steps of ${MIN_STAKE}.`);
    }
  }

  private assertTitleChallenge(titleId: TitleId, target: WrestlerRow): void {
    const title = TITLES.find((item) => item.id === titleId);
    if (!title || title.leagueId !== target.league_id) throw new GameError('That belt is not in their league.');
    const holder = this.holder(titleId);
    if (holder && holder.id !== target.id) throw new GameError(`${holder.ring_name} holds that belt.`);
  }

  private reachable(row: WrestlerRow): LeagueId[] {
    const online = (this.db.prepare('SELECT account_id FROM wrestlers WHERE retired = 0 AND league_id = ?').all(row.league_id) as { account_id: string }[])
      .filter((item) => this.isOnline(item.account_id)).length;
    return reachableLeagues(row.league_id, online);
  }

  private account(id: string): AccountRow {
    const row = this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined;
    if (!row) throw new GameError('Sign in again.');
    return row;
  }

  private wrestler(id: string): WrestlerRow | undefined {
    return this.db.prepare('SELECT * FROM wrestlers WHERE id = ?').get(id) as WrestlerRow | undefined;
  }

  private activeRow(accountId: string): WrestlerRow | undefined {
    return this.db.prepare('SELECT * FROM wrestlers WHERE account_id = ? AND retired = 0').get(accountId) as WrestlerRow | undefined;
  }

  private requireActive(accountId: string): WrestlerRow {
    const row = this.activeRow(accountId);
    if (!row) throw new GameError('Create a wrestler first.');
    return row;
  }

  private requireBookable(id: string): WrestlerRow {
    const row = this.wrestler(id);
    if (!row || row.retired) throw new GameError('That wrestler is not on the card.');
    return row;
  }

  private isAdmin(account: AccountRow): boolean {
    const canon = canonicalEmail(account.email);
    return this.opts.adminEmails.some((email) => canonicalEmail(email) === canon);
  }

  private assertAdmin(accountId: string): void {
    if (!this.isAdmin(this.account(accountId))) throw new GameError('Admins only.');
  }

  private isOnline(accountId: string): boolean {
    return (this.online.get(accountId) ?? 0) > 0;
  }

  private holder(titleId: string): WrestlerRow | undefined {
    const row = this.db.prepare('SELECT holder_id FROM titles WHERE id = ?').get(titleId) as { holder_id: string | null } | undefined;
    if (!row?.holder_id) return undefined;
    return this.wrestler(row.holder_id);
  }

  private alignmentOf(wrestlerId: string): Wrestler['alignment'] {
    const votes = this.voteTotals(wrestlerId);
    return alignmentFromVotes(votes.face, votes.heel);
  }

  private voteTotals(wrestlerId: string): { face: number; heel: number } {
    const rows = this.db
      .prepare(`SELECT side, COUNT(*) AS n FROM alignment_votes WHERE target_id = ? GROUP BY side`)
      .all(wrestlerId) as { side: string; n: number }[];
    return {
      face: rows.find((row) => row.side === 'face')?.n ?? 0,
      heel: rows.find((row) => row.side === 'heel')?.n ?? 0,
    };
  }

  private engineOf(row: WrestlerRow): Wrestler {
    const stats = JSON.parse(row.stats_json) as Wrestler['stats'];
    const promo = row.promo_json ? (JSON.parse(row.promo_json) as { buffs?: Wrestler['buffs'] }) : null;
    return {
      id: row.id,
      ringName: row.ring_name,
      nickname: row.nickname,
      alignment: this.alignmentOf(row.id),
      stats: applyStage(stats, row.age),
      signatureMove: row.signature_move,
      finisher: row.finisher,
      strategy: row.strategy,
      buffs: promo?.buffs,
    };
  }

  private clearBuff(wrestlerId: string): void {
    this.db.prepare('UPDATE wrestlers SET promo_json = NULL WHERE id = ?').run(wrestlerId);
  }

  private refreshEnergy<T extends WrestlerRow | undefined>(row: T): T {
    if (!row) return row;
    const next = applyEnergyRegen(row.energy, row.energy_updated_at, this.now());
    if (next.energy !== row.energy || next.energyUpdatedAt !== row.energy_updated_at) {
      this.db.prepare('UPDATE wrestlers SET energy = ?, energy_updated_at = ? WHERE id = ?').run(next.energy, next.energyUpdatedAt, row.id);
      row.energy = next.energy;
      row.energy_updated_at = next.energyUpdatedAt;
    }
    return row;
  }

  private addCash(wrestlerId: string, delta: number): void {
    if (!delta) return;
    this.db.prepare('UPDATE wrestlers SET cash = cash + ? WHERE id = ?').run(delta, wrestlerId);
  }

  private vacateHeld(wrestlerId: string): void {
    this.db.prepare('UPDATE titles SET holder_id = NULL WHERE holder_id = ?').run(wrestlerId);
  }

  private roomFor(wrestlerId: string): Room | undefined {
    const id = this.seat.get(wrestlerId);
    return id ? this.rooms.get(id) : undefined;
  }

  private arm(room: Room): void {
    if (!this.opts.timers) return;
    setTimeout(() => this.resolveRound(room.id), Math.max(0, room.deadline - this.now()));
  }

  private voidLiveMatches(): void {
    const rows = this.db.prepare(`SELECT * FROM matches WHERE status = 'live'`).all() as { id: string; red_id: string; blue_id: string; stake: number }[];
    for (const row of rows) {
      this.addCash(row.red_id, row.stake);
      this.addCash(row.blue_id, row.stake);
      this.db.prepare(`UPDATE matches SET status = 'void' WHERE id = ?`).run(row.id);
    }
  }

  private present(row: WrestlerRow, viewerId: string | null, admin: boolean, today: string): PublicWrestler {
    const votes = this.voteTotals(row.id);
    const used = viewerId
      ? (this.db
          .prepare('SELECT COUNT(*) AS n FROM alignment_votes WHERE voter_id = ? AND target_id = ? AND zone_date = ?')
          .get(viewerId, row.id, today) as { n: number }).n
      : 0;
    const card: PublicWrestler = {
      id: row.id,
      ringName: row.ring_name,
      nickname: row.nickname,
      alignment: alignmentFromVotes(votes.face, votes.heel),
      look: JSON.parse(row.look_json),
      stats: JSON.parse(row.stats_json),
      signatureMove: row.signature_move,
      finisher: row.finisher,
      strategy: row.strategy,
      age: row.age,
      leagueId: row.league_id,
      elo: row.elo,
      fans: row.fans,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      online: this.isOnline(row.account_id),
      retired: row.retired === 1,
      champion: TITLES.some((title) => this.holder(title.id)?.id === row.id),
      votesLeft: !viewerId || viewerId === row.id || row.retired ? null : Math.max(0, VOTES_PER_DAY - used),
    };
    if (admin) {
      card.faceVotes = votes.face;
      card.heelVotes = votes.heel;
    }
    return card;
  }

  private asMe(account: AccountRow, row: WrestlerRow, admin: boolean, today: string): Me {
    const promo = row.promo_json
      ? (JSON.parse(row.promo_json) as { label: string; cheers: number; boos: number })
      : null;
    return {
      ...this.present(row, row.id, admin, today),
      email: account.email,
      cash: row.cash,
      tokens: row.tokens,
      energy: row.energy,
      lastPromoDay: row.last_promo_day,
      promoBuff: promo ? { label: promo.label, cheers: promo.cheers, boos: promo.boos } : null,
      boothOpen: row.last_promo_day !== zoneDate(this.opts.now()),
      isAdmin: admin,
      ban: this.banView(account),
      flagCount: account.flag_count,
    };
  }

  private titleViews(): TitleView[] {
    return TITLES.map((title) => {
      const holder = this.holder(title.id);
      return {
        id: title.id,
        division: title.division,
        belt: title.belt,
        leagueId: title.leagueId,
        holderId: holder?.id ?? null,
        holderName: holder?.ring_name ?? null,
      };
    });
  }

  private bellViews(wrestlerId: string | null, today: string): BellView[] {
    const views: BellView[] = [];
    for (const leagueId of LEAGUE_IDS) {
      for (const slot of BELL_SLOTS) {
        const startsAt = slotStartMs(today, slot.hour);
        const result = this.db
          .prepare('SELECT note FROM bell_results WHERE bell_date = ? AND slot = ? AND league_id = ?')
          .get(today, slot.id, leagueId) as { note: string } | undefined;
        const entered = wrestlerId
          ? Boolean(
              this.db
                .prepare('SELECT 1 AS ok FROM bell_entries WHERE bell_date = ? AND slot = ? AND wrestler_id = ?')
                .get(today, slot.id, wrestlerId),
            )
          : false;
        views.push({
          leagueId,
          slot: slot.id,
          label: slot.label,
          hour: slot.hour,
          startsAt,
          status: result || this.now() >= startsAt ? 'resolved' : 'open',
          entered,
          note: result?.note ?? null,
        });
      }
    }
    return views;
  }

  private tomorrowMorning(today: string): { label: string; startsAt: number } {
    const [year, month, day] = today.split('-').map(Number);
    const next = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
    next.setUTCDate(next.getUTCDate() + 1);
    const date = next.toISOString().slice(0, 10);
    return { label: BELL_SLOTS[0].label, startsAt: slotStartMs(date, BELL_SLOTS[0].hour) };
  }

  private challengeViews(wrestlerId: string): ChallengeView[] {
    const rows = this.db
      .prepare(`SELECT * FROM challenges WHERE status = 'pending' AND (from_id = ? OR to_id = ?)`)
      .all(wrestlerId, wrestlerId) as { id: string; from_id: string; to_id: string; title_id: TitleId | null; stake: number }[];
    return rows.map((row) => {
      const title = TITLES.find((item) => item.id === row.title_id);
      return {
        id: row.id,
        fromId: row.from_id,
        fromName: this.wrestler(row.from_id)?.ring_name ?? 'Unknown',
        toId: row.to_id,
        toName: this.wrestler(row.to_id)?.ring_name ?? 'Unknown',
        titleId: row.title_id,
        titleName: title?.belt ?? null,
        stake: row.stake,
        incoming: row.to_id === wrestlerId,
      };
    });
  }

  private matchView(wrestlerId: string): MatchView | null {
    const room = this.roomFor(wrestlerId);
    if (!room) return null;
    const youAre = room.redId === wrestlerId ? 'red' : 'blue';
    const opponentId = youAre === 'red' ? room.blueId : room.redId;
    const opponent = this.wrestler(opponentId);
    const you = room.snapshot[youAre];
    const them = room.snapshot[youAre === 'red' ? 'blue' : 'red'];
    const latest = room.events[room.events.length - 1];
    return {
      id: room.id,
      opponentName: opponent?.ring_name ?? 'Opponent',
      opponentAlignment: opponent ? this.alignmentOf(opponent.id) : 'neutral',
      opponentChampion: opponent ? TITLES.some((title) => this.holder(title.id)?.id === opponent.id) : false,
      youAre,
      stake: room.stake,
      titleName: TITLES.find((title) => title.id === room.titleId)?.belt ?? null,
      phase: room.phase,
      round: room.round,
      deadline: room.deadline,
      yourPick: room.picks[youAre] ?? null,
      events: room.events.map((event) => ({
        index: event.index,
        text: event.text,
        type: event.type,
        bigSpot: event.bigSpot,
        attackerId: event.attackerId,
        defenderId: event.defenderId,
        attackerHealth: event.attackerHealth,
        defenderHealth: event.defenderHealth,
        attackerMomentum: event.attackerMomentum,
        defenderMomentum: event.defenderMomentum,
      })),
      yourHealth: latest ? (latest.attackerId === wrestlerId ? latest.attackerHealth : latest.defenderHealth) : you.health,
      yourMomentum: latest ? (latest.attackerId === wrestlerId ? latest.attackerMomentum : latest.defenderMomentum) : you.momentum,
      theirHealth: latest ? (latest.attackerId === opponentId ? latest.attackerHealth : latest.defenderHealth) : them.health,
      theirMomentum: latest ? (latest.attackerId === opponentId ? latest.attackerMomentum : latest.defenderMomentum) : them.momentum,
      result:
        room.phase === 'done'
          ? {
              outcome: room.snapshot.method === 'time_limit_draw' ? 'draw' : room.snapshot.winnerId === wrestlerId ? 'win' : 'loss',
              cash: room.nets[wrestlerId] ?? 0,
              summary: room.summary,
            }
          : null,
    };
  }

  private feed(viewerId: string, _admin: boolean): FeedPost[] {
    const rows = this.db
      .prepare(`SELECT * FROM posts WHERE deleted = 0 ORDER BY created_at DESC LIMIT 40`)
      .all() as {
      id: string;
      kind: 'talk' | 'flex' | 'promo';
      author_id: string;
      body: string;
      flex_label: string | null;
      flex_detail: string | null;
      target_id: string | null;
      cheers: number;
      boos: number;
      created_at: number;
    }[];
    return rows.reverse().map((row) => {
      const author = this.wrestler(row.author_id);
      const vote = this.db.prepare('SELECT side FROM promo_votes WHERE post_id = ? AND voter_id = ?').get(row.id, viewerId) as
        | { side: 'cheer' | 'boo' }
        | undefined;
      return {
        id: row.id,
        kind: row.kind,
        authorId: row.author_id,
        authorName: author?.ring_name ?? 'Retired',
        alignment: author ? this.alignmentOf(author.id) : 'neutral',
        champion: author ? TITLES.some((title) => this.holder(title.id)?.id === author.id) : false,
        body: row.body,
        flexLabel: row.flex_label,
        flexDetail: row.flex_detail,
        targetId: row.target_id,
        targetName: row.target_id ? (this.wrestler(row.target_id)?.ring_name ?? null) : null,
        cheers: row.cheers,
        boos: row.boos,
        yourVote: vote?.side ?? null,
        createdAt: row.created_at,
      };
    });
  }

  private news(text: string): void {
    this.db.prepare('INSERT INTO news (text, created_at) VALUES (?, ?)').run(text, this.now());
  }

  private meta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  private setMeta(key: string, value: string): void {
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }
}
