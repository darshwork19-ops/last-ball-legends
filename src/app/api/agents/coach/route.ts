// POST /api/agents/coach: the Coach agent reviews the player's innings after a match.
// Claude pulls shot, length, timing and dismissal breakdowns through tools, then writes a report card:
// a grade, what went well, up to three fixes and one drill. Falls back to a rule-based report.
import { z } from "zod";
import { runAgent, type AgentTool, type TraceStep } from "@/lib/ai/agent";
import { aiConfigured } from "@/lib/ai/claude";
import { EventSchema, describe } from "@/lib/ai/captainShared";
import { SHOT_NAME } from "@/lib/game/config";
import type { BallEvent, Length, Timing } from "@/lib/game/types";

const Body = z.object({ history: z.array(EventSchema).max(160), summary: z.string().max(120) });

const NoInput = { type: "object", properties: {}, required: [], additionalProperties: false };

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    grade: { type: "string", enum: ["A+", "A", "B", "C", "D"] },
    headline: { type: "string", description: "Verdict on the innings, max 12 words" },
    strengths: { type: "array", items: { type: "string" }, description: "1-2 things that went well, max 14 words each" },
    tips: {
      type: "array",
      description: "1-3 fixes, most important first",
      items: {
        type: "object",
        properties: {
          focus: { type: "string", description: "Short name, e.g. 'Pull shot' or 'Timing'" },
          tip: { type: "string", description: "Practical advice using the game's controls, max 28 words" },
        },
        required: ["focus", "tip"],
        additionalProperties: false,
      },
    },
    drill: { type: "string", description: "One Practice Nets drill to try next, max 20 words" },
  },
  required: ["grade", "headline", "strengths", "tips", "drill"],
  additionalProperties: false,
};

const Output = z.object({
  grade: z.enum(["A+", "A", "B", "C", "D"]),
  headline: z.string().max(200),
  strengths: z.array(z.string().max(200)).max(3),
  tips: z.array(z.object({ focus: z.string().max(60), tip: z.string().max(300) })).min(1).max(3),
  drill: z.string().max(250),
});
type Report = z.infer<typeof Output>;

function stats(history: BallEvent[]) {
  const legal = history.filter((b) => b.legal);
  const runs = history.reduce((a, b) => a + (b.batRuns ?? 0), 0);
  const shots = new Map<string, { played: number; runs: number; outs: number; boundaries: number }>();
  const lengths = new Map<string, { balls: number; runs: number; outs: number; dots: number }>();
  const timing: Record<Timing, number> = { perfect: 0, good: 0, early: 0, late: 0, miss: 0 };
  for (const b of history) {
    const r = b.batRuns ?? 0;
    if (b.shot) {
      const s = shots.get(SHOT_NAME[b.shot]) ?? { played: 0, runs: 0, outs: 0, boundaries: 0 };
      s.played++;
      s.runs += r;
      if (b.wicket) s.outs++;
      if (r >= 4) s.boundaries++;
      shots.set(SHOT_NAME[b.shot], s);
    }
    if (b.lengthCat) {
      const l = lengths.get(b.lengthCat) ?? { balls: 0, runs: 0, outs: 0, dots: 0 };
      l.balls++;
      l.runs += r;
      if (b.wicket) l.outs++;
      if (!r && !b.wicket) l.dots++;
      lengths.set(b.lengthCat, l);
    }
    if (b.timing) timing[b.timing]++;
  }
  return {
    runs,
    balls: legal.length,
    strikeRate: legal.length ? Math.round((runs / legal.length) * 100) : 0,
    fours: history.filter((b) => b.batRuns === 4).length,
    sixes: history.filter((b) => b.batRuns === 6).length,
    shots: Object.fromEntries(shots),
    lengths: Object.fromEntries(lengths),
    timing,
    dismissals: history.filter((b) => b.wicket).map((b, i) => describe(b, i)),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function ruleReport(s: ReturnType<typeof stats>): Report {
  const grade = s.strikeRate >= 170 ? "A+" : s.strikeRate >= 140 ? "A" : s.strikeRate >= 110 ? "B" : s.strikeRate >= 80 ? "C" : "D";
  const tips: Report["tips"] = [];
  const t = s.timing;
  if (t.early > t.late && t.early >= 2) tips.push({ focus: "Timing", tip: "You're early. Wait until the ball in the timing bar reaches the gold zone, especially against slower balls and spin." });
  else if (t.late >= 2) tips.push({ focus: "Timing", tip: "You're late on the quicker balls. Press as the ball enters the green part of the timing bar." });
  const worstLen = Object.entries(s.lengths).sort((a, b) => b[1].dots + b[1].outs * 3 - (a[1].dots + a[1].outs * 3))[0];
  if (worstLen && worstLen[1].balls >= 2) {
    const L = worstLen[0] as Length;
    tips.push({ focus: `${L[0].toUpperCase()}${L.slice(1)} balls`, tip: L === "short" || L === "bouncer" ? "Against short balls press ← to pull, or ↓ to let it go; don't drive." : L === "full" || L === "yorker" ? "Full balls are your scoring chance: ↑ to drive straight, Shift + ↑ to loft for six." : "On a good length, play straight with ↑ and rotate the strike." });
  }
  if (s.sixes === 0) tips.push({ focus: "Power hitting", tip: "Fill the Legend meter with well-timed shots you choose yourself, then go big with Shift + ↑." });
  return {
    grade,
    headline: `${s.runs} off ${s.balls}: ${s.strikeRate >= 140 ? "a real T20 knock" : s.strikeRate >= 100 ? "solid, room to accelerate" : "time to find the boundary"}`,
    strengths: [s.fours + s.sixes ? `${plural(s.fours, "four")} and ${plural(s.sixes, "six", "sixes")}` : "You kept your wicket intact for a while", ...(t.perfect ? [`${plural(t.perfect, "perfectly timed shot")}`] : [])].slice(0, 2),
    tips: tips.slice(0, 3).length ? tips.slice(0, 3) : [{ focus: "Shot choice", tip: "Pick your direction with the arrows instead of SAFE: it scores more and fills the Legend meter." }],
    drill: "Practice Nets: face 12 balls and try to time 6 in the gold zone.",
  };
}

export async function POST(request: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const history = body.history as BallEvent[];
  const s = stats(history);

  const tools: AgentTool[] = [
    {
      name: "innings_summary",
      description: "Runs, balls, strike rate, fours and sixes for the player's innings.",
      schema: NoInput,
      validate: z.object({}),
      run: () => ({ result: body.summary, runs: s.runs, balls: s.balls, strikeRate: s.strikeRate, fours: s.fours, sixes: s.sixes }),
      summarize: () => `${s.runs} off ${s.balls} (SR ${s.strikeRate}), ${s.fours}×4 ${s.sixes}×6`,
    },
    {
      name: "shot_breakdown",
      description: "For each shot the player used: times played, runs, boundaries and dismissals.",
      schema: NoInput,
      validate: z.object({}),
      run: () => s.shots,
      summarize: () => Object.entries(s.shots).map(([k, v]) => `${k} ${v.runs}/${v.played}`).join(" · ") || "no shots",
    },
    {
      name: "length_breakdown",
      description: "How the player fared against each length of ball: balls, runs, dots, dismissals.",
      schema: NoInput,
      validate: z.object({}),
      run: () => s.lengths,
      summarize: () => Object.entries(s.lengths).map(([k, v]) => `${k} ${v.runs}/${v.balls}`).join(" · ") || "no data",
    },
    {
      name: "timing_profile",
      description: "Count of shots by timing: perfect, good, early, late, miss.",
      schema: NoInput,
      validate: z.object({}),
      run: () => s.timing,
      summarize: () => `perfect ${s.timing.perfect} · good ${s.timing.good} · early ${s.timing.early} · late ${s.timing.late} · miss ${s.timing.miss}`,
    },
    {
      name: "dismissals",
      description: "How the player got out, ball by ball.",
      schema: NoInput,
      validate: z.object({}),
      run: () => s.dismissals,
      summarize: () => (s.dismissals.length ? s.dismissals.join(" | ") : "not out"),
    },
  ];

  const run = history.length
    ? await runAgent({
        system: `You are the batting coach in "Find the Fixer", a cricket mystery game. Review the player's innings like a warm, sharp coach.
Controls: arrow keys choose direction (↑ straight, ← leg side, → off side, ↓ block), Shift or LOFT hits in the air, Space is a SAFE auto shot with no bonus.
A timing bar shows the ball coming in; hitting in the gold zone is perfect. Well-timed shots fill the Legend meter for a guaranteed perfect hit.
Use your tools to look at the numbers before judging. Be specific, encouraging and short. Family friendly. No real player names.`,
        prompt: `Review this innings (${body.summary}) and write the report card.`,
        tools,
        output: { schema: OUTPUT_SCHEMA, validate: Output },
        deadlineMs: 15000,
        maxTurns: 4,
      })
    : null;

  if (run?.result) {
    const trace: TraceStep[] = [...run.trace, { kind: "answer", name: "report card", detail: `${run.result.grade}: ${run.result.headline}` }];
    return Response.json({ source: "claude", report: run.result, trace, ms: run.ms });
  }
  const report = ruleReport(s);
  const trace: TraceStep[] = [
    { kind: "note", name: "rules engine", detail: `Rule coach reviewing (${aiConfigured() ? "Claude didn't answer in time" : "no Claude key set"})` },
    { kind: "note", name: "timing_profile", detail: `perfect ${s.timing.perfect} · early ${s.timing.early} · late ${s.timing.late}` },
    { kind: "answer", name: "report card", detail: `${report.grade}: ${report.headline}` },
  ];
  return Response.json({ source: "rules", report, trace, ms: run?.ms ?? 0 });
}

