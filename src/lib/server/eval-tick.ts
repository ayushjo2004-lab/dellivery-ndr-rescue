import type { NextRequest } from 'next/server';
import { config } from '../config';
import { ServiceError, tickConversation } from './service';
import { json, readJson, requireEvalHooks } from './http';

/**
 * Shared handler for the optional eval reminder clock.
 * Calls advance a virtual clock: with an explicit `advance_seconds` it moves
 * forward from real "now"; with no body it jumps to the next armed deadline, so
 * call 1 sends the single reminder and call 2 hands the conversation to ops.
 * No request is ever sent to the customer after STOP.
 */
export async function handleEvalTick(req: NextRequest, id: string): Promise<Response> {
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
    const res = await tickConversation(id, { advanceSeconds });
    return json({
      messages: res.messages.map((m) => ({ text: m.text })),
      reminder_sent: res.reminderSent,
      handed_to_ops: res.handoff,
      stage: res.conversation.stage,
      outcome: res.conversation.outcome,
      reminder_count: res.conversation.reminderCount,
    });
  } catch (err) {
    if (err instanceof ServiceError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    return json({ error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unexpected error' } }, 500);
  }
}
