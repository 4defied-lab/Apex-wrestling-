# Ringlox

A text-based pro-wrestling MMO in the spirit of the old Mxit wrestling sims. The look is **Modern Illustrated Text**: a dark broadcast booth, gold for the big spots, crimson when a finisher or a three-count lands. Every ring name, title, and move in this repo is original.

The app is a client. Every account, wrestler, stake, bell, and match result lives on the server in `server/`. There is no computer roster.

## Server

From `server/`, on one port:

```bash
npm install
npm start
```

| Variable | Default | |
| --- | --- | --- |
| `PORT` | `8787` | HTTP and Socket.IO share this port. |
| `APEX_DB_PATH` | `./data/apex.sqlite` | SQLite file. The folder is created if needed. |
| `ADMIN_EMAILS` | empty | Comma-separated admin emails. `ADMIN_USERNAMES` is accepted as the same list. |
| `SMTP_HOST` | empty | Mail server. Leave unset to print verification codes in the server log. |
| `SMTP_PORT` | `587` | SMTP port. Port `465` uses TLS. |
| `SMTP_USER` | empty | SMTP username. |
| `SMTP_PASS` | empty | SMTP password or app password. |
| `MAIL_FROM` | `SMTP_USER` | From address on the verification email. |

`GET /health` returns `{ "ok": true }`.

The phone app reads `EXPO_PUBLIC_API_URL` (default `http://localhost:8787`). Point it at the machine running the server, then:

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** (SDK 58). Sign in with email and a password. A new account has to enter the 6-digit code from email before play. Accounts that already existed when verification was added stay verified.

## Run the app

In the Arena, play-by-play uses the broadcast colours:

- Dark grey — ordinary strike, grapple, miss, or the opening bell
- Gold — reversal, kickout, signature, or other big spot
- Crimson banner — finisher or pinfall

## Layout

```
server/                     Authoritative API, Socket.IO, SQLite.
shared/matchEngine.ts       Seeded match engine, shared by the app and the server.
src/screens/                Portal, auth, creation, locker, gym, arena, ranks, backstage.
```

The HUD stays pinned: energy, cash, tokens, and a gold belt once you hold a title. Tabs are Locker, Gym, Arena, Ranks, and Backstage.

Accounts sign in with email. The stored login form is trimmed and lowercased. Bans use a canonical address: a `+tag` is removed, and for `gmail.com` and `googlemail.com` dots in the local part are removed and `googlemail.com` is folded to `gmail.com`. Deleting the account, or retiring and signing up again with that same canonical email, keeps the flag count and any ban still running. A per-install device id is a second check. It lives in app storage. Clearing storage, using another phone, or sending a new id does not inherit. A shared phone does. Signing in on a device links it. Clearing flags also clears the devices currently linked to that account.

New wrestlers start Neutral. Other players can cast two Face or Heel votes a day on them. The day resets at midnight Africa/Johannesburg. Votes never reset and cannot be taken back. You cannot vote on yourself. More Face votes means Face, more Heel means Heel, a tie or none means Neutral. Only admins receive the counts. Everyone else gets the badge and how many of their own votes are left today.

Hate speech is rejected on the server for email, names, promos, chat, and other free text. The list is `server/src/speechTerms.ts` plus the `speech_terms` table, which an admin can add to or disable. Trash talk stays. Each hit bans Backstage for 1, then 2, then 4, then 8 minutes, and so on (`2^(n-1)`). The count does not reset. Matches still run. The warning names the length and the Johannesburg clock time it ends.

Leagues, from the top: Ringlox Circuit, Vanguard League, Heartland Loop, and The Yard. New wrestlers start in The Yard. On every Johannesburg Sunday the top standing score in a league swaps with the bottom of the league above when both sides have at least two wrestlers. Standing score is Elo plus fans divided by 50. Titles start vacant. If a champion leaves the league, the belt is vacated.

Each league's primary belt is defended at 10:00, 15:00, and 20:00 Africa/Johannesburg. Entry escrows 50 cash. A champion who does not enter forfeits the belt. Booked wrestlers who are offline no-show: the one who is online takes both stakes and the belt; if neither is online the stakes are lost and the belt is vacant. Extra entrants are refunded. Live rounds give both players 20 seconds to lock a strategy. A missed pick is called as Aggressive Brawl.

Every bout needs a stake of at least 50, in steps of 50. The server checks the balance before the bell. A win pays the booking purse plus the opponent's stake. A loss forfeits the stake. A draw refunds it and pays the draw purse. A server restart voids an in-progress bout and returns both stakes.

If fewer than two wrestlers are online in your league, challenges and Find a match also reach the leagues next door. Backstage promos take one Cheer or Boo per player. Fans move immediately by the change in `round((cheers − boos) × 8)`. Posts are limited to 200 characters for talk and 280 for a promo, at most one every 15 seconds and 8 every 10 minutes.

## How the engine works

`simulateMatch(wrestlerA, wrestlerB, { seed })` plays a singles match and returns structured events plus a result: a pinfall (winner and loser) or a time-limit draw. Pass the same wrestlers and the same seed and you get the same broadcast. Omit `seed` for a live result.

Each wrestler has a ring name, nickname, a crowd alignment (face, heel, or neutral), four stats from 0 to 100 (Power, Agility, Technique, Mic Skill), a signature, a finisher, and a strategy:

- `aggressive_brawl` — strikes and grapples, keyed off Power
- `technical_counter` — submissions, keyed off Technique, and better at reversals
- `high_risk_flyer` — aerials, keyed off Agility, bigger swings and more misses

Strategy is a triangle. Brawl beats flyer, flyer beats counter, counter beats brawl. The side with the matchup gets a small damage bump (about 3%), a little extra momentum, and a slight reversal edge. That edge is deliberately narrow: with equal stats the advantaged strategy wins roughly 60–65% of decisive matches. Flyers also hit harder with their own aerials, which is craft rather than the triangle.

A turn goes to whoever scores higher on a light agility and momentum tilt plus a wide seeded roll, so a big agility gap changes pace without owning every exchange. A 50-point gap in any single stat is meaningful, and none of the four stats runs away with the match. Health and momentum stay inside 0–100.

- **Mic Skill** sets the opening pop, multiplies momentum gained, raises kickout odds, and feeds comeback chance. A hurt wrestler with the crowd behind them can catch a hope spot and suddenly be in finisher range.
- **Signature** becomes available at 55 momentum, twice per match.
- **Finisher** is attempted at 80 momentum when the opponent is at 45 health or below. Technique can slip it. A landed finisher always gets a cover.
- **Pins** are opportunistic under 18 health. Finishers always get a cover. Kickouts are likelier when health, technique, mic skill, and momentum are still up, and less likely after a finisher.
- **Promo buffs** (`buffs` on the wrestler) are temporary stat modifiers for that match only. They are added, then clamped to 0–100. The engine does not mutate the wrestler you passed in.
- The **time limit** is 40 turns. No fall by then and the match is a draw. Most bouts end earlier; a stalemate can go the distance.

The numbers behind those rules are `MATCH_BALANCE` in `shared/matchEngine.ts`. Move pools and per-strategy weights sit next to it.

Training in The Gym costs 10 energy and adds 1 to a stat, capped at 100. Energy comes back one point every three minutes. The gym booth runs once per Johannesburg day and buffs the next match only. Live bouts are resolved on the server, three exchanges at a time, from the strategies both players lock.

## Checks

```bash
npx tsc --noEmit
npm test
cd server && npx tsc --noEmit && npm test
```
