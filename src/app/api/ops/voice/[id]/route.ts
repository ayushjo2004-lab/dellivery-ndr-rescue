import type { NextRequest } from 'next/server';
import { setVoiceCallbackStatus } from '@/lib/server/service';
import { errorResponse, json, readJson, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Bonus ops API: PATCH /api/ops/voice/{id} { status: 'queued'|'called'|'skipped', note? } */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireOps(req);
    const { id } = await ctx.params;
    const body = await readJson<{ status?: unknown; note?: unknown }>(req);
    const task = await setVoiceCallbackStatus(id, body.status, body.note);
    return json({ task });
  } catch (err) {
    return errorResponse(err);
  }
}
