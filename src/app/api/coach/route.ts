// POST /api/coach: one coaching tip after a match, from the player's batting.
import { z } from "zod";
import { askJSON } from "@/lib/ai/claude";
import { analyse } from "@/lib/game/aiBowler";
import { DELIVERY_NAME, SHOT_NAME } from "@/lib/game/config";
import type { BallEvent, ShotId } from "@/lib/game/types";

const Schema = z.object({ tip: z.string().max(400), focus: z.string().max(40) });
const JSON_SCHEMA = {
  type: "object",
  properties: {
    tip: { type: "string", description: "One coaching tip, 1-2 sentences, max 35 words, practical and encouraging" },
    focus: { type: "string", description: "Short name of what to practise, e.g. 'Pull shot' or 'Timing'" },
  },
  required: ["tip", "focus"],
  additionalProperties: false,
};

const SHOT_TIPS: Record<ShotId, string> = {
  defend: "Blocking keeps you in, but you need runs: look for the full ball to drive.",
  straight: "Save the straight drive for full balls on the stumps; leave the short ones for the pull.",
  cover: "Play the cover drive to full balls outside off; on the stumps, play straight.",
  flick: "The flick works off the pads; against balls outside off it brings an edge.",
  pull: "Only pull when the ball is short and around waist height.",
  hook: "The hook is for head-high bouncers; anything lower is a pull or a leave.",
  sweep: "Sweep the spinners on a full or good length; pace skids under the sweep.",
  lofted: "Go aerial only to full or slower balls, and only once you've got your eye in.",
  cut: "Cut only when the ball is short and wide of off stump; close to the body it takes the edge.",
  reverse: "The reverse sweep is for spinners outside off; against pace it is a gamble.",
};

function ruleTip(history: BallEvent[]): { tip: string; focus: string } {
  const w = analyse(history);
  if (w.timing === "early") return { tip: "You're through your shots early. Wait for the ball to reach the ring, especially against slower balls and spin.", focus: "Timing" };
  if (w.timing === "late") return { tip: "You're late on the quicker balls. Start your shot as the ball pitches.", focus: "Timing" };
  const counts = new Map<ShotId, { n: number; bad: number }>();
  for (const b of history) {
    if (!b.shot) continue;
    const c = counts.get(b.shot) ?? { n: 0, bad: 0 };
    c.n++;
    if (b.wicket || (b.batRuns ?? 0) === 0) c.bad++;
    counts.set(b.shot, c);
  }
  const worst = [...counts.entries()].filter(([s]) => s !== "defend").sort((a, b) => b[1].bad / b[1].n - a[1].bad / a[1].n)[0];
  if (worst) return { tip: SHOT_TIPS[worst[0]], focus: SHOT_NAME[worst[0]] };
  return { tip: "Pick your own shots instead of the HIT button for bigger scores, and use aggressive running when the ball goes into the deep.", focus: "Shot selection" };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const history: BallEvent[] = Array.isArray(body?.history) ? body.history.slice(-36) : [];
  if (!history.length) return Response.json({ ...ruleTip([]), source: "rules" });
  const lines = history.map(
    (b) => `${b.delivery ? DELIVERY_NAME[b.delivery] : "ball"} ${b.lengthCat ?? ""}/${b.lineCat ?? ""} -> ${b.shot ? SHOT_NAME[b.shot] : "no shot"}, ${b.timing ?? "-"}, ${b.wicket ? "OUT" : (b.batRuns ?? 0) + " runs"}`,
  );
  const ai = await askJSON({
    system: "You are a warm, sharp batting coach in a cricket game. Give one specific tip about what the player should fix first. Shots: Defend, Straight Drive (full on stumps), Cover Drive (full outside off), Flick (full on pads), Pull (short), Hook (bouncers), Sweep (spin), Loft (full/slower, for six). Timing: hit as the ring closes.",
    prompt: `Balls faced:\n${lines.join("\n")}`,
    schema: JSON_SCHEMA,
    validate: Schema,
    timeoutMs: 4000,
  });
  return Response.json(ai ? { ...ai, source: "claude" } : { ...ruleTip(history), source: "rules" });
}
