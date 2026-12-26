import type { NextRequest } from 'next/server';
import { queueCallbackForConversation } from '@/lib/server/service';
import { errorResponse, json, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Bonus ops API: POST /api/ops/conversations/{id}/callback — queue a callback task for this conversation. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireOps(req);
    const { id } = await ctx.params;
    const task = await queueCallbackForConversation(id);
    return json({ task }, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
