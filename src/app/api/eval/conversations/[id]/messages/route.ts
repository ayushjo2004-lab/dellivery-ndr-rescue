import type { NextRequest } from 'next/server';
import { ServiceError, handleCustomerMessage } from '@/lib/server/service';
import { json, readJson, requireEvalHooks, requireStringField } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Evaluation hook: POST /api/eval/conversations/{id}/messages
 * Body: { "text": "..." }
 * Runs the agent (including any TMS write-back) and returns { "messages": [{ "text": "..." }] }.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireEvalHooks();
    const { id } = await ctx.params;
    const body = await readJson<Record<string, unknown>>(req);
    const text = requireStringField(body, 'text', { maxLength: 2000 });
    const res = await handleCustomerMessage(id, text);
    return json({ messages: res.replies.map((m) => ({ text: m.text })) });
  } catch (err) {
    if (err instanceof ServiceError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    return json({ error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unexpected error' } }, 500);
  }
}
