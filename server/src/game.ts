import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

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
import { maxedStats, validateDraft, type WrestlerDraft } from '../../src/game/creation.ts';
import { GM_RESERVED, isReservedGmName } from '../../src/game/names.ts';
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
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { RewardOffer, SponsorAdmin, SponsorCard } from '../../shared/protocol.ts';
import { planBell } from './bells.ts';
import { fetchGoogleSsvKeys, verifyAdmobQuery, type SsvKey } from './ssv.ts';
import { canonicalEmail, loginEmail, validEmail } from './email.ts';
import { createMailer, type Mailer } from './mail.ts';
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
  pending_coins: number;
  email_verified: number;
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
  coin_accrued_at: number | null;
  retired: number;
  retired_on: string | null;
  created_at: number;
}

interface SponsorAdminRow {
  id: string;
  name: string;
  logo_url: string | null;
  link_url: string | null;
  slot: string;
  title_id: string | null;
  label: string | null;
  media_url: string | null;
  media_kind: string | null;
  enabled: number;
  impressions: number;
  clicks: number;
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
  pickMap: Record<string, Strategy>;
  tag: { redTeam: string; blueTeam: string; redB: string; blueB: string; redLegal: string; blueLegal: string } | null;
  missed: string[];
  nets: Record<string, number>;
  summary: string;
}

const EMPTY_PENALTY: Penalty = { flag_count: 0, ban_warning: 0, ban_minutes: 0, banned_until: 0 };
const CHAMPION_STAKE = 150;
const HOUR_MS = 60 * 60 * 1000;
const OFFLINE_CAP_MS = 24 * HOUR_MS;
const SPONSOR_WATCH_MS = 15_000;
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_GAP_MS = 60 * 1000;
const SENDS_PER_HOUR = 5;
const IP_SENDS_PER_HOUR = 8;
const MAX_CODE_ATTEMPTS = 5;

export class Game {
  ssvKeys: SsvKey[] | null = null;
  readonly online = new Map<string, number>();
  private readonly queue = new Map<string, number>();
  private readonly rooms = new Map<string, Room>();
  private readonly seat = new Map<string, string>();
  onChange: (() => void) | null = null;
  private mailer: Mailer | null = null;
  readonly capturedCodes = new Map<string, string>();

  constructor(
    readonly db: Database.Database,
    private readonly opts: { adminEmails: string[]; now: () => Date; timers: boolean; mailer?: Mailer; captureCodes?: boolean },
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

  register(rawEmail: string, password: string, deviceId: string, ip = 'local'): { token: string } {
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
    this.issueCode(this.account(id), ip, false);
    return { token };
  }

  login(rawEmail: string, password: string, deviceId: string, ip = 'local'): { token: string } {
    const canonical = canonicalEmail(this.cleanEmail(rawEmail));
    this.assertDevice(deviceId);
    const account = this.db.prepare('SELECT * FROM accounts WHERE canonical_email = ?').get(canonical) as AccountRow | undefined;
    if (!account || !verifyPassword(password, account.password_hash)) throw new GameError('Email or password is wrong.');
    this.linkDevice(account.id, deviceId);
    const token = newId('tok');
    this.db.prepare('INSERT INTO sessions (token, account_id, created_at) VALUES (?, ?, ?)').run(token, account.id, this.now());
    if (!account.email_verified) this.issueCode(account, ip, false);
    return { token };
  }

  emailVerified(accountId: string): boolean {
    return this.account(accountId).email_verified === 1;
  }

  verifyEmail(accountId: string, rawCode: string): void {
    const account = this.account(accountId);
    if (account.email_verified) return;
    const code = rawCode.trim();
    if (!/^\d{6}$/.test(code)) throw new GameError('Enter the 6-digit code.');
    const row = this.db.prepare('SELECT code_hash, expires_at, attempts FROM email_codes WHERE account_id = ?').get(accountId) as
      | { code_hash: string; expires_at: number; attempts: number }
      | undefined;
    if (!row || row.expires_at <= this.now()) throw new GameError('That code has expired. Ask for a new one.');
    if (row.attempts >= MAX_CODE_ATTEMPTS) throw new GameError('Too many tries. Ask for a new code.');
    const actual = createHash('sha256').update(`${accountId}:${code}`).digest();
    const expected = Buffer.from(row.code_hash, 'hex');
    const matches = expected.length === actual.length && timingSafeEqual(expected, actual);
    if (!matches) {
      const attempts = row.attempts + 1;
      this.db.prepare('UPDATE email_codes SET attempts = ? WHERE account_id = ?').run(attempts, accountId);
      if (attempts >= MAX_CODE_ATTEMPTS) throw new GameError('Too many tries. Ask for a new code.');
      throw new GameError('That code is wrong.');
    }
    this.db.prepare('UPDATE accounts SET email_verified = 1 WHERE id = ?').run(accountId);
    this.db.prepare('DELETE FROM email_codes WHERE account_id = ?').run(accountId);
    this.notify();
  }

  resendVerification(accountId: string, ip = 'local'): void {
    const account = this.account(accountId);
    if (account.email_verified) return;
    this.issueCode(account, ip, true);
  }

  changeEmail(accountId: string, rawEmail: string, ip = 'local'): void {
    const account = this.account(accountId);
    if (account.email_verified) throw new GameError('This email is already verified.');
    const email = this.cleanEmail(rawEmail);
    const canonical = canonicalEmail(email);
    this.screenLoose(canonical, '', 'email', email);
    const taken = this.db.prepare('SELECT id FROM accounts WHERE canonical_email = ? AND id != ?').get(canonical, accountId);
    if (taken) throw new GameError('That email is already registered. Sign in instead.');
    const penalty = this.mergedPenalty(canonical, '');
    this.db
      .prepare(
        `UPDATE accounts SET email = ?, canonical_email = ?, flag_count = ?, ban_warning = ?, ban_minutes = ?, banned_until = ? WHERE id = ?`,
      )
      .run(
        email,
        canonical,
        Math.max(account.flag_count, penalty.flag_count),
        Math.max(account.ban_warning, penalty.ban_warning),
        Math.max(account.ban_minutes, penalty.ban_minutes),
        Math.max(account.banned_until, penalty.banned_until),
        accountId,
      );
    this.db.prepare('DELETE FROM email_codes WHERE account_id = ?').run(accountId);
    this.issueCode(this.account(accountId), ip, true);
    this.notify();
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
    if (!account.email_verified) throw new GameError('Verify your email first.');
    if (this.activeRow(accountId)) throw new GameError('This account already has a wrestler. Retire them first.');
    const gate = validateDraft(draft);
    if (!gate.ok) throw new GameError(gate.errors[0] ?? 'That wrestler is not bookable.');
    if ([gate.ringName, gate.nickname, gate.signatureMove, gate.finisher].some(isReservedGmName)) {
      throw new GameError(GM_RESERVED);
    }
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
        START_CASH + (account.pending_coins ?? 0),
        now,
        now,
      );
    this.db.prepare('UPDATE accounts SET pending_coins = 0 WHERE id = ?').run(accountId);
    this.db.prepare('UPDATE wrestlers SET coin_accrued_at = ? WHERE id = ?').run(now, id);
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
    const minimum = this.stakeFloor(target.id);
    this.assertStake(stake, minimum);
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
      if (other.cash < stake || stake < this.stakeFloor(other.id) || stake < this.stakeFloor(row.id)) continue;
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
    const title = TITLES.find((item) => item.leagueId === row.league_id && !item.id.startsWith('tag-'));
    const floor = title && this.holder(title.id) ? CHAMPION_STAKE : MIN_STAKE;
    const check = canAfford(row.cash, floor);
    if (!check.ok) throw new GameError(check.message);
    this.addCash(row.id, -floor);
    this.db
      .prepare('INSERT INTO bell_entries (bell_date, slot, wrestler_id, stake) VALUES (?, ?, ?, ?)')
      .run(today, slot, row.id, floor);
    this.notify();
  }

  pick(accountId: string, strategy: Strategy, tag = false): void {
    const row = this.requireActive(accountId);
    const room = this.roomFor(row.id);
    if (!room || room.phase !== 'picking') throw new GameError('There is no strategy to lock.');
    if (!['aggressive_brawl', 'technical_counter', 'high_risk_flyer'].includes(strategy)) {
      throw new GameError('Pick a strategy.');
    }
    if (room.tag) {
      room.pickMap[row.id] = strategy;
      if (tag) room.pickMap[`${row.id}:tag`] = strategy;
      const ids = [room.redId, room.tag.redB, room.blueId, room.tag.blueB];
      if (ids.every((id) => room.pickMap[id])) this.resolveRound(room.id);
      else this.notify();
      return;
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
      if (room.tag) {
        for (const id of [room.redId, room.tag.redB, room.blueId, room.tag.blueB]) room.pickMap[id] = 'aggressive_brawl';
      }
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
    this.accrue(accountId);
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
      me: meRow && account.email_verified ? this.asMe(account, meRow, admin, today) : null,
      email: account.email,
      emailVerified: account.email_verified === 1,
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
      rewards: this.rewardOffer(accountId),
      banner: this.cardFor('banner'),
      presentedBy: this.cardFor('presented')?.name ?? null,
      tag: this.tagCard(meRow?.id),
      tagInvites: meRow ? this.tagInvites(meRow.id) : [],
    };
  }

  runTick(): boolean {
    const today = zoneDate(this.opts.now());
    let changed = this.catchUp(today);
    if (this.resolveBells(today)) changed = true;
    if (this.resolveTagBells(today)) changed = true;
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
      pickMap: {},
      tag: null,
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
    if (room.tag) {
      this.resolveTagRound(room);
      return;
    }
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

  private assertStake(stake: number, minimum = MIN_STAKE): void {
    if (!Number.isInteger(stake) || stake < minimum || stake % MIN_STAKE !== 0) {
      throw new GameError(`The stake starts at ${minimum} and moves in steps of ${MIN_STAKE}.`);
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

  /** Set every stat on the named active wrestler, or every active wrestler on an account email, to the stat cap. */
  maxStats(adminAccountId: string, target: { wrestlerId?: string; email?: string }): number {
    this.assertAdmin(adminAccountId);
    const ids = this.activeStatTargets(target);
    const stats = JSON.stringify(maxedStats());
    const update = this.db.prepare('UPDATE wrestlers SET stats_json = ? WHERE id = ?');
    for (const id of ids) update.run(stats, id);
    this.notify();
    return ids.length;
  }

  private activeStatTargets(target: { wrestlerId?: string; email?: string }): string[] {
    if (target.wrestlerId) {
      const row = this.wrestler(target.wrestlerId);
      if (!row || row.retired) throw new GameError('That wrestler is not active.');
      return [row.id];
    }
    const email = target.email?.trim();
    if (!email) throw new GameError('Name the wrestler or the account.');
    const account = this.db.prepare('SELECT id FROM accounts WHERE canonical_email = ? OR email = ?').get(canonicalEmail(email), loginEmail(email)) as
      | { id: string }
      | undefined;
    if (!account) throw new GameError('No account for that email.');
    const rows = this.db.prepare('SELECT id FROM wrestlers WHERE account_id = ? AND retired = 0').all(account.id) as { id: string }[];
    if (rows.length === 0) throw new GameError('No active wrestler on that account.');
    return rows.map((row) => row.id);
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
      champion: this.isChampion(row.id),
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
      coinRate: this.coinRate(row.id),
      accountId: account.id,
    };
  }

  private titleViews(): TitleView[] {
    return TITLES.map((title) => {
      const held = this.holderRef(title.id);
      const holder = held ? this.wrestler(held) : undefined;
      const team = held ? this.teamById(held) : undefined;
      const sponsor = this.cardFor('title', title.id);
      return {
        id: title.id,
        division: title.division,
        belt: sponsor?.label || title.belt,
        leagueId: title.leagueId,
        holderId: holder?.id ?? team?.id ?? null,
        holderName: holder?.ring_name ?? team?.name ?? null,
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
    const youAre = room.tag
      ? wrestlerId === room.redId || wrestlerId === room.tag.redB
        ? 'red'
        : 'blue'
      : room.redId === wrestlerId
        ? 'red'
        : 'blue';
    const opponentId = youAre === 'red' ? room.blueId : room.redId;
    const partnerId = room.tag ? (youAre === 'red' ? (wrestlerId === room.redId ? room.tag.redB : room.redId) : wrestlerId === room.blueId ? room.tag.blueB : room.blueId) : null;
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
      partnerName: partnerId ? (this.wrestler(partnerId)?.ring_name ?? null) : null,
      phase: room.phase,
      round: room.round,
      deadline: room.deadline,
      yourPick: room.tag ? (room.pickMap[wrestlerId] ?? null) : (room.picks[youAre] ?? null),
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

  private resolveTagRound(room: Room): void {
    const tag = room.tag;
    if (!tag) return;
    if (room.round % 2 === 0) {
      this.swapLegal(room, 'red');
      this.swapLegal(room, 'blue');
    }
    if (room.pickMap[`${tag.redLegal}:tag`]) this.swapLegal(room, 'red');
    if (room.pickMap[`${tag.blueLegal}:tag`]) this.swapLegal(room, 'blue');
    const played = playLiveRound(
      room.snapshot,
      room.pickMap[tag.redLegal] ?? MISSED_STRATEGY,
      room.pickMap[tag.blueLegal] ?? MISSED_STRATEGY,
    );
    room.snapshot = played.snapshot;
    room.events.push(...played.events);
    room.pickMap = {};
    if (played.snapshot.finished) this.finishTagRoom(room);
    else {
      room.round += 1;
      room.deadline = this.now() + ROUND_MS;
      this.arm(room);
    }
    this.notify();
  }

  private swapLegal(room: Room, side: 'red' | 'blue'): void {
    const tag = room.tag;
    if (!tag) return;
    const current = side === 'red' ? tag.redLegal : tag.blueLegal;
    const nextId = side === 'red' ? (current === room.redId ? tag.redB : room.redId) : current === room.blueId ? tag.blueB : room.blueId;
    const row = this.wrestler(nextId);
    if (!row) return;
    const engine = this.engineOf(row);
    const dummy: Wrestler = { ...engine, id: 'ringlox-legal-dummy', ringName: 'Dummy', nickname: 'Dummy' };
    const probe = openLiveMatch(engine, dummy, 1);
    room.snapshot[side] = probe.snapshot.red;
    if (side === 'red') tag.redLegal = nextId;
    else tag.blueLegal = nextId;
  }

  private finishTagRoom(room: Room): void {
    const tag = room.tag;
    if (!tag) return;
    room.phase = 'done';
    const draw = room.snapshot.method === 'time_limit_draw';
    const winner = room.snapshot.winnerId;
    const redIds = [room.redId, tag.redB];
    const blueIds = [room.blueId, tag.blueB];
    const redWon = Boolean(winner && redIds.includes(winner));
    const blueWon = Boolean(winner && blueIds.includes(winner));
    const reds = redIds.map((id) => this.wrestler(id)).filter((row): row is WrestlerRow => Boolean(row));
    const blues = blueIds.map((id) => this.wrestler(id)).filter((row): row is WrestlerRow => Boolean(row));
    for (const row of reds) {
      const other = blues[0];
      if (!other) continue;
      const next = nextElo(row.elo, other.elo, draw ? 0.5 : redWon ? 1 : 0);
      this.pay(room, row, other, next, 0, draw, draw ? null : redWon ? row.id : other.id);
    }
    for (const row of blues) {
      const other = reds[0];
      if (!other) continue;
      const next = nextElo(row.elo, other.elo, draw ? 0.5 : blueWon ? 1 : 0);
      this.pay(room, row, other, next, 0, draw, draw ? null : blueWon ? row.id : other.id);
    }
    if (draw) {
      this.bumpTeam(tag.redTeam, 'draw');
      this.bumpTeam(tag.blueTeam, 'draw');
    } else if (redWon) {
      this.bumpTeam(tag.redTeam, 'win');
      this.bumpTeam(tag.blueTeam, 'loss');
      if (room.titleId) this.db.prepare('UPDATE titles SET holder_id = ? WHERE id = ?').run(tag.redTeam, room.titleId);
    } else if (blueWon) {
      this.bumpTeam(tag.blueTeam, 'win');
      this.bumpTeam(tag.redTeam, 'loss');
      if (room.titleId) this.db.prepare('UPDATE titles SET holder_id = ? WHERE id = ?').run(tag.blueTeam, room.titleId);
    }
    this.db.prepare(`UPDATE matches SET status = 'done' WHERE id = ?`).run(room.id);
    const redName = this.teamById(tag.redTeam)?.name ?? 'Red';
    const blueName = this.teamById(tag.blueTeam)?.name ?? 'Blue';
    room.summary = draw ? `${redName} and ${blueName} wrestle to a draw.` : `${redWon ? redName : blueName} win the tag match.`;
    this.news(room.summary);
  }

  stakeFloor(wrestlerId: string): number {
    return this.isChampion(wrestlerId) ? CHAMPION_STAKE : MIN_STAKE;
  }

  private isChampion(wrestlerId: string): boolean {
    const team = this.teamOf(wrestlerId);
    return TITLES.some((title) => {
      const held = this.holderRef(title.id);
      return held === wrestlerId || Boolean(team && held === team.id);
    });
  }

  private coinRate(wrestlerId: string): number {
    return this.isChampion(wrestlerId) ? 6 : 2;
  }

  private holderRef(titleId: string): string | null {
    const row = this.db.prepare('SELECT holder_id FROM titles WHERE id = ?').get(titleId) as { holder_id: string | null } | undefined;
    return row?.holder_id ?? null;
  }

  private accrue(accountId: string): void {
    const row = this.activeRow(accountId);
    if (!row) return;
    if (!row.coin_accrued_at) {
      this.db.prepare('UPDATE wrestlers SET coin_accrued_at = ? WHERE id = ?').run(this.now(), row.id);
      return;
    }
    const elapsed = Math.min(Math.max(0, this.now() - row.coin_accrued_at), OFFLINE_CAP_MS);
    const hours = Math.floor(elapsed / HOUR_MS);
    if (hours <= 0) return;
    const champion = this.isChampion(row.id);
    const requested = hours * this.coinRate(row.id);
    if (champion) this.addCash(row.id, requested);
    else this.grantFree(row.id, requested);
    this.db.prepare('UPDATE wrestlers SET coin_accrued_at = ? WHERE id = ?').run(this.now() - (elapsed % HOUR_MS), row.id);
  }

  /** Free coins stop at the cap. Returns what was actually added. Champions do not use this for hourly pay. */
  private grantFree(wrestlerId: string, requested: number): number {
    const row = this.wrestler(wrestlerId);
    if (!row || requested <= 0) return 0;
    const room = Math.max(0, this.freeCap() - row.cash);
    const grant = Math.min(requested, room);
    if (grant > 0) this.addCash(wrestlerId, grant);
    return grant;
  }

  freeCap(): number {
    const value = Number(this.meta('free_coin_cap') ?? 300);
    return Number.isInteger(value) && value > 0 ? value : 300;
  }

  /** Purchased coins ignore the free-coin cap. A store receipt check should call this later. */
  grantPurchasedCoins(accountId: string, amount: number): void {
    if (!Number.isInteger(amount) || amount < 1) throw new GameError('Purchase amount has to be a whole number of coins.');
    const wrestler = this.activeRow(accountId);
    if (wrestler) this.addCash(wrestler.id, amount);
    else this.db.prepare('UPDATE accounts SET pending_coins = pending_coins + ? WHERE id = ?').run(amount, accountId);
    this.notify();
  }

  rewardOffer(accountId: string): RewardOffer {
    const today = zoneDate(this.opts.now());
    const used = (this.db.prepare('SELECT COUNT(*) AS n FROM ad_rewards WHERE account_id = ? AND zone_date = ?').get(accountId, today) as { n: number }).n;
    const cap = this.rewardCap();
    const sponsor = this.sponsorRow('rewarded');
    const wrestler = this.activeRow(accountId);
    const freeCap = this.freeCap();
    return {
      reward: this.rewardAmount(),
      cap,
      remaining: Math.max(0, cap - used),
      freeCap,
      freeCapped: Boolean(wrestler && !this.isChampion(wrestler.id) && wrestler.cash >= freeCap),
      mode: sponsor ? 'sponsor' : 'admob',
      sponsor: sponsor ? this.sponsorCard(sponsor) : null,
    };
  }

  rewardAmount(): number {
    const value = Number(this.meta('reward_coins') ?? 5);
    return Number.isInteger(value) && value > 0 ? value : 5;
  }

  rewardCap(): number {
    const value = Number(this.meta('reward_daily_cap') ?? 5);
    return Number.isInteger(value) && value > 0 ? value : 5;
  }

  setRewardSettings(accountId: string, coins: number, cap: number, freeCap = this.freeCap()): void {
    this.assertAdmin(accountId);
    if (!Number.isInteger(coins) || coins < 1 || coins > 1000) throw new GameError('Reward coins must be from 1 to 1000.');
    if (!Number.isInteger(cap) || cap < 1 || cap > 50) throw new GameError('The daily cap must be from 1 to 50.');
    if (!Number.isInteger(freeCap) || freeCap < 50 || freeCap > 100000) throw new GameError('The free coin cap must be at least 50.');
    this.setMeta('reward_coins', String(coins));
    this.setMeta('reward_daily_cap', String(cap));
    this.setMeta('free_coin_cap', String(freeCap));
    this.notify();
  }

  creditCoins(accountId: string, transactionId: string, source: string): { credited: boolean; reason: string } {
    if (!this.db.prepare('SELECT id FROM accounts WHERE id = ?').get(accountId)) return { credited: false, reason: 'missing' };
    const today = zoneDate(this.opts.now());
    try {
      const result = this.db.transaction(() => {
        const existing = this.db.prepare('SELECT transaction_id FROM ad_rewards WHERE transaction_id = ?').get(transactionId);
        if (existing) return { credited: false, reason: 'duplicate' };
        const used = (this.db.prepare('SELECT COUNT(*) AS n FROM ad_rewards WHERE account_id = ? AND zone_date = ?').get(accountId, today) as { n: number }).n;
        if (used >= this.rewardCap()) return { credited: false, reason: 'cap' };
        const amount = this.rewardAmount();
        const wrestler = this.activeRow(accountId);
        this.db
          .prepare('INSERT INTO ad_rewards (transaction_id, account_id, amount, source, zone_date, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(transactionId, accountId, amount, source, today, this.now());
        if (wrestler) this.addCash(wrestler.id, amount);
        else this.db.prepare('UPDATE accounts SET pending_coins = pending_coins + ? WHERE id = ?').run(amount, accountId);
        return { credited: true, reason: 'ok' };
      })();
      if (result.credited) this.notify();
      return result;
    } catch {
      return { credited: false, reason: 'duplicate' };
    }
  }

  async applySsv(rawQuery: string): Promise<{ status: number; credited: boolean; reason: string }> {
    const keys = this.ssvKeys ?? (await fetchGoogleSsvKeys().catch(() => [] as SsvKey[]));
    const verified = verifyAdmobQuery(rawQuery, keys);
    if (!verified.ok) return { status: 400, credited: false, reason: verified.reason };
    const result = this.creditCoins(verified.userId, `admob:${verified.transactionId}`, 'admob');
    return { status: 200, credited: result.credited, reason: result.reason };
  }

  private sponsorRow(slot: string, titleId?: string): SponsorAdminRow | undefined {
    if (titleId) {
      return this.db
        .prepare(`SELECT * FROM sponsors WHERE slot = 'title' AND enabled = 1 AND title_id = ? ORDER BY created_at DESC LIMIT 1`)
        .get(titleId) as SponsorAdminRow | undefined;
    }
    return this.db
      .prepare('SELECT * FROM sponsors WHERE slot = ? AND enabled = 1 ORDER BY created_at DESC LIMIT 1')
      .get(slot) as SponsorAdminRow | undefined;
  }

  private sponsorCard(row: SponsorAdminRow): SponsorCard {
    return {
      id: row.id,
      name: row.name,
      logoUrl: row.logo_url,
      linkUrl: row.link_url,
      label: row.label,
      mediaUrl: row.media_url,
      mediaKind: row.media_kind === 'video' || row.media_kind === 'image' ? row.media_kind : null,
    };
  }

  private cardFor(slot: 'banner' | 'presented' | 'rewarded' | 'title', titleId?: string): SponsorCard | null {
    const row = this.sponsorRow(slot, titleId);
    return row ? this.sponsorCard(row) : null;
  }

  saveSponsor(accountId: string, input: {
    id?: string;
    name: string;
    logoUrl?: string | null;
    linkUrl?: string | null;
    slot: 'title' | 'banner' | 'presented' | 'rewarded';
    titleId?: string | null;
    label?: string | null;
    mediaUrl?: string | null;
    mediaKind?: 'image' | 'video' | null;
    enabled?: boolean;
    logoData?: string | null;
  }): string {
    this.assertAdmin(accountId);
    const name = input.name.trim();
    if (name.length < 2 || name.length > 40) throw new GameError('Sponsor name needs 2 to 40 characters.');
    this.screen(this.account(accountId), 'sponsor', name);
    if (!['title', 'banner', 'presented', 'rewarded'].includes(input.slot)) throw new GameError('Unknown sponsor slot.');
    let logoUrl = input.logoUrl ?? null;
    if (input.logoData) logoUrl = this.writeUpload(input.logoData, newId('logo'));
    const id = input.id || newId('spon');
    if (input.enabled) {
      this.db.prepare('UPDATE sponsors SET enabled = 0 WHERE slot = ? AND (? IS NULL OR title_id = ?)').run(input.slot, input.titleId ?? null, input.titleId ?? null);
    }
    this.db
      .prepare(
        `INSERT INTO sponsors (id, name, logo_url, link_url, slot, title_id, label, media_url, media_kind, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name, logo_url = excluded.logo_url, link_url = excluded.link_url, slot = excluded.slot,
           title_id = excluded.title_id, label = excluded.label, media_url = excluded.media_url, media_kind = excluded.media_kind,
           enabled = excluded.enabled`,
      )
      .run(id, name, logoUrl, input.linkUrl ?? null, input.slot, input.titleId ?? null, input.label ?? null, input.mediaUrl ?? null, input.mediaKind ?? null, input.enabled ? 1 : 0, this.now());
    this.notify();
    return id;
  }

  setSponsorEnabled(accountId: string, sponsorId: string, enabled: boolean): void {
    this.assertAdmin(accountId);
    const row = this.db.prepare('SELECT * FROM sponsors WHERE id = ?').get(sponsorId) as SponsorAdminRow | undefined;
    if (!row) throw new GameError('That sponsor is gone.');
    if (enabled) {
      this.db
        .prepare(`UPDATE sponsors SET enabled = 0 WHERE slot = ? AND id != ? AND COALESCE(title_id, '') = COALESCE(?, '')`)
        .run(row.slot, sponsorId, row.title_id);
    }
    this.db.prepare('UPDATE sponsors SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, sponsorId);
    this.notify();
  }

  sponsorAdminList(accountId: string): SponsorAdmin[] {
    this.assertAdmin(accountId);
    return (this.db.prepare('SELECT * FROM sponsors ORDER BY created_at DESC').all() as SponsorAdminRow[]).map((row) => ({
      ...this.sponsorCard(row),
      slot: row.slot as SponsorAdmin['slot'],
      titleId: row.title_id,
      enabled: row.enabled === 1,
      impressions: row.impressions,
      clicks: row.clicks,
    }));
  }

  recordSponsor(accountId: string, sponsorId: string, kind: 'impression' | 'click'): void {
    this.requireActive(accountId);
    const today = zoneDate(this.opts.now());
    const inserted = this.db
      .prepare('INSERT OR IGNORE INTO sponsor_events (sponsor_id, account_id, kind, zone_date) VALUES (?, ?, ?, ?)')
      .run(sponsorId, accountId, kind, today);
    if (inserted.changes > 0) {
      const column = kind === 'click' ? 'clicks' : 'impressions';
      this.db.prepare(`UPDATE sponsors SET ${column} = ${column} + 1 WHERE id = ?`).run(sponsorId);
    }
  }

  startSponsorReward(accountId: string): { token: string; seconds: number } {
    const sponsor = this.sponsorRow('rewarded');
    if (!sponsor) throw new GameError('No sponsor is in the rewarded slot.');
    if (this.rewardOffer(accountId).remaining <= 0) throw new GameError('Daily coin limit reached.');
    const token = newId('watch');
    this.db.prepare('INSERT INTO sponsor_watches (token, account_id, sponsor_id, created_at, redeemed) VALUES (?, ?, ?, ?, 0)').run(token, accountId, sponsor.id, this.now());
    return { token, seconds: SPONSOR_WATCH_MS / 1000 };
  }

  completeSponsorReward(accountId: string, token: string): { credited: boolean; reason: string } {
    const row = this.db.prepare('SELECT * FROM sponsor_watches WHERE token = ?').get(token) as
      | { token: string; account_id: string; created_at: number; redeemed: number }
      | undefined;
    if (!row || row.account_id !== accountId || row.redeemed) throw new GameError('That reward is no longer available.');
    if (this.now() - row.created_at < SPONSOR_WATCH_MS) throw new GameError('Stay with the sponsor a moment longer.');
    const result = this.creditCoins(accountId, `sponsor:${token}`, 'sponsor');
    this.db.prepare('UPDATE sponsor_watches SET redeemed = 1 WHERE token = ?').run(token);
    return result;
  }

  private writeUpload(data: string, name: string): string {
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!match) throw new GameError('Upload a png, jpeg, or webp image.');
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 1_500_000) throw new GameError('That image is too large.');
    const dir = join(process.cwd(), 'data', 'uploads');
    mkdirSync(dir, { recursive: true });
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const file = `${name}.${ext}`;
    writeFileSync(join(dir, file), buffer);
    return `/sponsors/media/${file}`;
  }

  inviteTag(accountId: string, targetId: string, name: string): void {
    const row = this.requireActive(accountId);
    const target = this.requireBookable(targetId);
    if (row.league_id !== target.league_id) throw new GameError('Tag partners have to share a league.');
    if (this.teamOf(row.id) || this.teamOf(target.id)) throw new GameError('One of you is already on a team.');
    if (isReservedGmName(name)) throw new GameError(GM_RESERVED);
    const teamName = name.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9' .]{2,28}$/.test(teamName)) throw new GameError('Team name needs 3 to 28 letters.');
    this.screen(this.account(accountId), 'team', teamName);
    this.db.prepare(`UPDATE tag_invites SET status = 'cancelled' WHERE from_id = ? AND status = 'pending'`).run(row.id);
    this.db
      .prepare(`INSERT INTO tag_invites (id, from_id, to_id, name, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`)
      .run(newId('inv'), row.id, target.id, teamName, this.now());
    this.notify();
  }

  respondTag(accountId: string, inviteId: string, accept: boolean): void {
    const row = this.requireActive(accountId);
    const invite = this.db.prepare('SELECT * FROM tag_invites WHERE id = ?').get(inviteId) as
      | { id: string; from_id: string; to_id: string; name: string; status: string }
      | undefined;
    if (!invite || invite.status !== 'pending' || invite.to_id !== row.id) throw new GameError('That invite is gone.');
    if (!accept) {
      this.db.prepare(`UPDATE tag_invites SET status = 'declined' WHERE id = ?`).run(inviteId);
      this.notify();
      return;
    }
    if (this.teamOf(row.id) || this.teamOf(invite.from_id)) throw new GameError('One of you is already on a team.');
    const from = this.wrestler(invite.from_id);
    if (!from) throw new GameError('That wrestler is not on the card.');
    const teamId = newId('team');
    this.db.prepare('INSERT INTO tag_teams (id, name, league_id, created_at) VALUES (?, ?, ?, ?)').run(teamId, invite.name, from.league_id, this.now());
    this.db.prepare('INSERT INTO tag_members (team_id, wrestler_id) VALUES (?, ?)').run(teamId, from.id);
    this.db.prepare('INSERT INTO tag_members (team_id, wrestler_id) VALUES (?, ?)').run(teamId, row.id);
    this.db.prepare(`UPDATE tag_invites SET status = 'accepted' WHERE id = ?`).run(inviteId);
    this.news(`${invite.name} is a new tag team.`);
    this.notify();
  }

  leaveTag(accountId: string): void {
    const row = this.requireActive(accountId);
    const team = this.teamOf(row.id);
    if (!team) throw new GameError('You are not on a tag team.');
    this.disband(team.id);
    this.notify();
  }

  challengeTag(accountId: string, targetTeamId: string, stake: number, titleId: TitleId | null): void {
    const row = this.requireActive(accountId);
    const mine = this.teamOf(row.id);
    const theirs = this.teamById(targetTeamId);
    if (!mine || !theirs || mine.id === theirs.id || theirs.disbanded) throw new GameError('Pick another tag team.');
    const foes = this.members(theirs.id);
    const floor = foes.some((member) => this.isChampion(member.id)) ? CHAMPION_STAKE : MIN_STAKE;
    this.assertStake(stake, floor);
    for (const member of [...this.members(mine.id), ...foes]) {
      if (!this.isOnline(member.account_id)) throw new GameError('All four wrestlers have to be online.');
      if (member.cash < stake) throw new GameError(`Each partner needs ${stake} coins on the table.`);
    }
    this.db
      .prepare(`INSERT INTO tag_challenges (id, from_team, to_team, title_id, stake, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)`)
      .run(newId('tch'), mine.id, theirs.id, titleId, stake, this.now());
    this.notify();
  }

  respondTagMatch(accountId: string, challengeId: string, accept: boolean): void {
    const row = this.requireActive(accountId);
    const challenge = this.db.prepare('SELECT * FROM tag_challenges WHERE id = ?').get(challengeId) as
      | { id: string; from_team: string; to_team: string; title_id: TitleId | null; stake: number; status: string }
      | undefined;
    const mine = this.teamOf(row.id);
    if (!challenge || challenge.status !== 'pending' || !mine || mine.id !== challenge.to_team) throw new GameError('That tag challenge is gone.');
    if (!accept) {
      this.db.prepare(`UPDATE tag_challenges SET status = 'declined' WHERE id = ?`).run(challengeId);
      this.notify();
      return;
    }
    this.db.prepare(`UPDATE tag_challenges SET status = 'accepted' WHERE id = ?`).run(challengeId);
    this.startTagMatch(challenge.from_team, challenge.to_team, challenge.stake, challenge.title_id, false);
  }

  private startTagMatch(redTeam: string, blueTeam: string, stake: number, titleId: TitleId | null, escrowed: boolean): void {
    const reds = this.members(redTeam);
    const blues = this.members(blueTeam);
    if (reds.length < 2 || blues.length < 2) throw new GameError('A tag match needs two teams of two.');
    const floor = Math.max(...[...reds, ...blues].map((member) => this.stakeFloor(member.id)));
    if (stake < floor) throw new GameError(`The stake starts at ${floor} and moves in steps of ${MIN_STAKE}.`);
    if (!escrowed) {
      for (const member of [...reds, ...blues]) {
        if (member.cash < stake) throw new GameError(`Each partner needs ${stake} coins on the table.`);
        this.addCash(member.id, -stake);
      }
    }
    const id = newId('match');
    this.db.prepare('INSERT INTO matches (id, red_id, blue_id, stake, title_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, reds[0].id, blues[0].id, stake, titleId, 'live', this.now());
    const opened = openLiveMatch(this.engineOf(reds[0]), this.engineOf(blues[0]), randomInt(1, 2147483646));
    const room: Room = {
      id,
      redId: reds[0].id,
      blueId: blues[0].id,
      stake,
      titleId,
      snapshot: opened.snapshot,
      events: opened.events,
      phase: 'picking',
      round: 1,
      deadline: this.now() + ROUND_MS,
      picks: {},
      pickMap: {},
      tag: { redTeam, blueTeam, redB: reds[1].id, blueB: blues[1].id, redLegal: reds[0].id, blueLegal: blues[0].id },
      missed: [],
      nets: {},
      summary: '',
    };
    this.rooms.set(id, room);
    for (const member of [...reds, ...blues]) {
      this.seat.set(member.id, id);
      this.clearBuff(member.id);
    }
    this.arm(room);
    this.notify();
  }

  private resolveTagBells(today: string): boolean {
    let changed = false;
    for (const leagueId of LEAGUE_IDS) {
      const title = TITLES.find((item) => item.leagueId === leagueId && item.id.startsWith('tag-'));
      if (!title) continue;
      for (const slot of BELL_SLOTS) {
        if (this.now() < slotStartMs(today, slot.hour)) continue;
        const id = `${today}:${leagueId}:tag-${slot.id}`;
        if (this.db.prepare('SELECT id FROM bell_results WHERE id = ?').get(id)) continue;
        const rows = this.db
          .prepare('SELECT wrestler_id, stake FROM bell_entries WHERE bell_date = ? AND slot = ?')
          .all(today, `tag-${slot.id}`) as { wrestler_id: string; stake: number }[];
        const entrants = rows
          .map((entry) => ({ entry, team: this.teamById(entry.wrestler_id) }))
          .filter((item) => item.team && item.team.league_id === leagueId && !item.team.disbanded);
        const held = this.holderRef(title.id);
        const plan = planBell(
          held,
          entrants.map(({ team }) => ({
            id: team!.id,
            standing: this.teamStanding(team!.id),
            online: this.members(team!.id).every((member) => this.isOnline(member.account_id)),
          })),
        );
        const stakeOf = new Map(entrants.map(({ entry }) => [entry.wrestler_id, entry.stake]));
        for (const refundId of plan.refundIds) this.refundTeam(refundId, stakeOf.get(refundId) ?? MIN_STAKE);
        if (plan.forfeit) {
          this.refundTeam(plan.forfeit.winnerId, (stakeOf.get(plan.forfeit.winnerId) ?? MIN_STAKE) * 2);
          this.db.prepare('UPDATE titles SET holder_id = ? WHERE id = ?').run(plan.forfeit.winnerId, title.id);
        }
        if (plan.vacate) this.db.prepare('UPDATE titles SET holder_id = NULL WHERE id = ?').run(title.id);
        this.db.prepare('INSERT INTO bell_results (id, bell_date, slot, league_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, today, `tag-${slot.id}`, leagueId, plan.note, this.now());
        if (plan.match) this.startTagMatch(plan.match.redId, plan.match.blueId, stakeOf.get(plan.match.redId) ?? MIN_STAKE, title.id, true);
        changed = true;
      }
    }
    return changed;
  }

  enterTagBell(accountId: string, slot: BellSlotId): void {
    const row = this.requireActive(accountId);
    const team = this.teamOf(row.id);
    if (!team) throw new GameError('Form a tag team first.');
    const title = TITLES.find((item) => item.leagueId === team.league_id && item.id.startsWith('tag-'));
    const floor = title && this.holderRef(title.id) ? CHAMPION_STAKE : MIN_STAKE;
    const members = this.members(team.id);
    for (const member of members) {
      if (member.cash < floor) throw new GameError(`Each partner needs ${floor} coins on the table.`);
    }
    const today = zoneDate(this.opts.now());
    const spec = BELL_SLOTS.find((item) => item.id === slot);
    if (!spec || this.now() >= slotStartMs(today, spec.hour)) throw new GameError('That bell has already been called.');
    if (this.db.prepare('SELECT 1 FROM bell_entries WHERE bell_date = ? AND slot = ? AND wrestler_id = ?').get(today, `tag-${slot}`, team.id)) {
      throw new GameError('Your team is already entered.');
    }
    for (const member of members) this.addCash(member.id, -floor);
    this.db.prepare('INSERT INTO bell_entries (bell_date, slot, wrestler_id, stake) VALUES (?, ?, ?, ?)').run(today, `tag-${slot}`, team.id, floor);
    this.notify();
  }

  private refundTeam(teamId: string, amountEach: number): void {
    for (const member of this.members(teamId)) this.addCash(member.id, amountEach);
  }

  private teamStanding(teamId: string): number {
    return this.members(teamId).reduce((sum, member) => sum + standingScore(member.elo, member.fans), 0);
  }

  private bumpTeam(teamId: string, outcome: 'win' | 'loss' | 'draw'): void {
    const column = outcome === 'win' ? 'wins' : outcome === 'loss' ? 'losses' : 'draws';
    this.db.prepare(`UPDATE tag_teams SET ${column} = ${column} + 1 WHERE id = ?`).run(teamId);
  }

  teamOf(wrestlerId: string): { id: string; name: string; league_id: LeagueId; wins: number; losses: number; draws: number; disbanded: number } | undefined {
    return this.db
      .prepare(
        `SELECT t.* FROM tag_teams t JOIN tag_members m ON m.team_id = t.id WHERE m.wrestler_id = ? AND t.disbanded = 0`,
      )
      .get(wrestlerId) as { id: string; name: string; league_id: LeagueId; wins: number; losses: number; draws: number; disbanded: number } | undefined;
  }

  private teamById(id: string): { id: string; name: string; league_id: LeagueId; wins: number; losses: number; draws: number; disbanded: number } | undefined {
    return this.db.prepare('SELECT * FROM tag_teams WHERE id = ?').get(id) as { id: string; name: string; league_id: LeagueId; wins: number; losses: number; draws: number; disbanded: number } | undefined;
  }

  private members(teamId: string): WrestlerRow[] {
    const ids = this.db.prepare('SELECT wrestler_id FROM tag_members WHERE team_id = ? ORDER BY wrestler_id').all(teamId) as { wrestler_id: string }[];
    return ids.map((row) => this.wrestler(row.wrestler_id)).filter((row): row is WrestlerRow => Boolean(row));
  }

  private disband(teamId: string): void {
    for (const title of TITLES) {
      if (this.holderRef(title.id) === teamId) this.db.prepare('UPDATE titles SET holder_id = NULL WHERE id = ?').run(title.id);
    }
    this.db.prepare('DELETE FROM tag_members WHERE team_id = ?').run(teamId);
    this.db.prepare('UPDATE tag_teams SET disbanded = 1 WHERE id = ?').run(teamId);
  }

  private tagCard(wrestlerId: string | undefined) {
    if (!wrestlerId) return null;
    const profile = this.tagProfile(wrestlerId);
    const team = this.teamOf(wrestlerId);
    if (!profile || !team) return null;
    return { id: team.id, ...profile };
  }

  private tagInvites(wrestlerId: string): { id: string; fromName: string; name: string }[] {
    const rows = this.db
      .prepare(`SELECT id, from_id, name FROM tag_invites WHERE to_id = ? AND status = 'pending'`)
      .all(wrestlerId) as { id: string; from_id: string; name: string }[];
    return rows.map((row) => ({ id: row.id, fromName: this.wrestler(row.from_id)?.ring_name ?? 'A wrestler', name: row.name }));
  }

  tagProfile(wrestlerId: string): { name: string; wins: number; losses: number; draws: number; partner: string; titles: string[] } | null {
    const team = this.teamOf(wrestlerId);
    if (!team) return null;
    const partner = this.members(team.id).find((member) => member.id !== wrestlerId);
    const titles = TITLES.filter((title) => this.holderRef(title.id) === team.id).map((title) => title.belt);
    return { name: team.name, wins: team.wins, losses: team.losses, draws: team.draws, partner: partner?.ring_name ?? '', titles };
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

  private issueCode(account: AccountRow, ip: string, strict: boolean): void {
    const now = this.now();
    const last = this.db.prepare('SELECT sent_at FROM email_codes WHERE account_id = ?').get(account.id) as { sent_at: number } | undefined;
    if (last && now - last.sent_at < RESEND_GAP_MS) {
      if (strict) throw new GameError('Wait a minute before asking for another code.');
      return;
    }
    const hourAgo = now - 60 * 60 * 1000;
    const emailSends = (this.db.prepare('SELECT COUNT(*) AS n FROM email_sends WHERE canonical_email = ? AND sent_at > ?').get(account.canonical_email, hourAgo) as { n: number }).n;
    const ipSends = (this.db.prepare('SELECT COUNT(*) AS n FROM email_sends WHERE ip = ? AND sent_at > ?').get(ip, hourAgo) as { n: number }).n;
    if (emailSends >= SENDS_PER_HOUR || ipSends >= IP_SENDS_PER_HOUR) {
      if (strict) throw new GameError('Too many codes were sent. Try again later.');
      return;
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const codeHash = createHash('sha256').update(`${account.id}:${code}`).digest('hex');
    this.db
      .prepare(
        `INSERT INTO email_codes (account_id, canonical_email, code_hash, expires_at, attempts, sent_at)
         VALUES (?, ?, ?, ?, 0, ?)
         ON CONFLICT(account_id) DO UPDATE SET canonical_email = excluded.canonical_email, code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at`,
      )
      .run(account.id, account.canonical_email, codeHash, now + CODE_TTL_MS, now);
    this.db.prepare('INSERT INTO email_sends (canonical_email, ip, sent_at) VALUES (?, ?, ?)').run(account.canonical_email, ip, now);
    if (this.opts.captureCodes) this.capturedCodes.set(account.id, code);
    const mailer = this.opts.mailer ?? (this.mailer ??= createMailer());
    void Promise.resolve(mailer.sendVerification(account.email, code)).catch((error: unknown) => {
      console.error('Could not send the verification email.', error);
    });
  }
}
