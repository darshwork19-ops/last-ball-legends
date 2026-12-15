// POST /api/track: play-testing data (sign-ins, feedback, match results).
// Always logged; also forwarded to the team's Google Sheet when TESTER_SHEET_URL is set.
import { z } from "zod";

const Value = z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]);
const Event = z.object({
  kind: z.enum(["signin", "feedback", "match"]),
  testerId: z.string().max(20),
  name: z.string().max(40),
  device: z.string().max(120),
  at: z.string().max(40),
  data: z.record(z.string().max(40), Value).refine((d) => Object.keys(d).length <= 30),
});

export async function POST(req: Request) {
  let ev: z.infer<typeof Event>;
  try {
    ev = Event.parse(await req.json());
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  console.log("[tester]", JSON.stringify(ev));
  const sheet = process.env.TESTER_SHEET_URL;
  if (sheet) {
    try {
      await fetch(sheet, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(ev), redirect: "follow", signal: AbortSignal.timeout(6000) });
    } catch (e) {
      console.error("[tester] sheet forward failed", e);
    }
  }
  return Response.json({ ok: true });
}
