import type { NextRequest } from 'next/server';
import { ServiceError, tickEvalConversations } from '@/lib/server/service';
import { errorResponse, json, readJson, requireEvalHooks } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Evaluation hook: POST /api/eval/tick
 * Global virtual reminder clock for open eval conversations.
 * Body (optional): { "advance_seconds": number }
 * Default call 1 → one reminder per open conversation; call 2 → ops handoff.
 */
export async function POST(req: NextRequest) {
  try {
    requireEvalHooks();
    const body = await readJson<Record<string, unknown>>(req);
    const rawAdvance = body.advance_seconds;
    let advanceSeconds: number | undefined;
    if (rawAdvance !== undefined && rawAdvance !== null) {
      const n = Number(rawAdvance);
      if (!Number.isFinite(n) || n < 0 || n > 7 * 24 * 3600) {
        throw new ServiceError(400, 'INVALID_ADVANCE', 'advance_seconds must be between 0 and 604800.');
      }
      advanceSeconds = n;
    }
    const res = await tickEvalConversations({ advanceSeconds });
    return json({ ok: true, ...res });
  } catch (err) {
    if (err instanceof ServiceError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    return errorResponse(err);
  }
}
