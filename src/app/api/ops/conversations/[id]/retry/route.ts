import type { NextRequest } from 'next/server';
import { retryWriteback } from '@/lib/server/service';
import { errorResponse, json, requireOps } from '@/lib/server/http';
import { toClientConversation } from '@/lib/metrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Ops console: POST /api/ops/conversations/{id}/retry — safe retry with the same idempotency key. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireOps(req);
    const { id } = await ctx.params;
    const res = await retryWriteback(id);
    return json({ ok: res.ok, conversation: toClientConversation(res.conversation), messages: res.replies });
  } catch (err) {
    return errorResponse(err);
  }
}
