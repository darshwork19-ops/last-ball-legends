// Types shared by the agent routes (server) and the AI Dugout (browser).

export interface TraceStep {
  /** tool = Claude called a game tool; answer = the agent's decision; note = a rules-engine step */
  kind: "tool" | "answer" | "note";
  name: string;
  detail: string;
}

export type AgentName = "Captain" | "Commentator" | "Coach";

export interface DugoutEntry {
  id: number;
  agent: AgentName;
  /** device = the on-device agents (no API key); claude / rules = the optional server agents */
  source: "device" | "claude" | "rules";
  /** when it happened, e.g. "Over 4" */
  when: string;
  title: string;
  steps: TraceStep[];
  ms?: number;
}
