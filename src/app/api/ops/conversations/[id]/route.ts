import type { NextRequest } from 'next/server';
import { getOpsConversation } from '@/lib/server/service';
import { errorResponse, json, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ops console: GET /api/ops/conversations/{id} — full conversation, timeline, write-backs. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireOps(req);
    const { id } = await ctx.params;
    const conversation = await getOpsConversation(id);
    return json({ conversation });
  } catch (err) {
    return errorResponse(err);
  }
}
