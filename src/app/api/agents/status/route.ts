// GET /api/agents/status: whether Claude is switched on for the AI agents (no secrets returned).
import { connection } from "next/server";
import { CLAUDE_MODEL, aiConfigured } from "@/lib/ai/claude";

export async function GET() {
  // read the key on every request, so adding one on Vercel switches the agents on without a rebuild
  await connection();
  return Response.json({ claude: aiConfigured(), model: aiConfigured() ? CLAUDE_MODEL : null });
}
