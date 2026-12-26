import type { NextRequest } from 'next/server';
import { sendHumanMessage } from '@/lib/server/service';
import { errorResponse, json, readJson, requireOps, requireStringField } from '@/lib/server/http';
import { toClientConversation } from '@/lib/metrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ops console: POST /api/ops/conversations/{id}/messages { text } — manual reply from a human agent. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireOps(req);
    const { id } = await ctx.params;
    const body = await readJson<Record<string, unknown>>(req);
    const text = requireStringField(body, 'text', { maxLength: 2000 });
    const conv = await sendHumanMessage(id, text);
    return json({ conversation: toClientConversation(conv) });
  } catch (err) {
    return errorResponse(err);
  }
}
