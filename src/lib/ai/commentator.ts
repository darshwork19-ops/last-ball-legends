// The Commentator agent, on the device: reads the moment (what happened, who, the match state)
// and builds a TV line from it. No API key. It avoids repeating itself within a match.
// Made by Darsh Shah and Vion Dsouza.
import type { TraceStep } from "./agentTypes";

export interface Moment {
  kind: "six" | "four" | "wicket";
  how?: string; // dismissal kind
  batter: string;
  bowler: string;
  shot?: string | null;
  delivery?: string;
  batterScore: number;
  need: number | null; // runs needed when chasing
  ballsLeft: number;
}

const SIX = [
  "{b} launches it! That's gone deep into the {stand}.",
  "Out of the screws, {b}! Six all the way.",
  "{b} picks the {del} early and deposits it into the crowd.",
  "That is enormous from {b}. Someone in the {stand} has a souvenir.",
  "Clean as you like. {b} clears the rope with ease.",
];
const FOUR = [
  "Timed to perfection by {b}. Races away for four.",
  "{b} finds the gap, and no fielder is getting there.",
  "Crisp from {b}. That's four more.",
  "{bw} strays and {b} cashes in. Boundary.",
  "Lovely hands from {b}. Four.",
];
const OUT: Record<string, string[]> = {
  bowled: ["Timber! {bw} knocks {b}'s stumps over.", "Through the gate! {b} is bowled by {bw}.", "Bowled him! The {del} does {b} completely."],
  caught: ["In the air... and taken! {b} has to go.", "{b} picks out the fielder. {bw} strikes.", "Caught! {b} went for it and found a safe pair of hands."],
  lbw: ["Plumb! {bw} traps {b} in front.", "Given! {b} is lbw and that looked out from here."],
  stumped: ["Quick hands from the keeper! {b} is stumped.", "{b} dances down and misses. Stumped!"],
  runout: ["Direct hit! {b} is short of the crease.", "Mix-up in the middle, and {b} pays for it. Run out."],
};

const used = new Set<string>();

function fill(t: string, m: Moment) {
  return t
    .replace(/\{b\}/g, m.batter)
    .replace(/\{bw\}/g, m.bowler)
    .replace(/\{del\}/g, m.delivery ?? "ball")
    .replace(/\{stand\}/g, ["second tier", "top deck", "members' stand", "east stand"][m.batter.length % 4]);
}

export function callMoment(m: Moment, r: () => number = Math.random): { line: string; trace: TraceStep[] } {
  const pool = m.kind === "six" ? SIX : m.kind === "four" ? FOUR : OUT[m.how ?? ""] ?? OUT.caught;
  const fresh = pool.filter((t) => !used.has(t));
  const tpl = (fresh.length ? fresh : pool)[Math.floor(r() * (fresh.length || pool.length))];
  used.add(tpl);
  let line = fill(tpl, m);
  // add the match context a real commentator would
  let ctx = "";
  if (m.kind !== "wicket" && m.batterScore >= 50 && m.batterScore - (m.kind === "six" ? 6 : 4) < 50) ctx = ` That brings up a brilliant fifty!`;
  else if (m.need !== null && m.need <= 0) ctx = " And that wins it!";
  else if (m.need !== null && m.kind !== "wicket") ctx = ` ${m.need} needed off ${m.ballsLeft} now.`;
  else if (m.need !== null && m.kind === "wicket") ctx = ` Big moment: ${m.need} still needed off ${m.ballsLeft}.`;
  line += ctx;
  return {
    line,
    trace: [
      { kind: "note", name: "read the moment", detail: `${m.kind === "wicket" ? `Wicket (${m.how})` : m.kind.toUpperCase()} · ${m.batter} on ${m.batterScore}${m.need !== null ? ` · ${m.need} to win off ${m.ballsLeft}` : ""}` },
      { kind: "tool", name: "pick a line", detail: `Chose 1 of ${pool.length} calls it hasn't used yet this match` },
      { kind: "answer", name: "call it", detail: line },
    ],
  };
}
