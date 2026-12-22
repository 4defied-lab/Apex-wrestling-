import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { Server } from 'socket.io';

import type { BellSlotId } from '../../shared/clock.ts';
import type { Strategy } from '../../shared/matchEngine.ts';
import type { FlexKind, PromoSide, VoteSide } from '../../shared/protocol.ts';
import type { TitleId } from '../../src/game/titles.ts';
import { Game, GameError } from './game.ts';

type Body = Record<string, unknown>;

export function createHttp(game: Game) {
  const sockets = new Map<string, Set<import('socket.io').Socket>>();
  game.onChange = () => {
    for (const [accountId, group] of sockets) {
      const world = game.world(accountId);
      for (const socket of group) socket.emit('world', world);
    }
  };
  const server = createServer(async (req, res) => {
    try {
      await route(game, req, res);
    } catch (error) {
      const message = error instanceof GameError ? error.message : 'The server could not do that.';
      send(res, error instanceof GameError ? 400 : 500, { ok: false, message });
    }
  });
  const io = new Server(server, { cors: { origin: '*' } });
  io.use((socket, next) => {
    const token = String(socket.handshake.auth?.token ?? '');
    const accountId = game.accountIdForToken(token);
    if (!accountId || !game.emailVerified(accountId)) {
      next(new Error('Sign in required'));
      return;
    }
    socket.data.accountId = accountId;
    next();
  });
  io.on('connection', (socket) => {
    const accountId = String(socket.data.accountId);
    const group = sockets.get(accountId) ?? new Set();
    group.add(socket);
    sockets.set(accountId, group);
    game.setOnline(accountId, 1);
    socket.emit('world', game.world(accountId));
    socket.on('pick', (body: { strategy?: Strategy }) => {
      try {
        if (body?.strategy) game.pick(accountId, body.strategy);
      } catch (error) {
        socket.emit('problem', { message: error instanceof Error ? error.message : 'No pick.' });
      }
    });
    socket.on('disconnect', () => {
      group.delete(socket);
      if (group.size === 0) sockets.delete(accountId);
      game.setOnline(accountId, -1);
    });
  });
  return server;
}

async function route(game: Game, req: IncomingMessage, res: ServerResponse): Promise<void> {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    send(res, 200, { ok: true });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/ads/ssv') {
    const result = await game.applySsv(url.search.replace(/^\?/, ''));
    send(res, result.status, { ok: result.status === 200, credited: result.credited, reason: result.reason });
    return;
  }
  const media = url.pathname.match(/^\/sponsors\/media\/([A-Za-z0-9._-]+)$/);
  if (req.method === 'GET' && media) {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    try {
      const file = readFileSync(join(process.cwd(), 'data', 'uploads', media[1]));
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': file.length });
      res.end(file);
    } catch {
      send(res, 404, { ok: false, message: 'Missing media.' });
    }
    return;
  }
  const body = req.method === 'POST' ? await readBody(req) : {};
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const accountId = token ? game.accountIdForToken(token) : null;
  const ip = req.socket.remoteAddress ?? 'unknown';
  if (req.method === 'POST' && url.pathname === '/auth/register') {
    const session = game.register(String(body.email ?? ''), String(body.password ?? ''), String(body.deviceId ?? ''), ip);
    send(res, 200, { ok: true, token: session.token, world: game.world(game.accountIdForToken(session.token) ?? '') });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/login') {
    const session = game.login(String(body.email ?? ''), String(body.password ?? ''), String(body.deviceId ?? ''), ip);
    send(res, 200, { ok: true, token: session.token, world: game.world(game.accountIdForToken(session.token) ?? '') });
    return;
  }
  if (!accountId) {
    send(res, 401, { ok: false, message: 'Sign in again.' });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/verify') {
    game.verifyEmail(accountId, String(body.code ?? ''));
    send(res, 200, { ok: true, world: game.world(accountId) });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/resend') {
    game.resendVerification(accountId, ip);
    send(res, 200, { ok: true, world: game.world(accountId) });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/change-email') {
    game.changeEmail(accountId, String(body.email ?? ''), ip);
    send(res, 200, { ok: true, world: game.world(accountId) });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/me') {
    send(res, 200, { ok: true, world: game.world(accountId) });
    return;
  }
  if (!game.emailVerified(accountId) && url.pathname !== '/account/delete') {
    send(res, 403, { ok: false, message: 'Verify your email first.' });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/flags') {
    send(res, 200, { ok: true, flags: game.flags(accountId) });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/tallies') {
    send(res, 200, { ok: true, tallies: game.tallies(accountId) });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/account/delete') {
    game.deleteAccount(accountId, String(body.password ?? ''));
    send(res, 200, { ok: true });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/wrestler') game.createWrestler(accountId, body.draft as never);
  else if (req.method === 'POST' && url.pathname === '/retire') game.retire(accountId);
  else if (req.method === 'POST' && url.pathname === '/train') game.train(accountId, body.stat as 'power');
  else if (req.method === 'POST' && url.pathname === '/booth') await game.booth(accountId, String(body.text ?? ''));
  else if (req.method === 'POST' && url.pathname === '/vote') game.vote(accountId, String(body.wrestlerId ?? ''), body.side as VoteSide);
  else if (req.method === 'POST' && url.pathname === '/challenge') {
    game.challenge(accountId, String(body.wrestlerId ?? ''), (body.titleId as TitleId | null) ?? null, Number(body.stake));
  } else if (req.method === 'POST' && url.pathname === '/challenge/respond') {
    game.respond(accountId, String(body.challengeId ?? ''), Boolean(body.accept));
  } else if (req.method === 'POST' && url.pathname === '/queue') game.enqueue(accountId, Number(body.stake));
  else if (req.method === 'POST' && url.pathname === '/queue/cancel') game.cancelQueue(accountId);
  else if (req.method === 'POST' && url.pathname === '/bells/enter') game.enterBell(accountId, body.slot as BellSlotId);
  else if (req.method === 'POST' && url.pathname === '/match/pick') game.pick(accountId, body.strategy as Strategy);
  else if (req.method === 'POST' && url.pathname === '/match/dismiss') game.dismiss(accountId);
  else if (req.method === 'POST' && url.pathname === '/feed/talk') game.postTalk(accountId, String(body.body ?? ''));
  else if (req.method === 'POST' && url.pathname === '/feed/flex') game.postFlex(accountId, body.kind as FlexKind);
  else if (req.method === 'POST' && url.pathname === '/feed/promo') {
    game.postPromo(accountId, String(body.body ?? ''), body.targetId ? String(body.targetId) : null);
  } else if (req.method === 'POST' && url.pathname === '/feed/react') game.react(accountId, String(body.postId ?? ''), body.side as PromoSide);
  else if (req.method === 'POST' && url.pathname === '/feed/report') game.report(accountId, String(body.postId ?? ''));
  else if (req.method === 'POST' && url.pathname === '/admin/delete-post') game.deletePost(accountId, String(body.postId ?? ''));
  else if (req.method === 'POST' && url.pathname === '/admin/lift') game.liftBan(accountId, String(body.accountId ?? ''));
  else if (req.method === 'POST' && url.pathname === '/admin/clear') game.clearFlags(accountId, String(body.accountId ?? ''));
  else if (req.method === 'POST' && url.pathname === '/admin/max-stats') {
    game.maxStats(accountId, {
      wrestlerId: body.wrestlerId ? String(body.wrestlerId) : undefined,
      email: body.email ? String(body.email) : undefined,
    });
  }
  else if (req.method === 'POST' && url.pathname === '/admin/term') game.setTerm(accountId, String(body.term ?? ''), Boolean(body.enabled));
  else if (req.method === 'POST' && url.pathname === '/admin/rewards') game.setRewardSettings(accountId, Number(body.coins), Number(body.cap));
  else if (req.method === 'POST' && url.pathname === '/admin/sponsors') {
    game.saveSponsor(accountId, body as never);
  } else if (req.method === 'POST' && url.pathname === '/admin/sponsors/enabled') {
    game.setSponsorEnabled(accountId, String(body.sponsorId ?? ''), Boolean(body.enabled));
  } else if (req.method === 'GET' && url.pathname === '/admin/sponsors') {
    send(res, 200, { ok: true, sponsors: game.sponsorAdminList(accountId) });
    return;
  } else if (req.method === 'POST' && url.pathname === '/rewards/sponsor/start') {
    send(res, 200, { ok: true, ...game.startSponsorReward(accountId), world: game.world(accountId) });
    return;
  } else if (req.method === 'POST' && url.pathname === '/rewards/sponsor/complete') {
    game.completeSponsorReward(accountId, String(body.token ?? ''));
  } else if (req.method === 'POST' && url.pathname === '/sponsors/impression') game.recordSponsor(accountId, String(body.sponsorId ?? ''), 'impression');
  else if (req.method === 'POST' && url.pathname === '/sponsors/click') game.recordSponsor(accountId, String(body.sponsorId ?? ''), 'click');
  else if (req.method === 'POST' && url.pathname === '/tags/invite') game.inviteTag(accountId, String(body.wrestlerId ?? ''), String(body.name ?? ''));
  else if (req.method === 'POST' && url.pathname === '/tags/respond') game.respondTag(accountId, String(body.inviteId ?? ''), Boolean(body.accept));
  else if (req.method === 'POST' && url.pathname === '/tags/leave') game.leaveTag(accountId);
  else if (req.method === 'POST' && url.pathname === '/tags/challenge') {
    game.challengeTag(accountId, String(body.teamId ?? ''), Number(body.stake), (body.titleId as TitleId | null) ?? null);
  } else if (req.method === 'POST' && url.pathname === '/tags/challenge/respond') {
    game.respondTagMatch(accountId, String(body.challengeId ?? ''), Boolean(body.accept));
  } else if (req.method === 'POST' && url.pathname === '/tags/bell') game.enterTagBell(accountId, body.slot as BellSlotId);
  else {
    send(res, 404, { ok: false, message: 'Not found.' });
    return;
  }
  send(res, 200, { ok: true, world: game.world(accountId) });
}

function cors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Apex-Device');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const raw = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) });
  res.end(raw);
}

async function readBody(req: IncomingMessage): Promise<Body> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_000) throw new GameError('That request is too large.');
    chunks.push(chunk as Buffer);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Body;
}
