// POST /api/agents/captain: the Captain agent plans the rest of an over.
// Claude scouts the batter, searches the bowling playbook and reads the match situation through tools,
// then commits to a plan for each remaining ball. The game bowls it ball by ball and shows the
// agent's steps in the AI Dugout. With no Claude key (or on any failure) the rule captain plans instead.
import { z } from "zod";
import { runAgent, type AgentTool, type TraceStep } from "@/lib/ai/agent";
import { aiConfigured } from "@/lib/ai/claude";
import { BRIEF, CAPTAIN_SYSTEM, FIELDS, RequestSchema, describe } from "@/lib/ai/captainShared";
import { batterTags, retrieveTips } from "@/lib/ai/rag";
import { analyse, rulePlan } from "@/lib/game/aiBowler";
import { DELIVERY_NAME, STYLE_DELIVERIES, difficulty } from "@/lib/game/config";
import { LENGTHS, LINES, type BallEvent, type BowlPlan, type BowlStyle, type FieldPreset } from "@/lib/game/types";
import tactics from "@/data/tactics.json";

const TAGS = [...new Set((tactics as { tags: string[] }[]).flatMap((t) => t.tags))].sort();

const Body = RequestSchema.extend({ ballsInOver: z.number().int().min(1).max(6) });

const NoInput = { type: "object", properties: {}, required: [], additionalProperties: false };

function outputSchema(style: BowlStyle) {
  return {
    type: "object",
    properties: {
      strategy: { type: "string", description: "The over's plan in one punchy sentence, max 18 words" },
      balls: {
        type: "array",
        description: "One entry per remaining ball of the over, in bowling order",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: STYLE_DELIVERIES[style] },
            line: { type: "string", enum: [...LINES] },
            length: { type: "string", enum: [...LENGTHS] },
            pace: { type: "integer", description: "Effort 1 (gentle) to 10 (flat out)" },
            field: { type: "string", enum: [...FIELDS] },
            reason: { type: "string", description: "Why this ball, max 12 words" },
          },
          required: ["type", "line", "length", "pace", "field", "reason"],
          additionalProperties: false,
        },
      },
    },
    required: ["strategy", "balls"],
    additionalProperties: false,
  };
}

const Output = z.object({
  strategy: z.string().max(300),
  balls: z
    .array(
      z.object({
        type: z.string(),
        line: z.enum(LINES),
        length: z.enum(LENGTHS),
        pace: z.number(),
        field: z.enum(FIELDS),
        reason: z.string().max(200),
      }),
    )
    .min(1)
    .max(8),
});

export async function POST(request: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const style = body.style as BowlStyle;
  const diff = difficulty(body.difficulty);
  const history = body.history as BallEvent[];
  const w = analyse(history);
  const death = body.ballsLeft <= Math.max(6, body.totalBalls * 0.3);
  const powerplay = body.totalBalls - body.ballsLeft < body.totalBalls * 0.3;
  const needPerBall = body.runsNeeded !== null && body.ballsLeft ? body.runsNeeded / body.ballsLeft : 0;
  const n = body.ballsInOver;
  const allowed = STYLE_DELIVERIES[style];

  const tools: AgentTool[] = [
    {
      name: "scout_batter",
      description: "Scouting report on the current batter from the balls they have faced: weak and strong lengths and deliveries, timing tendency, strike rate and the last six balls.",
      schema: NoInput,
      validate: z.object({}),
      run: () => ({
        weakLengths: w.weakLengths,
        strongLengths: w.strongLengths,
        strugglesWith: w.weakTypes.map((t) => DELIVERY_NAME[t]),
        hitsWell: w.strongTypes.map((t) => DELIVERY_NAME[t]),
        timing: w.timing,
        strikeRate: Math.round(w.strikeRate),
        lastBalls: history.slice(-6).map(describe),
      }),
      summarize: () =>
        `Weak: ${[...w.weakLengths, ...w.weakTypes.map((t) => DELIVERY_NAME[t])].join(", ") || "nothing yet"} · timing ${w.timing} · SR ${Math.round(w.strikeRate)}`,
    },
    {
      name: "search_playbook",
      description: `Search the team's bowling playbook (18 tactics) by tags. Returns the best-matching tactics. Tags: ${TAGS.join(", ")}.`,
      schema: {
        type: "object",
        properties: { tags: { type: "array", items: { type: "string", enum: TAGS }, description: "1 to 4 tags" } },
        required: ["tags"],
        additionalProperties: false,
      },
      validate: z.object({ tags: z.array(z.string()).min(1).max(6) }),
      run: (input: { tags: string[] }) => retrieveTips(input.tags).map((t) => ({ id: t.id, tip: t.tip })),
      summarize: (input: { tags: string[] }, out: { id: string }[]) => `[${input.tags.join(", ")}] → ${out.length ? out.map((t) => t.id).join(", ") : "no match"}`,
    },
    {
      name: "read_situation",
      description: "The match situation: phase of the innings, score, chase equation, wickets, pitch and the deliveries this bowler can bowl.",
      schema: NoInput,
      validate: z.object({}),
      run: () => ({
        score: body.score,
        phase: death ? "death overs" : powerplay ? "powerplay" : "middle overs",
        chase: body.runsNeeded !== null ? `${body.runsNeeded} needed off ${body.ballsLeft}` : null,
        ballsLeftInInnings: body.ballsLeft,
        wicketsLeft: body.wicketsLeft,
        pitch: body.pitch,
        bowlerStyle: style,
        allowedDeliveries: allowed,
        difficultyBrief: BRIEF[body.difficulty],
      }),
      summarize: () => `${death ? "Death overs" : powerplay ? "Powerplay" : "Middle overs"} · ${body.score}${body.runsNeeded !== null ? ` · need ${body.runsNeeded} off ${body.ballsLeft}` : ""}`,
    },
  ];

  const useClaude = body.difficulty !== "rookie";
  const run = useClaude
    ? await runAgent({
        system: `${CAPTAIN_SYSTEM}
You are planning a whole over in advance, like a real captain talking to the bowler at the top of their mark.
Use your tools first: scout the batter, read the situation, and search the playbook for tactics that fit. Then plan exactly ${n} ball(s).
Build the over as a sequence: set the batter up, then spring the trap; don't bowl the same ball twice in a row unless it is working.`,
        prompt: `Plan the next ${n} ball(s) of this over. Difficulty: ${diff.name}. Bowler: ${style}.`,
        tools,
        output: { schema: outputSchema(style), validate: Output },
        deadlineMs: 11000,
        maxTurns: 4,
      })
    : null;

  const valid = run?.result?.balls.filter((b) => allowed.includes(b.type as never)) ?? [];
  if (run?.result && valid.length) {
    const balls: BowlPlan[] = Array.from({ length: n }, (_, i) => {
      const b = valid[Math.min(i, valid.length - 1)];
      return {
        type: b.type as BowlPlan["type"],
        line: b.line,
        length: b.length,
        pace: Math.max(1, Math.min(10, Math.round(b.pace))),
        field: b.field as FieldPreset,
        reason: b.reason,
        commentary: "",
      };
    });
    const trace: TraceStep[] = [...run.trace, { kind: "answer", name: "over plan", detail: run.result.strategy }];
    return Response.json({ source: "claude", strategy: run.result.strategy, balls, trace, ms: run.ms });
  }

  // Rules engine: the same steps, done by code
  const tags = batterTags(history, w, { needPerBall, death, pitch: body.pitch, style });
  const tips = retrieveTips(tags);
  const sit = { style, difficulty: diff, history, ballsLeft: body.ballsLeft, totalBalls: body.totalBalls, runsNeeded: body.runsNeeded, wicketsLeft: body.wicketsLeft, pitch: body.pitch };
  const balls = Array.from({ length: n }, () => rulePlan(sit, Math.random));
  const strategy = w.weakLengths.length ? `Target the ${w.weakLengths[0]} ball and make them play.` : death ? "Full and straight: yorkers and slower balls." : "Hit a good length and build pressure.";
  const why = !aiConfigured() ? "no Claude key set" : !useClaude ? "Rookie level keeps it simple" : "Claude didn't answer in time";
  const trace: TraceStep[] = [
    { kind: "note", name: "rules engine", detail: `Rule captain planning (${why})` },
    { kind: "note", name: "scout_batter", detail: `Weak: ${w.weakLengths.join(", ") || "nothing yet"} · timing ${w.timing}` },
    { kind: "note", name: "search_playbook", detail: tips.length ? tips.map((t) => t.id).join(", ") : "no match" },
    { kind: "answer", name: "over plan", detail: strategy },
  ];
  return Response.json({ source: "rules", strategy, balls, trace, ms: run?.ms ?? 0 });
}
