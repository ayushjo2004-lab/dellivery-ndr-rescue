import type { NextRequest } from 'next/server';
import { handleEvalTick } from '@/lib/server/eval-tick';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Alias of /reminder with the same clock semantics and optional advance_seconds. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleEvalTick(req, id);
}
