// Server-only: a small tool-using agent loop on the Claude Messages API.
// Claude may call our tools (read-only game data) as many times as it needs, within a deadline,
// then must answer in a JSON schema. Every step is recorded in a trace the game shows in the AI Dugout.
// Any failure (no key, timeout, refusal, bad output) returns result: null so callers fall back to rules.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { CLAUDE_MODEL, aiConfigured, getClient } from "./claude";

import type { TraceStep } from "./agentTypes";

export type { TraceStep };

export interface AgentTool {
  name: string;
  description: string;
  /** JSON Schema for the input: every object must set additionalProperties: false (strict tool use) */
  schema: Record<string, unknown>;
  validate: z.ZodType<unknown>;
  /** Runs on our server with the validated input; returns JSON-able data for Claude */
  run: (input: never) => unknown;
  /** One line for the Dugout: what the tool found */
  summarize?: (input: never, output: never) => string;
}

export interface AgentRun<T> {
  result: T | null;
  trace: TraceStep[];
  ms: number;
}

const short = (v: unknown, n = 140) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

export async function runAgent<T>(opts: {
  system: string;
  prompt: string;
  tools: AgentTool[];
  output: { schema: Record<string, unknown>; validate: z.ZodType<T> };
  deadlineMs: number;
  maxTurns?: number;
  maxTokens?: number;
}): Promise<AgentRun<T>> {
  const started = Date.now();
  const trace: TraceStep[] = [];
  const done = (result: T | null): AgentRun<T> => ({ result, trace, ms: Date.now() - started });
  if (!aiConfigured()) return done(null);

  const byName = new Map(opts.tools.map((t) => [t.name, t]));
  const tools = opts.tools.map(
    (t) =>
      ({
        name: t.name,
        description: t.description,
        input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema,
        strict: true,
      }) satisfies Anthropic.Beta.BetaTool,
  );
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.prompt }];
  const deadline = started + opts.deadlineMs;

  try {
    for (let turn = 0; turn < (opts.maxTurns ?? 4); turn++) {
      const remaining = deadline - Date.now();
      if (remaining < 400) break;
      const response = await getClient().beta.messages.create(
        {
          model: CLAUDE_MODEL,
          max_tokens: opts.maxTokens ?? 4000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "low", format: { type: "json_schema", schema: opts.output.schema } },
          system: opts.system,
          tools,
          messages,
        },
        { timeout: remaining, maxRetries: 0 },
      );
      if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") break;

      if (response.stop_reason === "tool_use") {
        // keep the whole assistant turn (thinking blocks included) so the conversation stays valid
        messages.push({ role: "assistant", content: response.content });
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const block of response.content) {
          if (block.type !== "tool_use") continue;
          const tool = byName.get(block.name);
          const parsed = tool?.validate.safeParse(block.input);
          if (!tool || !parsed?.success) {
            results.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: "Invalid tool or input." });
            continue;
          }
          const out = tool.run(parsed.data as never);
          trace.push({
            kind: "tool",
            name: tool.name,
            detail: tool.summarize ? tool.summarize(parsed.data as never, out as never) : short(out),
          });
          results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(out) });
        }
        messages.push({ role: "user", content: results });
        continue;
      }

      const text = response.content.find((b) => b.type === "text");
      if (!text || text.type !== "text") break;
      const parsed = opts.output.validate.safeParse(JSON.parse(text.text));
      if (!parsed.success) break;
      return done(parsed.data);
    }
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) console.warn("[agent] timed out, using rules");
    else if (error instanceof Anthropic.RateLimitError) console.warn("[agent] rate limited, using rules");
    else if (error instanceof Anthropic.APIError) console.warn(`[agent] API error ${error.status}: ${error.message}`);
    else console.warn("[agent] failed:", error instanceof Error ? error.message : error);
  }
  return done(null);
}
