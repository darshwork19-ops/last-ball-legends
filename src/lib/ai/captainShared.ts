// Shared by the AI captain routes: request validation, difficulty briefs and ball descriptions.
import { z } from "zod";
import { DELIVERY_NAME, SHOT_NAME, STYLE_DELIVERIES } from "@/lib/game/config";
import { DELIVERY_TYPES, LENGTHS, LINES, SHOTS, type BallEvent, type BowlStyle, type DifficultyId } from "@/lib/game/types";

export const FIELDS = ["attacking", "balanced", "defensive", "legtrap", "spin"] as const;

export const PlanSchema = z.object({
  type: z.enum(DELIVERY_TYPES),
  line: z.enum(LINES),
  length: z.enum(LENGTHS),
  pace: z.number(),
  field: z.enum(FIELDS),
  reason: z.string().max(400),
  commentary: z.string().max(400),
});

export const EventSchema = z.object({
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

export const RequestSchema = z.object({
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

export function schemaFor(style: BowlStyle) {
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

export const CAPTAIN_SYSTEM = `You are the AI captain of the fielding side in "Last Ball Legends", a broadcast-style cricket game.
The human is batting; you choose each delivery and the field to get them out or stop the runs.
Fields: attacking (slips, catchers in), balanced, defensive (boundary riders), legtrap (for the short ball), spin (bat-pad catchers).
Rules of thumb: attack the batter's weaknesses, avoid repeating a ball that just went for 4 or 6, vary pace when they are set,
yorkers and slower balls at the death with a defensive field, and suit the pitch. Bowl within the given difficulty brief.
Write reason and commentary in lively cricket-broadcast English, short and family friendly. Use no real player names.`;

export const BRIEF: Record<DifficultyId, string> = {
  rookie: "Gentle: mostly stock balls on a good length, little variation, balanced field.",
  amateur: "Friendly club bowler: some variation, rarely tactical.",
  semipro: "Starts to plan: probes the weak spots now and then.",
  pro: "Professional: reads the batter's last few balls and attacks weaknesses.",
  legend: "Elite: sets the batter up over two or three balls, then springs the trap.",
  ultimate: "Ruthless international captain: never gives a free ball, perfect field changes.",
};

export function describe(b: BallEvent, i: number): string {
  const shot = b.shot ? SHOT_NAME[b.shot] : "no shot";
  const del = b.delivery ? DELIVERY_NAME[b.delivery] : "ball";
  return `${i + 1}. ${del} ${b.lengthCat ?? ""} ${b.lineCat ?? ""} -> ${shot}, timing ${b.timing ?? "-"}, ${b.wicket ? "WICKET" : `${b.batRuns ?? b.runs} run(s)`}`;
}

