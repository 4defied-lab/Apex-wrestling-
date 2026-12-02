# Apex Wrestling

A text-based pro-wrestling MMO in the spirit of the old Mxit wrestling sims. The look is **Modern Illustrated Text**: a dark broadcast booth, gold for the big spots, crimson when a finisher or a three-count lands. Every ring name, title, and move in this repo is original.

This step is the match engine and a placeholder screen so you can watch one bout in Expo Go. The Global HUD and the Locker Room, Gym, Arena, and Rankings tabs are next, after you sign off on the simulation.

## Run

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** (SDK 58) on your phone, or press `w` for web. The app opens on a single broadcast screen: Kaden Vortex versus Malachai Graves, seed `20261202`, with every play-by-play line coloured by what happened.

- Dark grey — ordinary strike, grapple, miss, or the opening bell
- Gold — reversal, kickout, signature, or other big spot
- Crimson — finisher or pinfall

## Layout

```
App.tsx                 Placeholder broadcast. Runs one seeded sample match.
index.ts                Expo entry.
src/engine/matchEngine.ts   Pure TypeScript match simulation.
src/data/roster.ts      Original sample roster.
src/theme/colors.ts     Broadcast palette.
src/screens/            Reserved for the next UI pass.
src/components/         Reserved for the next UI pass.
```

Navigation, haptics, gradients, icons, and on-device storage are installed and ready. They are not wired into screens yet.

## How the engine works

`simulateMatch(wrestlerA, wrestlerB, { seed })` plays a singles match and returns structured events plus a result: a pinfall (winner and loser) or a time-limit draw. Pass the same wrestlers and the same seed and you get the same broadcast. Omit `seed` for a live result.

Each wrestler has a ring name, nickname, face or heel alignment, four stats from 0 to 100 (Power, Agility, Technique, Mic Skill), a signature, a finisher, and a strategy:

- `aggressive_brawl` — strikes and grapples, keyed off Power
- `technical_counter` — submissions, keyed off Technique, and better at reversals
- `high_risk_flyer` — aerials, keyed off Agility, bigger swings and more misses

Strategy is a triangle. Brawl beats flyer, flyer beats counter, counter beats brawl. The side with the matchup deals **15% more damage**, builds a little more momentum, and is harder to reverse. A technical counter who has the matchup reverses much more often.

A turn goes to whoever scores higher on agility + momentum + a seeded roll. Health and momentum stay inside 0–100.

- **Mic Skill** sets the opening pop, multiplies momentum gained, raises kickout odds, and feeds comeback chance. A hurt wrestler with the crowd behind them can catch a hope spot and suddenly be in finisher range.
- **Signature** becomes available at 55 momentum, twice per match.
- **Finisher** is attempted at 80 momentum when the opponent is at 45 health or below. Technique can slip it. A landed finisher always gets a cover.
- **Pins** are opportunistic under 18 health. Finishers always get a cover. Kickouts are likelier when health, technique, mic skill, and momentum are still up, and less likely after a finisher.
- **Promo buffs** (`buffs` on the wrestler) are temporary stat modifiers for that match only. They are added, then clamped to 0–100. The engine does not mutate the wrestler you passed in.
- The **time limit** is 40 turns. No fall by then and the match is a draw. Most bouts end earlier; a stalemate can go the distance.

The numbers behind those rules are `MATCH_BALANCE` in `src/engine/matchEngine.ts`. Move pools and per-strategy weights sit next to it.

## Checks

```bash
npx tsc --noEmit
npm test
```
