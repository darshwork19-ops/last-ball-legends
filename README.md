# Find the Fixer

A cricket mystery in the browser. Someone has fixed the final: bat, spot the signals, catch the lie, and name the fixer. 10 cases and a boss case.

Live: https://last-ball-legends.vercel.app

Made by **Darsh Shah** and **Vion Dsouza**.

## Play

- **Batting:** watch the ring close around the batter and play as it turns gold. Pick a shot (keys 1-8 or the buttons) or press **HIT** / Space for the best shot for that ball. Toggle running between Safe and Aggressive with **R**.
  Shots: Defend, Straight Drive, Cover Drive, Flick, Pull, Hook, Sweep, Loft.
- **Bowling:** choose the bowler each over, pick the delivery (stock, yorker, bouncer, slower ball, swing, off-break, leg-break, googly, arm ball), set the field, drag on the field to aim line and length, then press **BOWL** and stop the needle in the gold to release.
- **Pause:** Esc or the pause button: resume, restart, simulate the innings, volume, voice, quit. The game pauses itself when you switch tabs.
- Full screen starts with each match; on phones add the site to your home screen for a full-screen landscape app.

## Modes

Quick Match (Super Over to 10 overs) · Legends Cup tournament · 12 Challenges · Daily Challenge · Practice Nets (batting or bowling, with a timing readout) · 2 Players pass-and-play · 1-minute tutorial.

Six difficulties: Rookie, Amateur, Semi-Pro, Pro, Legend, Ultimate. Each one speeds the ball up and narrows the timing window. They also take away guides (the landing marker goes after Semi-Pro, the ring after Legend), and make bowlers, fielders and AI batters smarter.

Progress (XP, levels, coins, 22 badges, daily missions, career stats, hall of fame, unlockable grounds, kits and bats) is saved in the browser.

## How it works

- `src/lib/game/`: the engine.
  - Delivery physics: swing, seam, spin and bounce.
  - Batting contact, fielding simulation (catches, dives, throws, run-outs), ball resolution (bowled, caught, LBW, stumped, run out, extras).
  - The match state, the AI bowler and batter, instant simulation, sound (Web Audio and speech) and progression.
- `src/components/render/`: the canvas stadium renderer, with a broadcast camera and an aerial replay camera.
- `src/components/match/`: the full-screen match and its HUD. `src/components/screens/`: the menus.
- `src/app/api/bowl`: optional Claude AI captain that picks deliveries and fields from the batter's weaknesses and a small playbook. It falls back to the built-in captain when `ANTHROPIC_API_KEY` isn't set or Claude is slow. `src/app/api/coach` gives post-match tips the same way.

## Limits

Online multiplayer and global leaderboards need a server database and accounts, so this version has local pass-and-play and a per-device Hall of Fame instead.

## Develop

```bash
npm install
npm run dev
```

Optional: set `ANTHROPIC_API_KEY` (server-side only, e.g. in Vercel project settings) to turn on the Claude captain.
