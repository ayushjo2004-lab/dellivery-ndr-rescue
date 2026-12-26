import type { NextRequest } from 'next/server';
import { ServiceError, getOpsConversation } from '@/lib/server/service';
import { json, requireEvalHooks } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Evaluation helper: inspect the safe conversation state (never returns TMS keys). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireEvalHooks();
    const { id } = await ctx.params;
    const conversation = await getOpsConversation(id);
    return json({ conversation });
  } catch (err) {
    if (err instanceof ServiceError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    return json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } }, 500);
  }
}
