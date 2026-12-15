// Tiny retrieval step: pick the bowling tips whose tags best match what the batter is doing.
import tactics from "@/data/tactics.json";
import type { Weakness } from "@/lib/game/aiBowler";
import type { BallEvent } from "@/lib/game/types";

export interface Tactic {
  id: string;
  tags: string[];
  tip: string;
}

const TACTICS = tactics as Tactic[];

/** Tags describing the batter and match right now. */
export function batterTags(history: BallEvent[], w: Weakness, ctx: { needPerBall: number; death: boolean; pitch: string; style: string }): string[] {
  const tags = new Set<string>();
  for (const l of w.weakLengths) tags.add(l);
  for (const t of w.weakTypes) tags.add(t);
  if (w.timing !== "balanced") tags.add(w.timing);
  // Shots that keep failing
  const byShot = new Map<string, { n: number; bad: number }>();
  for (const b of history) {
    if (!b.shot) continue;
    const s = byShot.get(b.shot) ?? { n: 0, bad: 0 };
    s.n++;
    if (b.wicket || b.timing === "miss" || b.timing === "early" || b.timing === "late") s.bad++;
    byShot.set(b.shot, s);
  }
  for (const [shot, s] of byShot) if (s.bad / s.n >= 0.5) tags.add(shot);
  const last = history[history.length - 1];
  if (last?.batRuns === 6) tags.add("six");
  if (last?.batRuns === 4) tags.add("four");
  if (last && (last.batRuns ?? 0) >= 4 && last.lengthCat) tags.add(last.lengthCat);
  const recent = history.slice(-3);
  if (recent.filter((b) => b.shot === "defend" || b.runs === 0).length >= 2) {
    tags.add("dot");
    tags.add("defend");
  }
  if (recent.filter((b) => b.timing === "perfect").length >= 2) {
    tags.add("perfect");
    tags.add("set");
  }
  if (ctx.needPerBall >= 1.6) {
    tags.add("chase");
    tags.add("pressure");
  }
  if (ctx.death) tags.add("death");
  tags.add(ctx.pitch);
  if (ctx.style === "offspin" || ctx.style === "legspin") tags.add("spin");
  else tags.add("pace");
  return [...tags];
}

/** Top-k tips by tag overlap (ties keep file order). */
export function retrieveTips(tags: string[], k = 3): Tactic[] {
  const want = new Set(tags);
  return TACTICS.map((t) => ({ t, score: t.tags.filter((x) => want.has(x)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.t);
}
