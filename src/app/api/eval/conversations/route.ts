import type { NextRequest } from 'next/server';
import { ServiceError, createConversationFromAwb } from '@/lib/server/service';
import { errorResponse, json, readJson, requireEvalHooks, requireStringField } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Evaluation hook: POST /api/eval/conversations
 * Body: { "awb": "...", "tms_api_key": "..." }
 * Returns: { "conversation_id": "...", "messages": [{ "text": "..." }] }
 */
export async function POST(req: NextRequest) {
  try {
    requireEvalHooks();
    const body = await readJson<Record<string, unknown>>(req);
    const awb = requireStringField(body, 'awb', { maxLength: 80 });
    const tmsApiKey = requireStringField(body, 'tms_api_key', { maxLength: 300 });
    const conv = await createConversationFromAwb({
      awb,
      tmsApiKey,
      origin: 'eval',
      evalMode: true,
    });
    const messages = conv.messages
      .filter((m) => m.role === 'agent')
      .map((m) => ({ text: m.text }));
    return json({ conversation_id: conv.id, messages }, 201);
  } catch (err) {
    if (err instanceof ServiceError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    return errorResponse(err);
  }
}

export async function GET() {
  return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST with { awb, tms_api_key }.' } }, 405);
}
