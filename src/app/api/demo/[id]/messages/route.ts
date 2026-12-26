import type { NextRequest } from 'next/server';
import { handleCustomerMessage, getConversationOrThrow } from '@/lib/server/service';
import { errorResponse, json, readJson, requireStringField } from '@/lib/server/http';
import { toClientConversation } from '@/lib/metrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Customer demo: POST /api/demo/{id}/messages { text } */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readJson<Record<string, unknown>>(req);
    const text = requireStringField(body, 'text', { maxLength: 2000 });
    const res = await handleCustomerMessage(id, text);
    return json({
      messages: res.replies,
      conversation: toClientConversation(res.conversation),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Customer demo: GET /api/demo/{id}/messages — rehydrate an existing session. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const conv = await getConversationOrThrow(id);
    return json({ conversation: toClientConversation(conv) });
  } catch (err) {
    return errorResponse(err);
  }
}
