# Apex Wrestling

A text-based pro-wrestling MMO in the spirit of the old Mxit wrestling sims. The look is **Modern Illustrated Text**: a dark broadcast booth, gold for the big spots, crimson when a finisher or a three-count lands. Every ring name, title, and move in this repo is original.

This step is the match engine and a placeholder screen so you can watch one bout in Expo Go. The Global HUD and the Locker Room, Gym, Arena, and Rankings tabs are next, after you sign off on the simulation.

## Run

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** (SDK 58). The app opens on the Locker Room, with The Gym, The Arena, and Rankings along the bottom. In the Arena, play-by-play uses the broadcast colours:

- Dark grey — ordinary strike, grapple, miss, or the opening bell
- Gold — reversal, kickout, signature, or other big spot
- Crimson banner — finisher or pinfall

## Layout

```
App.tsx                     Navigation shell, pinned HUD, player provider.
src/navigation/RootTabs.tsx Bottom tabs: Locker Room, The Gym, The Arena, Rankings.
src/screens/                The four tabs.
src/components/             HUD, avatar, stat bars.
src/state/                  Player context, reducer, AsyncStorage.
src/game/                   Elo, energy, promo evaluator, titles, Sunday show clock.
src/engine/matchEngine.ts   Pure TypeScript match simulation.
src/data/roster.ts          Original roster.
src/theme/                  Broadcast palette.
```

The app opens on a portal. Enter starts wrestler creation on a fresh save, or Continue returns an existing career to the shell. The HUD stays pinned on every tab: energy, cash, cosmetic tokens, and a gold belt badge once you hold a title. Career state is kept on device.

Leagues, from the top: Apex Circuit, Vanguard League, Heartland Loop, and The Yard. New wrestlers start in The Yard. Each league has its own roster, standings, Sunday show, and titles. On every in-game Sunday the top of a league swaps with the bottom of the league above. The order is standing score, Elo plus fans divided by 50, so a high-fan wrestler can move up without the best rating. Apex Circuit has no promotion and The Yard has no relegation. Wrestlers also age one year on each of those Sundays. Prime years add a small in-ring bonus; later years trim power and agility and add mic skill. The stored stats do not change.

Each league runs three title defences a day, at 10:00, 15:00, and 20:00 local time. The league's main champion defends in each. A slot is one bout, a one-rung ladder: the champion against the highest standing challenger. A slot that has already started is resolved for the roster if you have not entered it. Every bout, including those bells, a title challenge, an open challenge, and a regular Arena match, needs cash on the table. The default stake is 50, the minimum is 50, and the winner takes the opponent's stake on top of the booking purse. A loss forfeits the stake. A draw refunds it. One account holds one active wrestler until that wrestler is retired into the Hall of Fame.

## How the engine works

`simulateMatch(wrestlerA, wrestlerB, { seed })` plays a singles match and returns structured events plus a result: a pinfall (winner and loser) or a time-limit draw. Pass the same wrestlers and the same seed and you get the same broadcast. Omit `seed` for a live result.

Each wrestler has a ring name, nickname, face or heel alignment, four stats from 0 to 100 (Power, Agility, Technique, Mic Skill), a signature, a finisher, and a strategy:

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

The numbers behind those rules are `MATCH_BALANCE` in `src/engine/matchEngine.ts`. Move pools and per-strategy weights sit next to it.

Training in The Gym costs 10 energy and adds 1 to a stat, capped at 100. Energy comes back one point every three minutes. The Promo Booth runs once per local day through `evaluatePromo()`, which is async so a real model can replace the mock later. A promo buff applies to the next match, then it is gone. Arena results update the record, cash, Elo, and the Dirt Sheet. Rankings lists three original titles and the next Sunday show at 7:00pm local time.

## Checks

```bash
npx tsc --noEmit
npm test
```
