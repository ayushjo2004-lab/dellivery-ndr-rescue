import type { NextRequest } from 'next/server';
import { tickDueConversations } from '@/lib/server/service';
import { errorResponse, json, requireCron } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Scheduled reminder/handoff clock.
 * Vercel Cron calls GET with Authorization: Bearer $CRON_SECRET. Local/dev can POST.
 */
async function handle(req: NextRequest) {
  try {
    requireCron(req);
    const res = await tickDueConversations(new Date());
    return json({ ok: true, ...res });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
