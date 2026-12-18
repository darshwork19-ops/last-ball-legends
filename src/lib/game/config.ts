// Static game data: difficulties, shots, deliveries, grounds, cosmetics, formats.
import type { BowlStyle, DeliveryType, DifficultyId, FieldPreset, PitchType, ShotId, TimeOfDay } from "./types";

export const GAME_NAME = "Find the Fixer";
export const GAME_TAGLINE = "A cricket mystery. Someone fixed the final. Bat, spot the signals, name the fixer.";

/** How long the client waits for the AI captain before the rule bowler takes the ball. */
export const AI_TIMEOUT_MS = 2000;

// ---------- difficulty ----------

export interface Difficulty {
  id: DifficultyId;
  name: string;
  blurb: string;
  /** Game time = real time × timeScale (bigger = slower, easier to react) */
  timeScale: number;
  /** Multiplies the timing windows */
  window: number;
  /** Extra timing forgiveness for the human batter only (computer batters don't get it) */
  assist: number;
  /** Fielder speed / catching multipliers */
  fieldSpeed: number;
  catching: number;
  /** AI bowler: chance to exploit the batter's weakness, execution accuracy (0-1), movement multiplier */
  aiSmart: number;
  aiAccuracy: number;
  movement: number;
  /** AI batter skill when the human bowls (0-1) */
  aiBat: number;
  bounceMarker: boolean;
  ring: "full" | "minimal" | "none";
  xpMult: number;
  coinMult: number;
}

export const DIFFICULTIES: Difficulty[] = [
  { id: "rookie", name: "Rookie", blurb: "Slow balls, big timing window, landing marker on.", timeScale: 2.5, window: 1.9, assist: 1.6, fieldSpeed: 0.85, catching: 0.7, aiSmart: 0.1, aiAccuracy: 0.55, movement: 0.4, aiBat: 0.2, bounceMarker: true, ring: "full", xpMult: 0.6, coinMult: 0.6 },
  { id: "amateur", name: "Amateur", blurb: "A fair contest for new players.", timeScale: 2.15, window: 1.5, assist: 1.45, fieldSpeed: 0.92, catching: 0.78, aiSmart: 0.25, aiAccuracy: 0.65, movement: 0.6, aiBat: 0.35, bounceMarker: true, ring: "full", xpMult: 0.8, coinMult: 0.8 },
  { id: "semipro", name: "Semi-Pro", blurb: "Club cricket. Bowlers start to plan.", timeScale: 1.9, window: 1.2, assist: 1.3, fieldSpeed: 1, catching: 0.85, aiSmart: 0.45, aiAccuracy: 0.75, movement: 0.8, aiBat: 0.5, bounceMarker: true, ring: "full", xpMult: 1, coinMult: 1 },
  { id: "pro", name: "Pro", blurb: "Real pace and movement. No landing marker.", timeScale: 1.7, window: 1, assist: 1.2, fieldSpeed: 1.05, catching: 0.9, aiSmart: 0.65, aiAccuracy: 0.84, movement: 1, aiBat: 0.65, bounceMarker: false, ring: "full", xpMult: 1.25, coinMult: 1.2 },
  { id: "legend", name: "Legend", blurb: "Bowlers read your game. Minimal timing guide.", timeScale: 1.5, window: 0.82, assist: 1.1, fieldSpeed: 1.1, catching: 0.94, aiSmart: 0.82, aiAccuracy: 0.9, movement: 1.15, aiBat: 0.8, bounceMarker: false, ring: "minimal", xpMult: 1.6, coinMult: 1.5 },
  { id: "ultimate", name: "Ultimate", blurb: "International pace. No guides at all.", timeScale: 1.32, window: 0.68, assist: 1.0, fieldSpeed: 1.15, catching: 0.97, aiSmart: 0.95, aiAccuracy: 0.95, movement: 1.3, aiBat: 0.92, bounceMarker: false, ring: "none", xpMult: 2, coinMult: 2 },
];

export const difficulty = (id: DifficultyId): Difficulty => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[2];

/** Base timing windows in game milliseconds, before the difficulty multiplier. */
export const TIMING_MS = { perfect: 32, good: 75, early: 240, late: 95 };

// ---------- shots ----------

export interface ShotConfig {
  id: ShotId;
  name: string;
  key: string;
  hint: string;
  aerial: boolean; // goes in the air by design (higher reward, higher risk)
  angle: number; // base direction, degrees (0 = straight, + = leg side)
  speed: number; // base exit speed m/s
  elev: number; // base launch angle, degrees
}

export const SHOTS_CONFIG: ShotConfig[] = [
  { id: "defend", name: "Defend", key: "2", hint: "Survive anything", aerial: false, angle: 0, speed: 7, elev: -6 },
  { id: "straight", name: "Straight Drive", key: "5", hint: "Full, on the stumps", aerial: false, angle: 2, speed: 31, elev: -4 },
  { id: "cover", name: "Cover Drive", key: "9", hint: "Full, outside off", aerial: false, angle: -52, speed: 31, elev: -4 },
  { id: "flick", name: "Flick", key: "7", hint: "Full, on the pads", aerial: false, angle: 48, speed: 28, elev: -3 },
  { id: "pull", name: "Pull", key: "4", hint: "Short, waist high", aerial: true, angle: 78, speed: 32, elev: 14 },
  { id: "hook", name: "Hook", key: "4", hint: "Bouncers, head high", aerial: true, angle: 118, speed: 31, elev: 26 },
  { id: "sweep", name: "Sweep", key: "1", hint: "Spinners, leg side", aerial: false, angle: 96, speed: 26, elev: -2 },
  { id: "lofted", name: "Loft", key: "8", hint: "Full balls, for six", aerial: true, angle: 4, speed: 34, elev: 31 },
  { id: "cut", name: "Cut", key: "6", hint: "Short and wide of off", aerial: false, angle: -96, speed: 30, elev: -3 },
  { id: "reverse", name: "Reverse Sweep", key: "3", hint: "Spinners, off side", aerial: false, angle: -128, speed: 24, elev: -1 },
];

export const SHOT = Object.fromEntries(SHOTS_CONFIG.map((s) => [s.id, s])) as Record<ShotId, ShotConfig>;
export const SHOT_NAME = Object.fromEntries(SHOTS_CONFIG.map((s) => [s.id, s.name])) as Record<ShotId, string>;

// ---------- bowling ----------

export const DELIVERY_NAME: Record<DeliveryType, string> = {
  stock: "Good length",
  yorker: "Yorker",
  bouncer: "Bouncer",
  slower: "Slower ball",
  outswing: "Outswinger",
  inswing: "Inswinger",
  offbreak: "Off-break",
  legbreak: "Leg-break",
  googly: "Googly",
  arm: "Arm ball",
};

export const STYLE_DELIVERIES: Record<BowlStyle, DeliveryType[]> = {
  pace: ["stock", "yorker", "bouncer", "slower"],
  swing: ["outswing", "inswing", "yorker", "bouncer", "slower"],
  offspin: ["offbreak", "arm", "stock"],
  legspin: ["legbreak", "googly", "stock"],
};

export const STYLE_NAME: Record<BowlStyle, string> = { pace: "Fast", swing: "Swing", offspin: "Off-spin", legspin: "Leg-spin" };

/** Top speed in km/h at effort 10 for each style (effort scales it down). */
export const STYLE_KMH: Record<BowlStyle, [number, number]> = {
  pace: [128, 152],
  swing: [122, 142],
  offspin: [78, 94],
  legspin: [76, 92],
};

export const FIELD_NAME: Record<FieldPreset, string> = {
  attacking: "Attacking",
  balanced: "Balanced",
  defensive: "Boundary riders",
  legtrap: "Leg-side trap",
  spin: "Spin field",
};

// ---------- formats ----------

export interface FormatConfig {
  overs: number;
  wickets: number;
  name: string;
}

export const FORMATS: FormatConfig[] = [
  { overs: 1, wickets: 2, name: "Super Over" },
  { overs: 2, wickets: 3, name: "2 Overs" },
  { overs: 5, wickets: 5, name: "5 Overs" },
  { overs: 10, wickets: 10, name: "10 Overs" },
];

export const maxOversPerBowler = (overs: number) => Math.max(1, Math.ceil(overs / 5));

// ---------- grounds & conditions ----------

export interface GroundConfig {
  id: string;
  name: string;
  city: string;
  /** Boundary half-axes in metres: square (x) and straight (y) */
  boundary: { x: number; y: number };
  defaultTime: TimeOfDay;
  pitchBias: PitchType;
  standColor: string; // seat colour
  roof: boolean;
  capacity: string;
  cost: number; // coins to unlock (0 = free)
  outfield: [string, string]; // mowing stripes
}

export const GROUNDS: GroundConfig[] = [
  { id: "riverside", name: "Riverside Oval", city: "Pune", boundary: { x: 64, y: 70 }, defaultTime: "day", pitchBias: "flat", standColor: "#2f5d8a", roof: false, capacity: "38,000", cost: 0, outfield: ["#3f8f3a", "#4a9c41"] },
  { id: "harbour", name: "Harbour Lights Stadium", city: "Mumbai", boundary: { x: 62, y: 68 }, defaultTime: "night", pitchBias: "flat", standColor: "#8a2f3e", roof: true, capacity: "52,000", cost: 300, outfield: ["#2f7f35", "#38893d"] },
  { id: "highland", name: "Highland Park", city: "Dharamshala", boundary: { x: 60, y: 66 }, defaultTime: "overcast", pitchBias: "green", standColor: "#3d6b4a", roof: false, capacity: "23,000", cost: 500, outfield: ["#35873b", "#3f9445"] },
  { id: "desert", name: "Desert Bowl", city: "Jodhpur", boundary: { x: 66, y: 72 }, defaultTime: "dusk", pitchBias: "dry", standColor: "#b0783a", roof: false, capacity: "30,000", cost: 800, outfield: ["#6c9a3c", "#77a545"] },
  { id: "colonial", name: "Grand Colonial Ground", city: "Kolkata", boundary: { x: 65, y: 71 }, defaultTime: "dusk", pitchBias: "dry", standColor: "#5a3d8a", roof: true, capacity: "66,000", cost: 1200, outfield: ["#3a8a3c", "#459647"] },
];

export const ground = (id: string) => GROUNDS.find((g) => g.id === id) ?? GROUNDS[0];

export const PITCH_NAME: Record<PitchType, string> = { flat: "Flat track", green: "Green seamer", dry: "Dry turner" };
export const PITCH_INFO: Record<PitchType, string> = {
  flat: "True bounce. Good for batting.",
  green: "Grass on top. Pace and swing bowlers get extra movement.",
  dry: "Cracks and dust. Spinners turn it sharply.",
};
export const TIME_NAME: Record<TimeOfDay, string> = { day: "Day", dusk: "Twilight", night: "Floodlights", overcast: "Overcast" };

/** Movement multipliers by condition: swing in the air, seam off the pitch, spin off the pitch. */
export const CONDITIONS: Record<PitchType, { swing: number; seam: number; spin: number; bounce: number }> = {
  flat: { swing: 0.8, seam: 0.7, spin: 0.75, bounce: 1 },
  green: { swing: 1.2, seam: 1.5, spin: 0.7, bounce: 1.08 },
  dry: { swing: 0.8, seam: 0.8, spin: 1.55, bounce: 0.94 },
};
export const TIME_SWING: Record<TimeOfDay, number> = { day: 1, dusk: 1.1, night: 1.15, overcast: 1.35 };

// ---------- cosmetics (earned with coins; never affect gameplay) ----------

export interface KitConfig {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  cost: number;
}

export const KITS: KitConfig[] = [
  { id: "royal", name: "Royal Blue", primary: "#1f4fa8", secondary: "#f2b705", cost: 0 },
  { id: "sunrise", name: "Sunrise", primary: "#f28c28", secondary: "#1d2b53", cost: 150 },
  { id: "emerald", name: "Emerald", primary: "#13856b", secondary: "#f4f1de", cost: 150 },
  { id: "crimson", name: "Crimson", primary: "#b3202c", secondary: "#f6d743", cost: 250 },
  { id: "midnight", name: "Midnight", primary: "#1b1f3b", secondary: "#4fd1c5", cost: 250 },
  { id: "classic", name: "Test Whites", primary: "#f4f1e8", secondary: "#1f3a6b", cost: 400 },
  { id: "violet", name: "Violet Storm", primary: "#5b2a86", secondary: "#ffcc33", cost: 400 },
  { id: "gold", name: "Champion Gold", primary: "#c9a227", secondary: "#111111", cost: 900 },
];

export interface BatConfig {
  id: string;
  name: string;
  sticker: string;
  grip: string;
  cost: number;
}

export const BATS: BatConfig[] = [
  { id: "plain", name: "Club Willow", sticker: "#c0392b", grip: "#222", cost: 0 },
  { id: "thunder", name: "Thunder", sticker: "#f1c40f", grip: "#1f4fa8", cost: 200 },
  { id: "blade", name: "Black Blade", sticker: "#111111", grip: "#e74c3c", cost: 350 },
  { id: "ocean", name: "Ocean", sticker: "#1abc9c", grip: "#0b3d5c", cost: 350 },
  { id: "legend", name: "Legend Gold", sticker: "#d4af37", grip: "#111111", cost: 1000 },
];

export const AVATAR_SKIN = ["#f1c9a5", "#d9a37a", "#b97d53", "#8d5a3b", "#5e3a24"];
