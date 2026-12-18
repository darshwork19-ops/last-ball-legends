// Batting: timing windows, how well a shot suits a ball, and what happens at the moment of contact.
import { SHOT, SHOTS_CONFIG, TIMING_MS, type Difficulty } from "./config";
import { CONTACT_Y, ballAt, timeAtY } from "./delivery";
import { clamp, gauss } from "./random";
import type { ContactResult, Delivery, Length, Line, ShotId, Timing } from "./types";

export function windows(d: Difficulty) {
  return {
    perfect: TIMING_MS.perfect * d.window,
    good: TIMING_MS.good * d.window,
    early: TIMING_MS.early * d.window,
    late: TIMING_MS.late * d.window,
  };
}

/** deltaMs: tap time minus the ideal moment, in game milliseconds (negative = early). */
export function classifyTiming(deltaMs: number, d: Difficulty): Timing {
  const w = windows(d);
  const a = Math.abs(deltaMs);
  if (a <= w.perfect) return "perfect";
  if (a <= w.good) return "good";
  if (deltaMs < 0 && a <= w.early) return "early";
  if (deltaMs > 0 && a <= w.late) return "late";
  return "miss";
}

/** Ideal contact moment in real seconds after release. */
export const idealContact = (d: Delivery) => timeAtY(d, CONTACT_Y);

const isSpin = (d: Delivery) => d.style === "offspin" || d.style === "legspin";

/** 0 (wrong shot) .. 1 (textbook) for this shot against this ball as it actually arrives. */
export function suitability(shot: ShotId, d: Delivery): number {
  const L: Length = d.bounce === null ? "full" : d.lengthCat;
  const N: Line = d.lineCat;
  const spin = isSpin(d);
  const fullToss = d.bounce === null;
  const h = ballAt(d, idealContact(d)).z;

  if (fullToss) {
    const ft: Record<ShotId, number> = { defend: 0.8, straight: 0.95, cover: N === "off" || N === "wide" ? 0.95 : 0.6, flick: N === "leg" || N === "stumps" ? 0.95 : 0.5, pull: h > 0.8 ? 0.9 : 0.5, hook: 0.3, sweep: 0.4, lofted: 1, cut: N === "wide" ? 0.85 : 0.4, reverse: 0.3 };
    return ft[shot];
  }
  switch (shot) {
    case "defend":
      return L === "bouncer" ? 0.55 : N === "wide" ? 0.9 : 0.85;
    case "straight":
      if (L === "yorker" || L === "full") return N === "stumps" ? 1 : N === "off" ? 0.72 : N === "leg" ? 0.6 : 0.3;
      if (L === "good") return N === "stumps" ? 0.62 : 0.42;
      return 0.1;
    case "cover":
      if (L === "full") return N === "off" ? 1 : N === "wide" ? 0.9 : N === "stumps" ? 0.5 : 0.18;
      if (L === "yorker") return N === "off" || N === "wide" ? 0.68 : 0.3;
      if (L === "good") return N === "off" || N === "wide" ? 0.72 : 0.35;
      if (L === "short") return N === "wide" ? 0.62 : 0.28; // cut-ish
      return 0.06;
    case "flick":
      if (L === "full" || L === "yorker") return N === "leg" ? 1 : N === "stumps" ? 0.78 : 0.18;
      if (L === "good") return N === "leg" ? 0.82 : N === "stumps" ? 0.55 : 0.15;
      return 0.3;
    case "pull":
      if (L === "short") return N === "wide" ? 0.6 : 1;
      if (L === "bouncer") return h > 1.6 ? 0.45 : 0.8;
      if (L === "good") return spin ? 0.3 : 0.38;
      return 0.08;
    case "hook":
      if (L === "bouncer") return N === "wide" ? 0.55 : 1;
      if (L === "short") return h > 1.1 ? 0.75 : 0.5;
      return 0.06;
    case "sweep":
      if (spin) {
        if (L === "full" || L === "good") return N === "leg" || N === "stumps" ? 1 : N === "off" ? 0.72 : 0.4;
        return 0.25;
      }
      if (L === "full" && N === "leg") return 0.45;
      return 0.12;
    case "cut":
      if (L === "short") return N === "wide" ? 1 : N === "off" ? 0.85 : 0.22;
      if (L === "good") return N === "wide" ? 0.78 : N === "off" ? 0.5 : 0.12;
      if (L === "bouncer") return N === "wide" ? 0.62 : 0.15;
      if (L === "full") return N === "wide" ? 0.5 : 0.1;
      return 0.05;
    case "reverse":
      if (spin) {
        if (L === "full" || L === "good") return N === "off" || N === "wide" ? 0.88 : N === "stumps" ? 0.62 : 0.3;
        return 0.2;
      }
      return L === "full" && N === "wide" ? 0.3 : 0.08;
    case "lofted":
      if (L === "full") return spin || d.plan.type === "slower" ? 1 : 0.9;
      if (L === "good") return spin ? 0.8 : 0.7;
      if (L === "yorker") return 0.25;
      if (L === "short") return 0.22;
      return 0.08;
  }
}

/** Best shot for the one-button HIT: never a risky aerial shot. */
export function bestShot(d: Delivery): ShotId {
  let best: ShotId = "defend";
  let score = 0;
  for (const s of SHOTS_CONFIG) {
    if (s.aerial || s.id === "defend") continue;
    const v = suitability(s.id, d);
    if (v > score) {
      score = v;
      best = s.id;
    }
  }
  // Pull is fine for short balls even though it's "aerial"
  if (suitability("pull", d) > Math.max(score, 0.85)) return "pull";
  return score >= 0.6 ? best : "defend";
}

export const HUMAN_BOOST = { perfect: 1.35, good: 1.2 };
const POWER: Record<Timing, number> = { perfect: 1, good: 0.82, early: 0.56, late: 0.52, miss: 0 };
const EDGE: Record<Timing, number> = { perfect: 0.04, good: 0.15, early: 0.42, late: 0.5, miss: 1 };

export interface ContactCtx {
  diff: Difficulty;
  batSkill: number; // 0-100
  r: () => number;
  /** degrees added to the shot's direction (arrow-key lofts over cover / midwicket) */
  aim?: number;
  /** The human batter: timing well is rewarded with real power, so a perfect shot goes for four or six. */
  human?: boolean;
}

export type ArrowDir = "left" | "right" | "up" | "down";

/**
 * Arrow-key batting: the arrow says where to hit it, Loft says along the ground or in the air,
 * and the game picks the proper shot for that ball. Left = leg side, right = off side (right-hander).
 */
export function arrowShot(dir: ArrowDir, loft: boolean, d: Delivery): { shot: ShotId; aim: number } {
  if (dir === "down") return { shot: "defend", aim: 0 };
  const L = d.bounce === null ? "full" : d.lengthCat;
  const spin = isSpin(d);
  const pickBest = (ids: ShotId[]) => ids.reduce((a, b) => (suitability(b, d) > suitability(a, d) ? b : a));
  if (dir === "up") return { shot: loft ? "lofted" : "straight", aim: 0 };
  if (dir === "left") {
    if (loft) {
      if (L === "bouncer") return { shot: "hook", aim: 0 };
      if (L === "short") return { shot: "pull", aim: 0 };
      return { shot: "lofted", aim: 42 }; // over midwicket
    }
    return { shot: pickBest(spin ? ["flick", "sweep", "pull"] : ["flick", "pull"]), aim: 0 };
  }
  // right / off side
  if (loft) return { shot: "lofted", aim: -40 }; // over cover
  return { shot: pickBest(spin ? ["cover", "cut", "reverse"] : ["cover", "cut"]), aim: 0 };
}

/** Which arrow (and Loft or not) suits the suggested shot, for the on-screen hint. */
export function arrowFor(shot: ShotId): { dir: ArrowDir; loft: boolean } {
  if (shot === "defend") return { dir: "down", loft: false };
  if (shot === "straight") return { dir: "up", loft: false };
  if (shot === "lofted") return { dir: "up", loft: true };
  if (shot === "hook") return { dir: "left", loft: true };
  if (shot === "flick" || shot === "sweep" || shot === "pull") return { dir: "left", loft: false };
  return { dir: "right", loft: false };
}

/** What happens when the batter plays `shot` with timing error `deltaMs` (null = no shot offered). */
export function contact(d: Delivery, shot: ShotId | null, deltaMs: number | null, c: ContactCtx): ContactResult {
  const { r } = c;
  if (shot === null || deltaMs === null) {
    return { kind: "leave", shot: null, timing: "miss", deltaMs: 0, suit: 0, exit: null };
  }
  const timing = classifyTiming(deltaMs, c.diff);
  const suit = suitability(shot, d);
  if (timing === "miss") return { kind: "miss", shot, timing, deltaMs, suit, exit: null };

  const cfg = SHOT[shot];
  const w = windows(c.diff);
  const movement = Math.min(1, Math.abs(d.swing) * 1.6 + Math.abs(d.deviation) * 8);
  const skill = c.batSkill / 100;

  // Play and miss: wrong shot, poor timing, or a ball that moved late
  const missP = clamp((0.42 - suit) * 1.1, 0, 0.45) * (timing === "perfect" ? 0.2 : timing === "good" ? 0.55 : 1) + movement * 0.08 * (timing === "perfect" ? 0.3 : 1);
  if (shot !== "defend" && r() < missP) return { kind: "miss", shot, timing, deltaMs, suit, exit: null };

  // Edge
  const edgeP = (1 - suit) * EDGE[timing] * (0.8 + movement * 0.6) * (1.15 - skill * 0.3);
  const edged = r() < edgeP;

  // Direction: early = pulled round to the leg side, late = steered to the off side / finer
  const norm = deltaMs < 0 ? deltaMs / w.early : deltaMs / w.late; // -1..1
  let angle = cfg.angle + (c.aim ?? 0) - norm * 34;
  if (d.lineCat === "wide") angle -= 12;
  if (d.lineCat === "leg") angle += 10;
  angle += gauss(r, 0, shot === "defend" ? 18 : 7);

  if (shot === "defend") {
    const speed = (timing === "perfect" ? 9 : 6) * (0.7 + r() * 0.5);
    return { kind: edged ? "edge" : "defended", shot, timing, deltaMs, suit, exit: { angle: edged ? -165 + r() * 20 : angle, speed: edged ? 11 : speed, elev: edged ? 8 + r() * 10 : -6 } };
  }

  if (edged) {
    const thin = r() < 0.6;
    const offSide = cfg.angle <= 10; // drives and lofts take the outside edge
    const eAngle = thin ? (offSide ? -(150 + r() * 25) : 150 + r() * 25) : angle + (offSide ? -45 : 45);
    const eSpeed = (d.speed * (thin ? 0.42 : 0.3) + cfg.speed * 0.25) * (0.8 + r() * 0.4);
    return { kind: "edge", shot, timing, deltaMs, suit, exit: { angle: eAngle, speed: eSpeed, elev: thin ? 4 + r() * 14 : 6 + r() * 14 } };
  }

  // Middled
  let speed = cfg.speed * POWER[timing] * (0.55 + 0.45 * suit) * (0.86 + 0.14 * skill) * (1 + (d.kmh - 120) / 900) * (0.95 + r() * 0.1);
  let elev = cfg.elev + gauss(r, 0, 3.5);
  if ((timing === "early" || timing === "late") && cfg.aerial) elev += 12 + r() * 10; // skied
  if (!cfg.aerial && (timing === "early" || timing === "late") && r() < 0.28) elev += 7 + r() * 9; // uppish
  if (shot === "lofted" && timing === "perfect") {
    elev = 29 + r() * 7;
    speed *= 1.12;
  }
  // a well-hit (not perfect) loft still carries: it should be four-or-six territory, not a sitter
  if (shot === "lofted" && timing === "good") {
    elev = 24 + r() * 8;
    speed *= 1.12;
  }
  if ((shot === "pull" || shot === "hook") && timing === "perfect") {
    speed *= 1.08;
    elev += 6;
  }
  if (d.lengthCat === "yorker" && shot !== "straight" && shot !== "flick") speed *= 0.7; // jammed
  // The player's reward: timing it well should feel like it, whatever the physics says
  if (c.human) {
    const boost = timing === "perfect" ? HUMAN_BOOST.perfect : timing === "good" ? HUMAN_BOOST.good : 1;
    speed *= boost;
    if (shot === "lofted" && timing === "perfect") elev = 31 + r() * 5;
  }
  return { kind: "middle", shot, timing, deltaMs, suit, exit: { angle, speed, elev: Math.max(0, elev) } };
}

// ---------- AI batter (when the human bowls, and in simulations) ----------

export interface AiBatSituation {
  aggression: number; // 0 (block) .. 1 (slog)
  skill: number; // 0-1 (difficulty + rating)
  /** spread of timing errors, 1 = normal; simulated computer-v-computer games use a steadier hand */
  steadiness?: number;
}

export function aiBat(d: Delivery, s: AiBatSituation, diff: Difficulty, r: () => number): { shot: ShotId | null; deltaMs: number | null } {
  // Reads the ball correctly most of the time; slower balls and googlies fool weaker batters
  const deceptive = d.plan.type === "slower" || d.plan.type === "googly" || d.plan.type === "arm";
  const readP = clamp(0.55 + s.skill * 0.42 - (deceptive ? 0.22 : 0) - d.quality * 0.18, 0.2, 0.97);
  const read = r() < readP;
  // Leave wide balls sometimes
  if (d.lineCat === "wide" && s.aggression < 0.6 && r() < 0.5) return { shot: null, deltaMs: null };

  const options = SHOTS_CONFIG.map((cfg) => {
    let v = suitability(cfg.id, d);
    // misread: a half-guess that still leans on what the ball looked like, not a random slog
    if (!read) v = v * 0.5 + 0.2 + r() * 0.3;
    // the sweeps are spin shots; good batters don't try them against pace
    if ((cfg.id === "sweep" || cfg.id === "reverse") && !(d.style === "offspin" || d.style === "legspin")) v *= 0.35;
    let score = v ** (4 + s.skill * 6);
    if (cfg.id === "defend") score *= 1.4 - s.aggression * 1.3;
    if (cfg.aerial) score *= 0.22 + s.aggression * 1.25;
    if (cfg.id === "lofted" && s.aggression > 0.75) score *= 1.5;
    // the high-risk shots are for when the game demands them
    if (cfg.id === "lofted" && s.aggression < 0.6) score *= 0.45;
    if (cfg.id === "reverse") score *= 0.25 + s.aggression * 0.4;
    if (cfg.id === "sweep") score *= 0.5 + s.aggression * 0.4;
    return { id: cfg.id, score: Math.max(0.0001, score) };
  });
  const total = options.reduce((t, o) => t + o.score, 0);
  let pickV = r() * total;
  let shot: ShotId = "defend";
  for (const o of options) {
    pickV -= o.score;
    if (pickV <= 0) {
      shot = o.id;
      break;
    }
  }
  const w = windows(diff);
  const sd = (88 - s.skill * 60) * (0.75 + d.quality * 0.5) * (s.steadiness ?? 1);
  const bias = (deceptive && !read ? -w.good * 1.4 : 0) + (d.kmh > 140 ? w.perfect * 0.6 : 0);
  return { shot, deltaMs: gauss(r, bias, sd) };
}

/** Situation-based aggression for an AI batting side. */
export function aiAggression(args: { ballsLeft: number; runsNeeded: number | null; wicketsLeft: number; overs: number; ballsBowled: number }): number {
  const { ballsLeft, runsNeeded, wicketsLeft, overs, ballsBowled } = args;
  const total = overs * 6;
  let a: number;
  if (overs >= 10) {
    // T20 shape: go hard in the powerplay, rotate the strike in the middle overs, cut loose at the death
    const pp = Math.round(total * 0.3);
    a = ballsBowled < pp ? 0.42 : ballsLeft <= total * 0.25 ? 0.66 : 0.26;
    // wickets in hand buy licence to attack; losing them early means rebuilding
    const ballsPerWicket = ballsLeft / Math.max(1, wicketsLeft);
    if (ballsPerWicket > 14) a -= 0.15;
    else if (ballsPerWicket < 6) a += 0.1;
  } else {
    a = 0.45 + (overs <= 2 ? 0.2 : 0);
    if (ballsLeft <= Math.max(6, total * 0.3)) a += 0.2; // death overs
  }
  if (runsNeeded !== null) {
    const rr = runsNeeded / Math.max(1, ballsLeft);
    a += clamp((rr - 1.3) * 0.25, -0.25, 0.4);
  }
  if (wicketsLeft <= 1) a -= 0.2;
  return clamp(a, 0.1, 0.95);
}
