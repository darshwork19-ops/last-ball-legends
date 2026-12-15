// POST /api/bowl: the AI captain picks the next delivery and sets the field.
// Sends the batter's recent balls, their weaknesses and 3 retrieved playbook tips to Claude;
// falls back to the rule-based captain if Claude is slow, fails or isn't configured.
import { z } from "zod";
import { askJSON } from "@/lib/ai/claude";
import { batterTags, retrieveTips } from "@/lib/ai/rag";
import { analyse, rulePlan } from "@/lib/game/aiBowler";
import { AI_TIMEOUT_MS, DELIVERY_NAME, SHOT_NAME, STYLE_DELIVERIES, difficulty } from "@/lib/game/config";
import { DELIVERY_TYPES, LENGTHS, LINES, SHOTS, type BallEvent, type BowlResponse, type BowlStyle, type DifficultyId, type FieldPreset } from "@/lib/game/types";

const FIELDS = ["attacking", "balanced", "defensive", "legtrap", "spin"] as const;

const PlanSchema = z.object({
  type: z.enum(DELIVERY_TYPES),
  line: z.enum(LINES),
  length: z.enum(LENGTHS),
  pace: z.number(),
  field: z.enum(FIELDS),
  reason: z.string().max(400),
  commentary: z.string().max(400),
});

const EventSchema = z.object({
  label: z.string().max(10),
  runs: z.number(),
  legal: z.boolean(),
  wicket: z.boolean(),
  timing: z.enum(["perfect", "good", "early", "late", "miss"]).optional(),
  shot: z.enum(SHOTS).nullable().optional(),
  delivery: z.enum(DELIVERY_TYPES).optional(),
  lengthCat: z.enum(LENGTHS).optional(),
  lineCat: z.enum(LINES).optional(),
  batRuns: z.number().optional(),
});

const RequestSchema = z.object({
  style: z.enum(["pace", "swing", "offspin", "legspin"]),
  difficulty: z.enum(["rookie", "amateur", "semipro", "pro", "legend", "ultimate"]),
  history: z.array(EventSchema).max(40),
  ballsLeft: z.number(),
  totalBalls: z.number(),
  runsNeeded: z.number().nullable(),
  wicketsLeft: z.number(),
  score: z.string().max(40),
  pitch: z.enum(["flat", "green", "dry"]),
});

function schemaFor(style: BowlStyle) {
  return {
    type: "object",
    properties: {
      type: { type: "string", enum: STYLE_DELIVERIES[style] },
      line: { type: "string", enum: [...LINES], description: "Line as the ball reaches the batter. wide = wide of off stump" },
      length: { type: "string", enum: [...LENGTHS] },
      pace: { type: "integer", description: "Effort 1 (gentle) to 10 (flat out)" },
      field: { type: "string", enum: [...FIELDS] },
      reason: { type: "string", description: "Captain's plan in one short sentence (max 18 words)" },
      commentary: { type: "string", description: "One-line build-up commentary as the bowler runs in; do not reveal the delivery (max 16 words)" },
    },
    required: ["type", "line", "length", "pace", "field", "reason", "commentary"],
    additionalProperties: false,
  };
}

const SYSTEM = `You are the AI captain of the fielding side in "Last Ball Legends", a broadcast-style cricket game.
The human is batting; you choose each delivery and the field to get them out or stop the runs.
Fields: attacking (slips, catchers in), balanced, defensive (boundary riders), legtrap (for the short ball), spin (bat-pad catchers).
Rules of thumb: attack the batter's weaknesses, avoid repeating a ball that just went for 4 or 6, vary pace when they are set,
yorkers and slower balls at the death with a defensive field, and suit the pitch. Bowl within the given difficulty brief.
Write reason and commentary in lively cricket-broadcast English, short and family friendly. Use no real player names.`;

const BRIEF: Record<DifficultyId, string> = {
  rookie: "Gentle: mostly stock balls on a good length, little variation, balanced field.",
  amateur: "Friendly club bowler: some variation, rarely tactical.",
  semipro: "Starts to plan: probes the weak spots now and then.",
  pro: "Professional: reads the batter's last few balls and attacks weaknesses.",
  legend: "Elite: sets the batter up over two or three balls, then springs the trap.",
  ultimate: "Ruthless international captain: never gives a free ball, perfect field changes.",
};

function describe(b: BallEvent, i: number): string {
  const shot = b.shot ? SHOT_NAME[b.shot] : "no shot";
  const del = b.delivery ? DELIVERY_NAME[b.delivery] : "ball";
  return `${i + 1}. ${del} ${b.lengthCat ?? ""} ${b.lineCat ?? ""} -> ${shot}, timing ${b.timing ?? "-"}, ${b.wicket ? "WICKET" : `${b.batRuns ?? b.runs} run(s)`}`;
}

export async function POST(request: Request) {
  let body: z.infer<typeof RequestSchema>;
  try {
    body = RequestSchema.parse(await request.json());
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const style = body.style as BowlStyle;
  const diff = difficulty(body.difficulty);
  const history = body.history as BallEvent[];
  const w = analyse(history);
  const death = body.ballsLeft <= Math.max(6, body.totalBalls * 0.3);
  const needPerBall = body.runsNeeded !== null && body.ballsLeft ? body.runsNeeded / body.ballsLeft : 0;
  const tips = retrieveTips(batterTags(history, w, { needPerBall, death, pitch: body.pitch, style }));
  const pressure = Math.max(0.85, Math.min(1.2, 1 + (w.strikeRate - 150) / 600));

  const recent = history.slice(-6);
  const prompt = `DIFFICULTY: ${diff.name}. ${BRIEF[body.difficulty]}
BOWLER STYLE: ${style}. Allowed deliveries: ${STYLE_DELIVERIES[style].join(", ")}.
PITCH: ${body.pitch}. MATCH: ${body.score}${body.runsNeeded !== null ? `, batting side needs ${body.runsNeeded} off ${body.ballsLeft} balls` : `, ${body.ballsLeft} balls left in the innings`}, ${body.wicketsLeft} wickets left.${death ? " DEATH OVERS." : ""}
LAST ${recent.length} BALLS:
${recent.length ? recent.map(describe).join("\n") : "(new batter, first ball)"}
WEAK LENGTHS: ${w.weakLengths.join(", ") || "unknown"}; STRONG LENGTHS: ${w.strongLengths.join(", ") || "none yet"}
DELIVERIES THEY STRUGGLE WITH: ${w.weakTypes.join(", ") || "unknown"}; HIT WELL: ${w.strongTypes.join(", ") || "none yet"}
TIMING TENDENCY: ${w.timing}
PLAYBOOK:
${tips.length ? tips.map((t) => `- ${t.tip}`).join("\n") : "- Bowl stump to stump and vary pace."}

Choose the next delivery and field.`;

  const useClaude = body.difficulty !== "rookie"; // Rookie keeps it simple and saves API calls
  const ai = useClaude
    ? await askJSON({ system: SYSTEM, prompt, schema: schemaFor(style), validate: PlanSchema, timeoutMs: AI_TIMEOUT_MS })
    : null;
  const valid = ai && STYLE_DELIVERIES[style].includes(ai.type) ? ai : null;
  const plan = valid
    ? { ...valid, pace: Math.max(1, Math.min(10, Math.round(valid.pace))), field: valid.field as FieldPreset }
    : rulePlan({ style, difficulty: diff, history, ballsLeft: body.ballsLeft, totalBalls: body.totalBalls, runsNeeded: body.runsNeeded, wicketsLeft: body.wicketsLeft, pitch: body.pitch }, Math.random);
  const response: BowlResponse = { ...plan, source: valid ? "claude" : "rules", tipsUsed: tips.map((t) => t.id), pressure };
  return Response.json(response);
}
