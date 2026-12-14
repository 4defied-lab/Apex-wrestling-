import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { openDatabase } from './db.ts';
import { Game } from './game.ts';
import { createHttp } from './http.ts';

const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.APEX_DB_PATH ?? join(process.cwd(), 'data', 'apex.sqlite');
const adminEmails = `${process.env.ADMIN_EMAILS ?? ''},${process.env.ADMIN_USERNAMES ?? ''}`
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

mkdirSync(dirname(dbPath), { recursive: true });
const game = new Game(openDatabase(dbPath), { adminEmails, now: () => new Date(), timers: true });
const server = createHttp(game);
server.listen(port, () => {
  console.log(`Apex Wrestling server on :${port}`);
  console.log(`Database ${dbPath}`);
});

setInterval(() => {
  if (game.runTick()) game.notify();
}, 15_000).unref();
