// Shared game types: the contract between the engine, the renderer, the UI and the AI routes.
//
// World coordinates (metres), used by physics and both cameras:
//   origin  = middle stump at the STRIKER's end, on the ground
//   +y      = down the pitch towards the bowler (bowler's stumps at y = PITCH_LENGTH = 20.12)
//   +x      = LEG side of a right-handed batter (shows on the RIGHT of the broadcast camera),
//             -x = OFF side (screen left)
//   +z      = up
// Shot angles: degrees measured at the striker from +y (straight back past the bowler = 0),
//   positive towards the leg side (+x), negative towards the off side. ±180 = straight behind.

export const PITCH_LENGTH = 20.12;

// ---------- enums ----------

export const SHOTS = ["defend", "straight", "cover", "flick", "pull", "hook", "sweep", "lofted", "cut", "reverse"] as const;
export type ShotId = (typeof SHOTS)[number];

export const DELIVERY_TYPES = [
  "stock", "yorker", "bouncer", "slower", "outswing", "inswing", // pace / swing
  "offbreak", "legbreak", "googly", "arm", // spin
] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];

export const LINES = ["wide", "off", "stumps", "leg"] as const; // wide = wide of off stump
export type Line = (typeof LINES)[number];

export const LENGTHS = ["yorker", "full", "good", "short", "bouncer"] as const;
export type Length = (typeof LENGTHS)[number];

export type BowlStyle = "pace" | "swing" | "offspin" | "legspin";
export type FieldPreset = "attacking" | "balanced" | "defensive" | "legtrap" | "spin";
export type Timing = "perfect" | "good" | "early" | "late" | "miss";
export type DifficultyId = "rookie" | "amateur" | "semipro" | "pro" | "legend" | "ultimate";
export type PitchType = "flat" | "green" | "dry";
export type TimeOfDay = "day" | "dusk" | "night" | "overcast";
export type Controller = "human" | "ai";
export type RunningMode = "safe" | "aggressive";
export type DismissalKind = "bowled" | "caught" | "lbw" | "stumped" | "runout" | "caughtbehind";
export type ModeId = "quick" | "tournament" | "challenge" | "practice" | "twoplayer" | "daily" | "tutorial" | "lastover" | "mystery";

// ---------- teams & players ----------

export interface PlayerDef {
  name: string;
  bat: number; // 0-100
  bowl: number; // 0-100
  style: BowlStyle | null; // null = doesn't bowl
  keeper?: boolean;
}

export interface TeamDef {
  id: string;
  name: string;
  short: string; // 3 letters
  primary: string; // kit colour
  secondary: string;
  players: PlayerDef[]; // 11, batting order
}

// ---------- bowling ----------

/** What the bowler intends (from the AI captain, rule bowler or the human bowler). */
export interface BowlPlan {
  type: DeliveryType;
  line: Line;
  length: Length;
  pace: number; // effort 1 (gentle) to 10 (flat out)
  field: FieldPreset;
  reason: string;
  commentary: string;
}

export interface BowlResponse extends BowlPlan {
  source: "claude" | "rules";
  tipsUsed: string[];
  pressure: number;
}

/** A delivery as actually bowled, after execution error, swing, seam and pitch conditions. */
export interface Delivery {
  plan: BowlPlan;
  style: BowlStyle;
  kmh: number;
  release: { x: number; y: number; z: number };
  bounce: { x: number; y: number } | null; // null = full toss (no bounce before the batter)
  fullTossX?: number; // line of a full toss at the batter
  swing: number; // lateral metres of curve in the air (applied late), + = towards leg
  deviation: number; // lateral metres per metre travelled after the bounce (seam / spin), + = towards leg
  bounceHeight: number; // peak height (m) after pitching
  airTime: number; // real seconds release -> bounce (or -> striker crease for full toss)
  postSpeed: number; // m/s after bounce
  speed: number; // m/s before bounce
  wide: boolean; // outside the wide guideline (called only if the batter doesn't hit it)
  noBall: boolean; // overstepped / beamer
  quality: number; // 0-1 execution quality
  lengthCat: Length; // where it actually pitched
  lineCat: Line; // line as it reaches the batter
}

// ---------- fielding ----------

export interface Fielder {
  id: string;
  role: string; // "keeper", "slip1", "cover", "long-on" ...
  x: number;
  y: number;
  speed: number; // m/s
  reaction: number; // s
  reach: number; // m
  catching: number; // 0-1
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Timeline of what happens after the bat hits the ball, for the aerial camera. Times in real seconds from contact. */
export interface FieldPlay {
  ballPath: { t: number; x: number; y: number; z: number }[]; // until fielded / boundary / stop
  fielders: Fielder[]; // positions at contact
  chaser: null | { id: string; from: { x: number; y: number }; to: { x: number; y: number }; start: number; arrive: number; dive: boolean };
  backups: { id: string; to: { x: number; y: number } }[]; // others drift towards the ball
  catchAttempt: null | { t: number; caught: boolean; fielderId: string };
  throw: null | { from: { x: number; y: number }; to: { x: number; y: number }; start: number; end: number; toEnd: "striker" | "nonstriker" };
  runs: number; // runs completed by running (not boundaries)
  boundary: 0 | 4 | 6;
  runOut: null | { end: "striker" | "nonstriker"; t: number };
  runTimes: number[]; // completion time of each run
  duration: number; // total animation length
  overthrow: number;
}

// ---------- batting ----------

export interface ContactResult {
  kind: "middle" | "edge" | "miss" | "leave" | "defended";
  shot: ShotId | null;
  timing: Timing;
  deltaMs: number; // tap time minus ideal (game ms); negative = early
  suit: number;
  exit: null | { angle: number; speed: number; elev: number };
}

/** Everything that happened on one ball, ready to apply to the scorecard and to animate. */
export interface BallOutcome {
  delivery: Delivery;
  contact: ContactResult;
  play: FieldPlay | null; // null if the ball wasn't hit into the field
  batRuns: number;
  extras: { kind: "wd" | "nb" | "b" | "lb" | null; runs: number };
  wicket: null | { kind: DismissalKind; who: "striker" | "nonstriker"; fielder?: string; bowlerCredit: boolean };
  /** Appeal for LBW / caught behind that the umpire turned down */
  notOutAppeal?: boolean;
  /** Short words for the banner: "FOUR!", "BOWLED!", "2 runs" */
  headline: string;
  /** One line of commentary */
  text: string;
  freeHitNext: boolean;
}

// ---------- scorecard ----------

export interface BatterCard {
  idx: number;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: null | string; // "c Rao b Khan", "not out" etc.
  dismissal?: DismissalKind;
}

export interface BowlerCard {
  idx: number;
  name: string;
  style: BowlStyle;
  balls: number;
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
}

export interface BallEvent {
  label: string; // "0", "1", "4", "6", "W", "wd", "nb", "1lb"
  runs: number; // total runs added to the team
  legal: boolean;
  wicket: boolean;
  timing?: Timing;
  shot?: ShotId | null;
  delivery?: DeliveryType;
  lengthCat?: Length;
  lineCat?: Line;
  batRuns?: number;
}

export interface Innings {
  team: number; // index into MatchConfig.teams (batting side)
  runs: number;
  wickets: number;
  balls: number; // legal balls
  extras: { wd: number; nb: number; b: number; lb: number };
  batters: BatterCard[];
  bowlers: BowlerCard[];
  striker: number; // index into batters
  nonStriker: number;
  nextIn: number; // next batter index
  bowler: number; // index into bowlers (current)
  lastOverBowler: number; // index into bowlers, -1 if none
  thisOver: BallEvent[];
  overs: BallEvent[][];
  fow: { runs: number; wicket: number; over: string; name: string }[];
  partnership: { runs: number; balls: number };
  freeHit: boolean;
  target: number | null; // runs needed to win (first innings score + 1)
  complete: boolean;
  perfectStreak: number;
  boundaryStreak: number;
}

export interface MatchConfig {
  mode: ModeId;
  overs: number;
  wickets: number; // wickets that end an innings
  difficulty: DifficultyId;
  groundId: string;
  pitch: PitchType;
  time: TimeOfDay;
  teams: [TeamDef, TeamDef];
  /** who controls each team: human (player 1 / player 2) or AI */
  control: [{ who: Controller; label: string }, { who: Controller; label: string }];
  battingFirst: 0 | 1;
  captainAI: boolean; // use Claude for the AI bowler
  seed: number;
  challengeId?: string;
  /** Last Over mode: which level and which rival captain */
  lastOver?: { level: number; rivalId: string };
  /** Match Fixed: the cricket mystery (the case comes from the seed) */
  mystery?: { level: number };
  /** Challenges can start mid-match: preset score / target / balls */
  preset?: { target?: number; runs?: number; wickets?: number; balls?: number; secondInnings?: boolean; bowlerStyle?: BowlStyle; field?: FieldPreset };
}

export interface MatchResult {
  winner: 0 | 1 | null; // null = tie
  text: string; // "Mumbai Monsoons won by 4 wickets"
  margin: string;
  playerOfMatch: string;
}

export interface Match {
  config: MatchConfig;
  innings: Innings[];
  current: number;
  result: MatchResult | null;
  /** Last Over mode: how many times you read the bowler right */
  reads?: { right: number; total: number };
}

/** Summary of the human's performance in a finished match/session; feeds progression. */
export interface MatchSummary {
  mode: ModeId;
  difficulty: DifficultyId;
  won: boolean | null; // null = tie / no result / practice
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  perfects: number;
  maxPerfectStreak: number;
  maxBoundaryStreak: number;
  outs: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  hatTrick: boolean;
  wonOffLastBall: boolean;
  chased: number | null; // target chased successfully
  defended: number | null; // target defended successfully
  challengeId?: string;
  challengeStars?: number;
  tournamentWin?: boolean;
  teamScore: string; // "54/2 (2.0)"
  oppScore: string;
  resultText: string;
  date: string;
}

// ---------- AI scene contract (renderer reads, engine writes) ----------

export type CameraMode = "broadcast" | "aerial";

export type BatterAnim =
  | { kind: "stance" }
  | { kind: "shot"; shot: ShotId; start: number; timing: Timing } // start = performance.now() ms
  | { kind: "out"; start: number }
  | { kind: "celebrate"; start: number };

export interface SceneState {
  camera: CameraMode;
  groundId: string;
  time: TimeOfDay;
  pitch: PitchType;
  battingKit: { primary: string; secondary: string };
  fieldingKit: { primary: string; secondary: string };
  fielders: Fielder[];
  /** Bowler run-up: 0 = top of run-up, 1 = delivery stride / release */
  bowler: { runUp: number; style: BowlStyle; followThrough: number };
  batter: BatterAnim;
  /** Ball in world coordinates, or null when not in play */
  ball: null | { x: number; y: number; z: number; visible: boolean };
  ballTrail: Vec3[];
  /** Where the ball will pitch (shown on easier levels), null to hide */
  bounceMarker: null | { x: number; y: number };
  /** Timing guide ring around the contact point. progress: -1..0..1 (0 = perfect moment) */
  timingRing: null | { x: number; y: number; z: number; t: number; style: "full" | "minimal" };
  stumpsBroken: null | { end: "striker" | "nonstriker"; start: number };
  /** Aerial camera: positions are driven by the FieldPlay timeline */
  aerial: null | { play: FieldPlay; t: number; runnerProgress: number };
  /** Text effects drawn in the canvas (big boundary / wicket words) */
  flash: null | { text: string; color: string; start: number };
  crowdExcitement: number; // 0-1, makes the crowd bounce
  umpireSignal: null | { kind: "out" | "four" | "six" | "wide" | "noball"; start: number };
  /** Bowling mode: target zone the human is aiming at */
  aimMarker: null | { x: number; y: number };
  shake: number; // camera shake 0-1
  now: number; // performance.now() for animations
  /** Set while an action replay plays: 0..1 through the replay */
  replay?: number;
}
