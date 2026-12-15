// The rule-based AI captain/bowler. It reads the batter's history and the match situation.
// Used directly on easier levels and as the fallback when Claude is slow or unavailable.
import { STYLE_DELIVERIES, type Difficulty } from "./config";
import { pick } from "./random";
import type { BallEvent, BowlPlan, BowlStyle, DeliveryType, FieldPreset, Length, Line } from "./types";

export interface BowlSituation {
  style: BowlStyle;
  difficulty: Difficulty;
  history: BallEvent[]; // this batter-side's recent balls (most recent last)
  ballsLeft: number;
  totalBalls: number;
  runsNeeded: number | null;
  wicketsLeft: number;
  pitch: "flat" | "green" | "dry";
}

export interface Weakness {
  weakLengths: Length[];
  strongLengths: Length[];
  weakTypes: DeliveryType[];
  strongTypes: DeliveryType[];
  timing: "early" | "late" | "balanced";
  strikeRate: number;
  lastBoundary: BallEvent | null;
}

export function analyse(history: BallEvent[]): Weakness {
  const byLen = new Map<Length, { v: number; n: number }>();
  const byType = new Map<DeliveryType, { v: number; n: number }>();
  let early = 0;
  let late = 0;
  for (const b of history) {
    if (!b.lengthCat || !b.delivery) continue;
    const v = (b.batRuns ?? 0) - (b.wicket ? 8 : 0) - (b.timing === "miss" ? 1 : 0);
    const l = byLen.get(b.lengthCat) ?? { v: 0, n: 0 };
    l.v += v;
    l.n++;
    byLen.set(b.lengthCat, l);
    const t = byType.get(b.delivery) ?? { v: 0, n: 0 };
    t.v += v;
    t.n++;
    byType.set(b.delivery, t);
    if (b.timing === "early") early++;
    if (b.timing === "late" || (b.timing === "miss" && b.shot)) late++;
  }
  const avg = <K,>(m: Map<K, { v: number; n: number }>) => [...m.entries()].map(([k, s]) => [k, s.v / s.n] as const).sort((a, b) => a[1] - b[1]);
  const lens = avg(byLen);
  const types = avg(byType);
  const recent = history.slice(-6);
  const runs = recent.reduce((t, b) => t + (b.batRuns ?? 0), 0);
  const lastBoundary = [...history].reverse().find((b) => (b.batRuns ?? 0) >= 4) ?? null;
  return {
    weakLengths: lens.filter(([, v]) => v < 1).map(([k]) => k),
    strongLengths: lens.filter(([, v]) => v >= 3).map(([k]) => k),
    weakTypes: types.filter(([, v]) => v < 1).map(([k]) => k),
    strongTypes: types.filter(([, v]) => v >= 3).map(([k]) => k),
    timing: early > late + 1 ? "early" : late > early + 1 ? "late" : "balanced",
    strikeRate: recent.length ? Math.round((runs / recent.length) * 100) : 0,
    lastBoundary,
  };
}

const LENGTH_FOR: Partial<Record<DeliveryType, Length>> = { yorker: "yorker", bouncer: "bouncer" };

export function rulePlan(s: BowlSituation, r: () => number): BowlPlan {
  const w = analyse(s.history);
  const options = STYLE_DELIVERIES[s.style];
  const spin = s.style === "offspin" || s.style === "legspin";
  const death = s.ballsLeft <= Math.max(6, s.totalBalls * 0.3);
  const pressure = s.runsNeeded !== null && s.runsNeeded / Math.max(1, s.ballsLeft) > 1.6;
  const smart = r() < s.difficulty.aiSmart;
  let type: DeliveryType;
  let reason: string;

  if (smart && w.weakTypes.length && r() < 0.6) {
    const t = w.weakTypes.find((x) => options.includes(x));
    type = t ?? pick(options, r);
    reason = t ? `Struggling against the ${t}; go back to it.` : "Keep him guessing.";
  } else if (death && !spin) {
    type = pick(options.filter((o) => o === "yorker" || o === "slower" || o === "bouncer"), r);
    reason = type === "bouncer" ? "Death overs: surprise bouncer with a leg-side trap." : type === "slower" ? "Death overs: take the pace off." : "Death overs: hit the blockhole.";
  } else {
    type = pick(options, r);
    reason = "Build pressure with a good line.";
  }
  if (smart && w.lastBoundary && w.lastBoundary.delivery === type && options.length > 1) {
    type = pick(options.filter((o) => o !== type), r);
    reason = "Last one went to the rope: change it up completely.";
  }
  if (smart && w.timing === "early" && options.includes("slower") && r() < 0.5) {
    type = "slower";
    reason = "He's through his shots early; take the pace off.";
  }

  let length: Length = LENGTH_FOR[type] ?? (spin ? pick(["full", "good", "good"] as const, r) : pick(["full", "good", "good", "short"] as const, r));
  if (type === "slower") length = pick(["full", "good"] as const, r);
  if (smart && !LENGTH_FOR[type] && w.weakLengths.length && r() < 0.5) {
    const l = w.weakLengths[0];
    if (l !== "yorker" && l !== "bouncer") length = l;
  }
  let line: Line = pick(["off", "off", "stumps", "stumps", "leg"] as const, r);
  if (death && length === "yorker") line = pick(["stumps", "wide", "stumps"] as const, r);
  if (type === "outswing") line = pick(["off", "stumps"] as const, r);
  if (type === "inswing") line = pick(["stumps", "off"] as const, r);

  let field: FieldPreset = "balanced";
  if (spin) field = death || pressure ? "defensive" : "spin";
  else if (death || pressure) field = "defensive";
  else if (s.wicketsLeft <= 2 || s.history.length < 3) field = "attacking";
  if (type === "bouncer" && smart) field = "legtrap";

  const pace = spin ? 5 + Math.round(r() * 3) : type === "slower" ? 6 : 6 + Math.round(r() * 4);
  return { type, line, length, pace, field, reason, commentary: pick(BUILD_UP, r) };
}

const BUILD_UP = [
  "Runs in, the crowd rises with him...",
  "Field set. Here he comes.",
  "Big run-up, the stadium hushes.",
  "A glance at the field, and he's off.",
  "The keeper claps his gloves. In he comes.",
  "Everyone up and shouting. Bowler at the top of his mark.",
];
