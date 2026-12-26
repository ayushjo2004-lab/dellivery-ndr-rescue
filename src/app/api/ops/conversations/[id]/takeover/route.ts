import type { NextRequest } from 'next/server';
import { setHumanTakeover } from '@/lib/server/service';
import { errorResponse, json, readJson, requireOps } from '@/lib/server/http';
import { toClientConversation } from '@/lib/metrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ops console: POST /api/ops/conversations/{id}/takeover { enabled: boolean } */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireOps(req);
    const { id } = await ctx.params;
    const body = await readJson<{ enabled?: unknown }>(req);
    const enabled = body.enabled !== false;
    const conv = await setHumanTakeover(id, enabled);
    return json({ conversation: toClientConversation(conv) });
  } catch (err) {
    return errorResponse(err);
  }
}
