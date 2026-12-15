# Last Ball Legends v2 — build spec

Authors: Darsh Shah, Vion Dsouza

Contracts live in `src/lib/game/types.ts` (types, world coordinates) and `src/lib/game/config.ts` / `teams.ts` (data). Read those first. Do not change their exported shapes; add new exports in your own files.

Stack: Next.js 16 app router, React 19, TypeScript, plain CSS modules, HTML canvas 2D. No new npm dependencies. Client components need `"use client"`. Lint rule `react-hooks/refs` may be disabled per file with a comment when a file deliberately keeps game state in refs.

Visual direction: a real international cricket broadcast. Deep navy/charcoal UI panels (#0b1220, #111a2e), white text, one gold accent (#f5c542), team colours for identity, green outfield. Typeface: `var(--font-display)` (Bungee, for big numbers/headlines only) and `var(--font-body)` (Bricolage Grotesque). No emoji in the game UI except where a file already uses them; prefer drawn shapes or simple inline SVG icons. Restrained, broadcast-clean; no clutter.

## Module ownership

| Area | Files | Owner |
|---|---|---|
| Engine: delivery, batting, fielding sim, match, AI bowler/batter, quick sim | `src/lib/game/{delivery,batting,fielding,match,aiBowler,aiBatter,sim,random}.ts` | main |
| Match screen (full-screen play, HUD, controls, pause, tutorial overlays), sound | `src/components/match/*`, `src/lib/game/sound.ts` | main |
| Root router | `src/components/Game.tsx` | main |
| Renderer | `src/components/render/*` | renderer |
| Progression, missions, achievements, challenges, tournament, menus | `src/lib/game/{progress,challenges,tournament,storage}.ts`, `src/components/screens/*` | meta |

## Engine API the others can rely on (main writes these)

```ts
// src/lib/game/random.ts
export function rng(seed: number): () => number;            // mulberry32
export function daySeed(date?: Date): number;               // yyyymmdd as a number

// src/lib/game/fielding.ts
export function fieldFor(preset: FieldPreset, style: BowlStyle, d: Difficulty): Fielder[]; // includes "keeper" and the bowler ("bowler")

// src/lib/game/match.ts
export function createMatch(config: MatchConfig): Match;
export function battingTeam(m: Match): TeamDef; export function bowlingTeam(m: Match): TeamDef;
export function oversText(balls: number): string;           // 14 -> "2.2"
export function summaryFor(m: Match, humanTeam: 0 | 1): MatchSummary;

// src/lib/game/sim.ts
export function simulateMatch(config: MatchConfig): Match;  // instant, no animation; both sides AI
```

## Renderer spec (`src/components/render/`)

Export from `src/components/render/index.ts`:

```ts
export interface Renderer {
  draw(scene: SceneState, cssW: number, cssH: number, dpr: number): void;
  dispose(): void;
}
export function createRenderer(canvas: HTMLCanvasElement): Renderer;
/** Broadcast camera ground hit test for the bowling aim: CSS px -> world {x,y} on the ground, or null if above the horizon. */
export function screenToGround(px: number, py: number, cssW: number, cssH: number): { x: number; y: number } | null;
/** World -> CSS px in the broadcast camera (for placing HTML overlays such as the timing label). */
export function projectBroadcast(p: Vec3, cssW: number, cssH: number): { x: number; y: number; scale: number } | null;
```

Static layers (sky, stands with crowd, boards, outfield, pitch) must be pre-rendered to offscreen canvases keyed by (camera, groundId, time, pitch, size) and re-used every frame. Target 60 fps on a mid phone: keep per-frame work to players, ball, effects.

### Broadcast camera (camera = "broadcast")
Real perspective projection of the world (see coordinate notes in types.ts). Camera behind and above the bowler's end looking down the pitch at the striker: position about (0, 36, 4.5), looking at about (0, 0, 1.2). Focal length from the canvas size: `f = min(H * 2.2, W * 1.55)`; horizon around 28% from the top in landscape. Clip anything with depth < 1.5 m. Must look like a TV cricket broadcast:
- Sky by time of day: day (blue), dusk (orange-violet), night (dark navy, floodlight glow), overcast (grey clouds).
- Stands: tiered bowl beyond the boundary (start at boundary + 6 m, rise to ~26 m high at boundary + 40 m) in the ground's `standColor`, with thousands of crowd dots (pre-rendered, varied colours) and tier lines. Roof edge if `roof`. Four floodlight towers (corners) with lamp panels; glow at night/dusk.
- Advertising/LED boards ring just outside the boundary rope (generic text only: "LAST BALL LEGENDS", "SIX ZONE", "FOUR", "PLAY FAIR"); boards flash the `flash.text` when set.
- Outfield clipped to the boundary ellipse centred at (0, 10.06) with half-axes from `ground.boundary`; mowing stripes in `ground.outfield` colours; white boundary rope; dashed 30-yard circle (ellipse ~27 m x 30 m round the pitch).
- Pitch strip (3.05 m wide, from y=-1.5 to y=21.6) coloured by `pitch` (flat: light tan, green: tan with green tinge, dry: pale with cracks), worn footmarks, white crease markings (bowling crease, popping crease at 1.22 m, return creases) at both ends. Sightscreen behind the striker (white by day, black at night). Stumps (3 stumps, 0.71 m high, 0.23 m wide) with bails at both ends. `stumpsBroken` sends stumps/bails flying for ~1 s.
- Players drawn as proper stylised cricketers (not stick figures): helmet, kit in team colours, white pads and gloves, bat with handle grip. Striker at (0.2, 0.5) facing the bowler side-on, animated stance; shot animations for every `ShotId` (defend: still straight bat; drives: high backlift to full follow-through; flick: wristy to leg; pull/hook: horizontal swing to leg, hook higher; sweep: down on one knee, bat horizontal; lofted: big swing finishing high), ~280 ms swing, timed from `batter.start`. "out": head drops, bat tucked; "celebrate": bat raised. Non-striker backing up at (0.9, 19.3). Keeper and fielders from `scene.fielders` in fielding kit, crouched when the bowler is in the delivery stride. Bowler (role "bowler" in fielders gives the follow-through spot) runs up from y≈34 towards the crease along x≈-0.5 as `bowler.runUp` goes 0→1, seen from behind, arm windmill at release; spinners take a short run (start at y≈26). Umpire at the bowler's end, slightly to the off side (x≈-1.4, y≈22.4), and square-leg umpire on the leg side; umpire signals from `umpireSignal` (out = raised finger; four = arm waved; six = both arms up; wide = arms out; no-ball = one arm out).
- Ball: white ball with shadow on the ground, trail from `ballTrail`. `bounceMarker`: small ring on the pitch. `timingRing`: ring around the contact point that shrinks as t goes from -1 to 0 and turns gold within |t|<0.15; "minimal" style = thin static ring; draw nothing when null. `aimMarker`: target crosshair on the pitch in bowling mode. `shake` shakes the camera. `crowdExcitement` makes crowd dots jump (cheap: shift a few overlay rows).
- `flash`: big broadcast-style word ("FOUR", "SIX", "OUT", "WICKET") sweeping across centre for 1.2 s in `flash.color`.

### Aerial camera (camera = "aerial")
Top-down view of the whole ground for the fielding replay, striker end at the TOP, bowler end below it, leg side on the RIGHT (so it matches the broadcast camera). Same ground styling seen from above: stands ring with crowd, boards, rope, mowing stripes, 30-yard circle, pitch. Draw fielders as top-down players (shoulders + head, team colour) with shadows. Using `scene.aerial.play` and `scene.aerial.t` (seconds):
- Ball position interpolated from `ballPath` (show height by lifting the ball and growing it; shadow stays on the ground), with a fading trail.
- `chaser` runs from `from` to `to` between `start` and `arrive`; dive pose if `dive`. Other fielders (`backups`) drift towards their `to` over the play.
- `catchAttempt` at t: show a catch (ball stops in hands) or a drop (ball pops loose).
- `throw` ball flight from→to between start and end.
- Batters run between the creases: `runnerProgress` (e.g. 1.5 = halfway through the second run). Run-out: stumps broken at that end.
- Camera follows the ball smoothly: zoom between the whole ground and a closer view so ball and pitch stay in frame.
- `flash` text as in broadcast.

## Meta spec (progression, modes, menus)

`src/lib/game/storage.ts` (replace the v1 file): versioned localStorage (`last-ball-legends:v2`), try/catch everything, migrate v1 best scores into stats if present.

`src/lib/game/progress.ts`:
```ts
export interface Settings { master: number; sfx: number; crowd: number; voice: boolean; muted: boolean; defaultDifficulty: DifficultyId; running: RunningMode; reduceMotion: boolean }
export interface CareerStats { matches; wins; losses; ties; runs; balls; fours; sixes; highScore; fifties; ducks; outs; perfects; wickets; ballsBowled; runsConceded; bestBowling: {w:number; r:number}; hatTricks; challengeStars; tournamentsWon; dailyDone }
export interface Profile { v: 2; name; skin; kit: string; bat: string; xp; coins; unlocked: { grounds: string[]; kits: string[]; bats: string[] }; settings: Settings; stats: CareerStats; achievements: Record<string, string>; challengeStars: Record<string, number>; tournament: TournamentState | null; daily: { date: string; missions: Mission[]; challengeDone: boolean }; history: MatchSummary[] (last 20); hallOfFame: { score: number; balls: number; mode: ModeId; difficulty: DifficultyId; date: string }[]; tutorialDone: boolean }
export function loadProfile(): Profile; export function saveProfile(p: Profile): void;
export function levelInfo(xp: number): { level: number; into: number; need: number }; // smooth curve, level 1 at 0 xp
export interface Reward { xp: number; coins: number; levelUps: number[]; achievements: AchievementDef[]; missions: Mission[]; profile: Profile }
export function applySummary(p: Profile, s: MatchSummary): Reward; // updates stats, xp, coins (with difficulty multipliers), achievements, missions, hall of fame, history; refreshes daily missions when the date changes
export const ACHIEVEMENTS: AchievementDef[]; // ~20 badges: id, name, desc, icon (simple drawn/SVG glyph name), test(stats, summary)
```
Missions: 3 per day from the date seed (hit N sixes, score N runs in a match, take N wickets, win a match on Semi-Pro or harder, play a tournament match, earn N perfect shots, complete a challenge). Rewards are coins + XP. Not pay-to-win: coins only unlock cosmetics and grounds (grounds are cosmetic plus their conditions).

`src/lib/game/challenges.ts`: 12 challenges, unlocked in order (next unlocks with ≥1 star on the previous): each `{ id, name, brief, difficulty, build(profile): MatchConfig, stars(match, summary): 0|1|2|3, starText: [string,string,string] }`. Use `config.preset` to start mid-match (e.g. second innings, target 18, 6 balls, 2 wickets). Include batting ones (last-ball six; 18 off the final over; 30 in an over; three boundaries in a row; survive 12 balls on Ultimate; beat spin on a dry pitch; chase 50 in 5 overs) and bowling ones (defend 10 in the last over; take 2 wickets in an over; concede under 8 in an over on Pro). Also `dailyChallenge(date): ChallengeDef` built from the date seed. The human team comes from `userTeam(profile.name, kit.primary, kit.secondary)`.

`src/lib/game/tournament.ts`: "Legends Cup": user + 3 AI teams (from TEAMS), round robin (6 matches; user plays 3), points (win 2, tie 1), NRR, then a final between the top two (if the user misses the final, the cup ends). Non-user matches use `simulateMatch`. `TournamentState` saved in the profile. Difficulty and overs chosen at the start. Exports: `newTournament(...)`, `nextFixture(state)`, `configForFixture(state, profile)`, `recordResult(state, match)`, `table(state)`.

Screens in `src/components/screens/` (client components, CSS module `screens.module.css`), all full-screen, mobile + desktop, landscape and portrait:
- `MainMenu` over a live stadium background (use `createRenderer` with an idle `SceneState`, camera broadcast, no ball). Mode tiles: Quick Match, Legends Cup, Challenges, Daily, Practice Nets, 2 Players, plus Career (stats + achievements + hall of fame), Locker (name, skin, kit, bat, grounds unlock with coins), Settings, How to Play. Header: player name, level + XP bar, coins.
- `QuickSetup`: opponent, format (FORMATS), difficulty (all six with blurbs), ground (locked ones show cost), pitch (or random), time of day (or ground default), then toss screen (call heads/tails, coin flip animation, winner chooses bat/bowl; AI chooses if it wins) → `onStart(config)`.
- `TwoPlayerSetup`: player names, formats, ground; Player 1 vs Player 2 (`control` both human, labels "P1"/"P2"); toss.
- `PracticeSetup`: Batting nets or Bowling nets; bowler style / delivery or random; difficulty → `onStart(config)` with `mode: "practice"`.
- `ChallengesScreen`, `TournamentHub` (table, fixtures, play next, abandon), `CareerScreen`, `LockerScreen`, `SettingsScreen`, `HowToPlay` (controls for desktop & mobile, shot guide with what each shot suits, timing, running modes, bowling).
- `ResultScreen`: winner banner, both innings scorecards (batting + bowling), player of the match, XP/coins earned with animated XP bar and level-up, new achievements, mission progress; buttons: Play again, Next (tournament/challenge), Menu.

All buttons react on `pointerdown` or `click` reliably; never require hover.

## Router contract (`src/components/Game.tsx`, main)

The router owns `profile` state and the current screen. Every screen gets:

```ts
interface ScreenProps {
  profile: Profile;
  setProfile: (p: Profile) => void;          // router saves it
  go: (screen: ScreenId, arg?: unknown) => void;
  onStart: (config: MatchConfig) => void;    // router enters the full-screen match
}
type ScreenId = "menu" | "quick" | "twoplayer" | "practice" | "challenges" | "tournament" | "career" | "locker" | "settings" | "howto" | "result";
```
`ResultScreen` additionally gets `{ match: Match; summary: MatchSummary; reward: Reward | null; onReplay: () => void; onNext?: () => void }`.
Export each screen as a default export from `src/components/screens/<Name>.tsx` and a barrel `src/components/screens/index.ts`.
Types `ChallengeDef`, `TournamentState`, `Mission`, `AchievementDef`, `Reward`, `Profile`, `Settings` are exported from the meta files.
