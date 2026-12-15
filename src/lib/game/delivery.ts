// Turns a bowler's plan into an actual ball: speed, where it pitches, swing in the air,
// seam/spin off the pitch and bounce. Also gives the ball's position at any moment.
import { CONDITIONS, STYLE_KMH, TIME_SWING, type Difficulty } from "./config";
import { clamp, gauss, lerp } from "./random";
import type { BowlPlan, BowlStyle, Delivery, Length, Line, PitchType, TimeOfDay, Vec3 } from "./types";

/** Where the batter meets the ball (y, metres in front of the stumps). */
export const CONTACT_Y = 0.55;
/** The keeper's gloves (end of the ball's path when nobody hits it). */
export const KEEPER_Y = -12;

const TARGET_LENGTH: Record<Length, number> = { yorker: 0.7, full: 2.6, good: 5.6, short: 8.2, bouncer: 10.6 };
const TARGET_LINE: Record<Line, number> = { wide: -0.78, off: -0.26, stumps: -0.03, leg: 0.17 };
const BOUNCE_H: Record<Length, number> = { yorker: 0.12, full: 0.5, good: 0.8, short: 1.22, bouncer: 1.78 };

const isSpin = (s: BowlStyle) => s === "offspin" || s === "legspin";

export function lengthCat(bounceY: number | null): Length {
  if (bounceY === null) return "full";
  if (bounceY < 1.35) return "yorker";
  if (bounceY < 3.9) return "full";
  if (bounceY < 7) return "good";
  if (bounceY < 9.4) return "short";
  return "bouncer";
}

export function lineCat(x: number): Line {
  if (x < -0.5) return "wide";
  if (x < -0.13) return "off";
  if (x <= 0.12) return "stumps";
  return "leg";
}

export interface BowlContext {
  style: BowlStyle;
  skill: number; // bowler rating 0-100
  difficulty: Difficulty;
  pitch: PitchType;
  time: TimeOfDay;
  /** 0-1 execution: human release meter accuracy, or AI accuracy */
  accuracy: number;
  /** Human release overstepped the crease */
  overstep?: boolean;
  r: () => number;
}

export function buildDelivery(plan: BowlPlan, c: BowlContext): Delivery {
  const { r } = c;
  const cond = CONDITIONS[c.pitch];
  const move = c.difficulty.movement;
  const spin = isSpin(c.style);
  const q = clamp(c.accuracy * 0.7 + (c.skill / 100) * 0.35 - 0.05 + gauss(r, 0, 0.04), 0, 1);

  // Speed
  const [lo, hi] = STYLE_KMH[c.style];
  let kmh = lerp(lo, hi, clamp((plan.pace - 1) / 9, 0, 1));
  if (plan.type === "slower") kmh *= spin ? 0.9 : 0.77;
  if (plan.type === "arm") kmh *= 1.07;
  if (plan.type === "yorker" || plan.type === "bouncer") kmh *= 1.02;
  kmh = Math.round(kmh + gauss(r, 0, 1.6));
  const speed = (kmh / 3.6) * 0.95;

  // Intended length / line (yorkers are full, bouncers short whatever was asked)
  let length: Length = plan.length;
  if (plan.type === "yorker") length = "yorker";
  if (plan.type === "bouncer") length = "bouncer";
  let by: number | null = TARGET_LENGTH[length] + gauss(r, 0, (1 - q) * 2.1 + 0.15);
  let lineX = TARGET_LINE[plan.line] + gauss(r, 0, (1 - q) * 0.3 + 0.03);

  // Badly executed balls: full tosses and long hops
  if (q < 0.3 && r() < (0.3 - q) * 2.2) {
    if (length === "yorker" || length === "full" || r() < 0.45) by = null; // full toss
    else by = 11.6 + r() * 1.5; // long hop
  }
  if (by !== null) by = clamp(by, 0.35, 13);

  // Movement
  let swing = 0;
  let deviation = 0;
  const swingK = cond.swing * TIME_SWING[c.time] * move;
  if (plan.type === "outswing") swing = -(0.22 + 0.25 * r()) * swingK;
  else if (plan.type === "inswing") swing = (0.2 + 0.22 * r()) * swingK;
  else if (!spin) swing = gauss(r, 0, 0.05) * swingK;
  if (spin) {
    const turn = cond.spin * move;
    if (plan.type === "offbreak") deviation = (0.035 + 0.025 * r()) * turn;
    else if (plan.type === "legbreak") deviation = -(0.04 + 0.03 * r()) * turn;
    else if (plan.type === "googly") deviation = (0.035 + 0.025 * r()) * turn;
    else if (plan.type === "arm") swing = 0.06 * move;
    else deviation = gauss(r, 0, 0.012) * turn;
  } else {
    deviation = gauss(r, 0, 0.012) * cond.seam * move;
    if (plan.type === "outswing") deviation -= 0.006 * cond.seam;
    if (plan.type === "inswing") deviation += 0.006 * cond.seam;
  }

  // The plan's line is where the ball should reach the batter, so aim the pitching spot accordingly.
  const bx = by === null ? lineX : lineX - deviation * Math.max(0, by - CONTACT_Y);
  if (by === null) lineX += swing * 0.4;

  const release: Vec3 = { x: spin ? -0.42 : -0.55, y: 18.55, z: spin ? 1.95 : 2.15 };
  const lc = by === null ? "full" : by > 11.3 ? "short" : lengthCat(by);
  let bounceHeight = BOUNCE_H[lc] * cond.bounce * (spin ? 0.92 : 1) * (1 + gauss(r, 0, 0.05));
  if (by !== null && by > 11.3) bounceHeight = 0.95; // long hop sits up
  const airTime = (release.y - (by ?? CONTACT_Y)) / speed;
  const postSpeed = speed * (spin ? 0.88 : 0.86);

  const d: Delivery = {
    plan,
    style: c.style,
    kmh,
    release,
    bounce: by === null ? null : { x: bx, y: by },
    swing,
    deviation,
    bounceHeight,
    airTime,
    postSpeed,
    speed,
    wide: false,
    noBall: false,
    quality: q,
    lengthCat: lc,
    lineCat: "stumps",
    fullTossX: by === null ? lineX : undefined,
  };
  const atBat = ballAt(d, timeAtY(d, CONTACT_Y));
  d.lineCat = lineCat(atBat.x);
  d.wide = atBat.x < -1.0 || atBat.x > 0.78 || atBat.z > 2.15;
  d.noBall = Boolean(c.overstep) || (by === null && atBat.z > 1.25) || r() < 0.008 * (1 - q);
  return d;
}

/** Ball position at real time t (seconds since release). Continues past the stumps towards the keeper. */
export function ballAt(d: Delivery, t: number): Vec3 {
  const { release: R } = d;
  if (!d.bounce) {
    // Full toss: dips to waist/knee height at the batter, keeps going
    const u = t / d.airTime;
    const y = R.y + (CONTACT_Y - R.y) * u;
    const endX = TARGET_X(d);
    const x = R.x + (endX - d.swing - R.x) * u + d.swing * u * u;
    const zEnd = 0.85;
    const z = Math.max(0, R.z + (zEnd - R.z) * u + 0.3 * 4 * u * (1 - u) * (u <= 1 ? 1 : 0));
    return { x, y, z };
  }
  const { x: bx, y: by } = d.bounce;
  if (t <= d.airTime) {
    const u = t / d.airTime;
    const y = R.y + (by - R.y) * u;
    const x = R.x + (bx - d.swing - R.x) * u + d.swing * u * u;
    const loop = d.style === "offspin" || d.style === "legspin" ? 0.62 : d.plan.type === "slower" ? 0.32 : 0.06;
    const z = R.z * (1 - u) + loop * 4 * u * (1 - u);
    return { x, y, z: Math.max(0, z) };
  }
  const w = (t - d.airTime) * d.postSpeed;
  const y = by - w;
  const x = bx + d.deviation * w;
  const rise = Math.max(by - CONTACT_Y, 0.6);
  const phase = clamp(w / rise, 0, 1.7) * (Math.PI / 2);
  const z = d.bounceHeight * Math.sin(phase) + (w / rise > 1.7 ? -0.25 * (w / rise - 1.7) : 0);
  return { x, y, z: Math.max(0.02, z) };
}

function TARGET_X(d: Delivery): number {
  return d.bounce ? d.bounce.x : (d.fullTossX ?? TARGET_LINE[d.plan.line]);
}

/** Real time (s) at which the ball reaches distance y from the striker's stumps. */
export function timeAtY(d: Delivery, y: number): number {
  const R = d.release;
  if (!d.bounce) return ((R.y - y) / (R.y - CONTACT_Y)) * d.airTime;
  const by = d.bounce.y;
  if (y >= by) return ((R.y - y) / (R.y - by)) * d.airTime;
  return d.airTime + (by - y) / d.postSpeed;
}

/** Time the ball would reach the keeper (end of its path). */
export const endTime = (d: Delivery) => timeAtY(d, KEEPER_Y);

/** Would the ball hit the stumps? Also returns whether the pads were in the way (for LBW). */
export function stumpsCheck(d: Delivery): { hitting: boolean; umpiresCall: boolean; pad: boolean; padInLine: boolean; pitchedOutsideLeg: boolean } {
  const s = ballAt(d, timeAtY(d, 0));
  const p = ballAt(d, timeAtY(d, 0.42));
  const ax = Math.abs(s.x);
  const hitting = ax <= 0.13 && s.z <= 0.76;
  const umpiresCall = hitting && (ax > 0.095 || s.z > 0.69);
  const pad = p.x > -0.16 && p.x < 0.34 && p.z <= 0.62;
  const padInLine = p.x >= -0.13 && p.x <= 0.13;
  const pitchedOutsideLeg = d.bounce !== null && d.bounce.x > 0.14 && d.bounce.y < 9;
  return { hitting, umpiresCall, pad, padInLine, pitchedOutsideLeg };
}
