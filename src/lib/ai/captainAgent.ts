// The Captain agent: a learning AI that runs in the browser. No API key, no server.
// Every ball it follows the same loop, and shows each step in the AI Dugout:
//   1. Observe   the match situation and your last few balls
//   2. Recall    its scouting report on you (kept on this device between matches)
//   3. Think     scores every delivery it could bowl, by sampling its belief of how often each one beats you
//   4. Decide    bowls the best-scoring one (or tries something new, to learn)
//   5. Learn     after the ball, updates its belief from what happened
// The learning is Thompson sampling over Beta beliefs, a standard reinforcement-learning method for
// choosing between options while still finding out which ones work.
// Made by Darsh Shah and Vion Dsouza.
import { STYLE_DELIVERIES, type Difficulty } from "@/lib/game/config";
import { LENGTHS, LINES, type BallEvent, type BowlPlan, type BowlStyle, type DeliveryType, type FieldPreset, type Length, type Line } from "@/lib/game/types";
import type { TraceStep } from "./agentTypes";

const KEY = "lbl-captain-memory-v1";

interface Belief {
  a: number; // evidence the delivery beat you
  b: number; // evidence you beat it
}
export interface Memory {
  zone: Record<string, Belief>; // `${length}|${line}`
  type: Record<string, Belief>; // delivery type
  balls: number; // balls it has learned from
  matches: number;
}

const DELIVERY_WORD: Record<DeliveryType, string> = {
  stock: "stock ball", yorker: "yorker", bouncer: "bouncer", slower: "slower ball", outswing: "outswinger", inswing: "inswinger",
  offbreak: "off-break", legbreak: "leg-break", googly: "googly", arm: "arm ball",
};
const LINE_WORD: Record<Line, string> = { wide: "wide of off", off: "outside off", stumps: "on the stumps", leg: "on the pads" };
const LENGTH_WORD: Record<Length, string> = { yorker: "yorker length", full: "full", good: "good length", short: "short", bouncer: "bouncer" };
export const zoneName = (l: Length, ln: Line) => `${LENGTH_WORD[l]} ${LINE_WORD[ln]}`;

// What a captain knows before seeing you bat: cricket common sense, worth about two balls of evidence
const PRIOR_LEN: Record<Length, number> = { yorker: 0.68, full: 0.5, good: 0.64, short: 0.46, bouncer: 0.56 };
const PRIOR_LINE: Record<Line, number> = { wide: 0.6, off: 0.66, stumps: 0.6, leg: 0.42 };
const PRIOR_W = 2;

const emptyMemory = (): Memory => ({ zone: {}, type: {}, balls: 0, matches: 0 });

export function loadMemory(): Memory {
  if (typeof window === "undefined") return emptyMemory();
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "") as Memory;
    if (m && m.zone && m.type) return m;
  } catch {
    /* first time */
  }
  return emptyMemory();
}
function saveMemory(m: Memory) {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* private mode: it still learns for this match */
  }
}
export function forgetMemory(): Memory {
  const m = emptyMemory();
  saveMemory(m);
  return m;
}

function zoneBelief(m: Memory, l: Length, ln: Line): Belief {
  const p = (PRIOR_LEN[l] + PRIOR_LINE[ln]) / 2;
  const e = m.zone[`${l}|${ln}`] ?? { a: 0, b: 0 };
  return { a: e.a + p * PRIOR_W, b: e.b + (1 - p) * PRIOR_W };
}
function typeBelief(m: Memory, t: DeliveryType): Belief {
  const e = m.type[t] ?? { a: 0, b: 0 };
  return { a: e.a + 0.55 * PRIOR_W, b: e.b + 0.45 * PRIOR_W };
}
const mean = (x: Belief) => x.a / (x.a + x.b);
const seen = (m: Memory, l: Length, ln: Line) => {
  const e = m.zone[`${l}|${ln}`];
  return e ? e.a + e.b : 0;
};

// ---------- sampling (Beta via two Gammas, Marsaglia-Tsang) ----------
function gauss(r: () => number) {
  const u = Math.max(1e-9, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}
function gamma(k: number, r: () => number): number {
  if (k < 1) return gamma(k + 1, r) * Math.pow(Math.max(1e-9, r()), 1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = gauss(r);
    const v = Math.pow(1 + c * x, 3);
    if (v <= 0) continue;
    const u = r();
    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}
const sampleBeta = (x: Belief, r: () => number) => {
  const g1 = gamma(x.a, r);
  const g2 = gamma(x.b, r);
  return g1 / (g1 + g2);
};

// ---------- the agent ----------
export interface Situation {
  style: BowlStyle;
  difficulty: Difficulty;
  history: BallEvent[];
  ballsLeft: number;
  totalBalls: number;
  runsNeeded: number | null;
  wicketsLeft: number;
  batter: string;
}

export interface Decision {
  plan: BowlPlan;
  /** shown in the Dugout once the ball has been bowled */
  trace: TraceStep[];
  zone: { length: Length; line: Line };
  winChance: number;
  explored: boolean;
}

const lengthsFor = (t: DeliveryType, spin: boolean): Length[] =>
  t === "yorker" ? ["yorker"] : t === "bouncer" ? ["bouncer"] : spin ? ["full", "good", "short"] : ["full", "good", "short"];

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function decide(mem: Memory, s: Situation, r: () => number = Math.random): Decision {
  const spin = s.style === "offspin" || s.style === "legspin";
  const death = s.ballsLeft <= Math.max(6, s.totalBalls * 0.3);
  const chase = s.runsNeeded !== null;
  const rrq = chase ? s.runsNeeded! / Math.max(1, s.ballsLeft) : 0;
  const recent = s.history.slice(-6);
  const recentRuns = recent.reduce((t, b) => t + (b.batRuns ?? 0), 0);
  const trace: TraceStep[] = [];

  // 1. Observe
  const obs = [
    `${s.batter} has ${recentRuns} off the last ${recent.length || 0} ball${recent.length === 1 ? "" : "s"}`,
    death ? "death overs" : s.ballsLeft > s.totalBalls * 0.7 ? "powerplay" : "middle overs",
    chase ? `${s.runsNeeded} needed off ${s.ballsLeft}` : `${s.ballsLeft} balls left in the innings`,
  ];
  trace.push({ kind: "note", name: "1 · Observe", detail: obs.join(" · ") });

  // 2. Recall
  let best: { l: Length; ln: Line; p: number } | null = null;
  let worst: { l: Length; ln: Line; p: number } | null = null;
  for (const l of LENGTHS)
    for (const ln of LINES) {
      if (seen(mem, l, ln) < 1) continue;
      const p = mean(zoneBelief(mem, l, ln));
      if (!best || p > best.p) best = { l, ln, p };
      if (!worst || p < worst.p) worst = { l, ln, p };
    }
  trace.push({
    kind: "note",
    name: "2 · Recall",
    detail:
      mem.balls < 3
        ? `Scouting report is nearly empty (${mem.balls} ball${mem.balls === 1 ? "" : "s"} seen). Going on cricket common sense for now.`
        : `Learned from ${mem.balls} balls you've faced${mem.matches > 1 ? ` over ${mem.matches} matches` : ""}. ` +
          (best ? `Beats you most: ${zoneName(best.l, best.ln)} (${pct(best.p)}). ` : "") +
          (worst && worst !== best ? `You punish: ${zoneName(worst.l, worst.ln)} (${pct(worst.p)}).` : ""),
  });

  // 3. Think: score every delivery it could bowl
  const options = STYLE_DELIVERIES[s.style];
  const lastBoundary = [...recent].reverse().find((b) => (b.batRuns ?? 0) >= 4);
  const cands: { t: DeliveryType; l: Length; ln: Line; score: number; p: number; n: number }[] = [];
  for (const t of options)
    for (const l of lengthsFor(t, spin))
      for (const ln of LINES) {
        if (ln === "wide" && spin) continue;
        const zb = zoneBelief(mem, l, ln);
        const tb = typeBelief(mem, t);
        let score = sampleBeta(zb, r) * 0.75 + sampleBeta(tb, r) * 0.25;
        // match situation: cricket sense on top of what it has learned
        if (death && (t === "yorker" || t === "slower")) score += 0.08;
        if (death && l === "short" && !spin) score -= 0.05;
        if (chase && rrq > 1.7 && ln === "wide") score += 0.04;
        if (s.wicketsLeft <= 3 && ln === "stumps") score += 0.04;
        if (lastBoundary && lastBoundary.lengthCat === l && lastBoundary.lineCat === ln) score -= 0.12;
        cands.push({ t, l, ln, score, p: mean(zb) * 0.75 + mean(tb) * 0.25, n: seen(mem, l, ln) });
      }
  cands.sort((a, b) => b.score - a.score);
  trace.push({
    kind: "tool",
    name: "3 · Think",
    detail:
      `Scored ${cands.length} possible deliveries. Top picks: ` +
      cands
        .slice(0, 3)
        .map((c) => `${DELIVERY_WORD[c.t]}, ${zoneName(c.l, c.ln)} (${pct(c.p)})`)
        .join("; "),
  });

  // 4. Decide: weaker captains don't always stick to the plan
  const sloppy = r() > s.difficulty.aiSmart + 0.25;
  const pick = sloppy ? cands[Math.floor(r() * Math.min(cands.length, 8))] : cands[0];
  const explored = pick.n < 1 && !sloppy;
  let why: string;
  if (sloppy) why = "Bowler drifts off the plan (easier levels let you off sometimes).";
  else if (explored) why = `Trying ${zoneName(pick.l, pick.ln)} to learn how you play it.`;
  else if (death && (pick.t === "yorker" || pick.t === "slower")) why = `Death overs: ${DELIVERY_WORD[pick.t]}, ${pct(pick.p)} chance to beat you.`;
  else why = `${zoneName(pick.l, pick.ln)} has beaten you ${pct(pick.p)} of the time. Back to it.`;
  if (lastBoundary && !sloppy && !(lastBoundary.lengthCat === pick.l && lastBoundary.lineCat === pick.ln)) why += " (Moved away from where the last boundary came.)";

  let field: FieldPreset = "balanced";
  if (spin) field = death || rrq > 1.6 ? "defensive" : "spin";
  else if (death || rrq > 1.6) field = "defensive";
  else if (s.wicketsLeft <= 3 || s.history.length < 3) field = "attacking";
  if (pick.t === "bouncer") field = "legtrap";
  const pace = spin ? 5 + Math.round(r() * 3) : pick.t === "slower" ? 6 : 7 + Math.round(r() * 3);
  trace.push({ kind: "answer", name: "4 · Decide", detail: `${DELIVERY_WORD[pick.t]}, ${zoneName(pick.l, pick.ln)}, ${field} field. ${why}` });

  return {
    plan: { type: pick.t, length: pick.l, line: pick.ln, pace, field, reason: why, commentary: "" },
    trace,
    zone: { length: pick.l, line: pick.ln },
    winChance: pick.p,
    explored,
  };
}

/** How much the ball went the bowler's way: 1 = wicket, 0 = six. */
export function rewardFor(e: Pick<BallEvent, "wicket" | "batRuns" | "timing">): number {
  if (e.wicket) return 1;
  const r = e.batRuns ?? 0;
  if (r === 0) return e.timing === "miss" ? 0.9 : 0.75;
  if (r === 1) return 0.55;
  if (r <= 3) return 0.35;
  return r === 4 ? 0.1 : 0;
}

/** 5. Learn: update the beliefs from what happened, save them, and say what changed. */
export function learn(mem: Memory, d: Decision, e: Pick<BallEvent, "wicket" | "batRuns" | "timing">, type: DeliveryType): TraceStep {
  const { length: l, line: ln } = d.zone;
  const before = mean(zoneBelief(mem, l, ln));
  const reward = rewardFor(e);
  const k = `${l}|${ln}`;
  const z = mem.zone[k] ?? { a: 0, b: 0 };
  const t = mem.type[type] ?? { a: 0, b: 0 };
  // older evidence fades a little, so it keeps up when you change your game
  const fade = (x: Belief) => ({ a: x.a * 0.97 + reward, b: x.b * 0.97 + (1 - reward) });
  mem.zone[k] = fade(z);
  mem.type[type] = fade(t);
  mem.balls++;
  saveMemory(mem);
  const after = mean(zoneBelief(mem, l, ln));
  const what = e.wicket ? "Wicket" : `${e.batRuns ?? 0} run${e.batRuns === 1 ? "" : "s"}`;
  const dir = after > before + 0.005 ? "up" : after < before - 0.005 ? "down" : "about the same";
  return {
    kind: "note",
    name: "5 · Learn",
    detail: `${what}. ${zoneName(l, ln)}: ${pct(before)} → ${pct(after)} (${dir}). Saved to its scouting report on you.`,
  };
}

/** Scouting report heat map: rows = lengths, cols = lines; chance the captain beats you there, plus balls seen. */
export function heatMap(mem: Memory): { length: Length; cells: { line: Line; p: number; n: number }[] }[] {
  return LENGTHS.map((l) => ({ length: l, cells: LINES.map((ln) => ({ line: ln, p: mean(zoneBelief(mem, l, ln)), n: seen(mem, l, ln) })) }));
}

export function markMatch(mem: Memory) {
  mem.matches++;
  saveMemory(mem);
}
