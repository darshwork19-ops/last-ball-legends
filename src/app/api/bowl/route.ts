// POST /api/bowl: the AI captain picks the next delivery and sets the field.
// Sends the batter's recent balls, their weaknesses and 3 retrieved playbook tips to Claude;
// falls back to the rule-based captain if Claude is slow, fails or isn't configured.
import type { z } from "zod";
import { askJSON } from "@/lib/ai/claude";
import { batterTags, retrieveTips } from "@/lib/ai/rag";
import { analyse, rulePlan } from "@/lib/game/aiBowler";
import { AI_TIMEOUT_MS, STYLE_DELIVERIES, difficulty } from "@/lib/game/config";
import { BRIEF, CAPTAIN_SYSTEM, PlanSchema, RequestSchema, describe, schemaFor } from "@/lib/ai/captainShared";
import type { BallEvent, BowlResponse, BowlStyle, FieldPreset } from "@/lib/game/types";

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
    ? await askJSON({ system: CAPTAIN_SYSTEM, prompt, schema: schemaFor(style), validate: PlanSchema, timeoutMs: AI_TIMEOUT_MS })
    : null;
  const valid = ai && STYLE_DELIVERIES[style].includes(ai.type) ? ai : null;
  const plan = valid
    ? { ...valid, pace: Math.max(1, Math.min(10, Math.round(valid.pace))), field: valid.field as FieldPreset }
    : rulePlan({ style, difficulty: diff, history, ballsLeft: body.ballsLeft, totalBalls: body.totalBalls, runsNeeded: body.runsNeeded, wicketsLeft: body.wicketsLeft, pitch: body.pitch }, Math.random);
  const response: BowlResponse = { ...plan, source: valid ? "claude" : "rules", tipsUsed: tips.map((t) => t.id), pressure };
  return Response.json(response);
}
