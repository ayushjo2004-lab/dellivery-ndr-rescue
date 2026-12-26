import type { NextRequest } from 'next/server';
import { startDemoConversation } from '@/lib/server/service';
import { errorResponse, json, readJson } from '@/lib/server/http';
import { toClientConversation } from '@/lib/metrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Customer demo: POST /api/demo/start { reason_code?, language? }
 * Mints a fresh sandbox NDR via the server TMS key and returns a chat session.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ reason_code?: unknown; language?: unknown }>(req);
    const { conversation } = await startDemoConversation({
      reason_code: typeof body.reason_code === 'string' ? body.reason_code : undefined,
      language: typeof body.language === 'string' ? body.language : undefined,
    });
    return json({ conversation: toClientConversation(conversation) }, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
