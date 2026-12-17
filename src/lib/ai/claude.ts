// Server-only helper: one Claude call that must return JSON matching a schema, fast.
// The API key comes from ANTHROPIC_API_KEY (a Vercel environment variable); it never reaches the browser.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  client ??= new Anthropic({ maxRetries: 0 });
  return client;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

/**
 * Ask Claude for JSON. Returns null on any failure (no key, timeout, refusal, bad JSON)
 * so callers can fall back to rules; the game must never wait on this.
 */
export async function askJSON<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  validate: z.ZodType<T>;
  timeoutMs: number;
  maxTokens?: number;
}): Promise<T | null> {
  if (!aiConfigured()) return null;
  try {
    const response = await getClient().beta.messages.create(
      {
        model: CLAUDE_MODEL,
        max_tokens: opts.maxTokens ?? 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: opts.schema } },
        system: opts.system,
        messages: [{ role: "user", content: opts.prompt }],
      },
      { timeout: opts.timeoutMs, maxRetries: 0 },
    );
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return null;
    const parsed = opts.validate.safeParse(JSON.parse(text.text));
    return parsed.success ? parsed.data : null;
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) {
      console.warn("[ai] Claude timed out, using rules");
    } else if (error instanceof Anthropic.RateLimitError) {
      console.warn("[ai] rate limited, using rules");
    } else if (error instanceof Anthropic.APIError) {
      console.warn(`[ai] API error ${error.status}: ${error.message}`);
    } else {
      console.warn("[ai] failed:", error instanceof Error ? error.message : error);
    }
    return null;
  }
}
