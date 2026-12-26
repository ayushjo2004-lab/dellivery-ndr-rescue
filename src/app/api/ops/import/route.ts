import type { NextRequest } from 'next/server';
import { importOpenNdrConversations } from '@/lib/server/service';
import { errorResponse, json, readJson, requireCron, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Ops helper: POST /api/ops/import { limit } — pulls open NDRs from the server's
 * TMS_API_KEY (sandbox feed) and opens conversations for any AWB not already in the desk.
 * Guarded by OPS_PASSCODE (when configured) or CRON_SECRET.
 */
export async function POST(req: NextRequest) {
  try {
    let body: { limit?: unknown } = {};
    try {
      requireOps(req);
      body = await readJson<{ limit?: unknown }>(req);
    } catch (err) {
      // Also allow the cron secret for unattended seeding.
      requireCron(req);
      void err;
      body = {};
    }
    const limit = Number(body.limit ?? 10);
    const res = await importOpenNdrConversations(Number.isFinite(limit) ? limit : 10);
    return json({ ok: true, ...res });
  } catch (err) {
    return errorResponse(err);
  }
}
