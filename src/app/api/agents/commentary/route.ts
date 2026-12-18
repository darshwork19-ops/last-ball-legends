// POST /api/agents/commentary: the Commentator writes one broadcast line for a big moment
// (a boundary, a wicket, the end of an over). One Claude call; the game keeps its own line if it fails.
import { z } from "zod";
import { askJSON } from "@/lib/ai/claude";

const Body = z.object({
  event: z.string().max(200),
  batter: z.string().max(40),
  bowler: z.string().max(40),
  score: z.string().max(60),
  situation: z.string().max(120),
});

const Out = z.object({ line: z.string().max(240) });
const SCHEMA = {
  type: "object",
  properties: { line: { type: "string", description: "One line of live TV commentary, max 20 words" } },
  required: ["line"],
  additionalProperties: false,
};

export async function POST(request: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const started = Date.now();
  const ai = await askJSON({
    system: `You are the lead TV commentator for "Find the Fixer", a cricket mystery game set in a fictional T20 league. Write one vivid, varied line for the moment, like a real broadcast.
Use the players' names (they are fictional), the score and the situation. No real cricketers, no clichés repeated, family friendly.`,
    prompt: `Moment: ${body.event}\nBatter: ${body.batter}. Bowler: ${body.bowler}.\nScore: ${body.score}. ${body.situation}`,
    schema: SCHEMA,
    validate: Out,
    timeoutMs: 5000,
    maxTokens: 1500,
  });
  return Response.json(ai ? { source: "claude", line: ai.line, ms: Date.now() - started } : { source: "rules", line: null, ms: Date.now() - started });
}
