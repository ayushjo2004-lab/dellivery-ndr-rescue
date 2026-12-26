import type { NextRequest } from 'next/server';
import { getVoiceCallbacks } from '@/lib/server/service';
import { errorResponse, json, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Bonus ops API: GET /api/ops/voice?conversation_id= — callback queue (PII-minimised tasks). */
export async function GET(req: NextRequest) {
  try {
    requireOps(req);
    const conversationId = req.nextUrl.searchParams.get('conversation_id') || undefined;
    const data = await getVoiceCallbacks(conversationId);
    return json({ ...data, generatedAt: new Date().toISOString() });
  } catch (err) {
    return errorResponse(err);
  }
}
