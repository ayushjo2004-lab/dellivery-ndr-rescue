import type { NextRequest } from 'next/server';
import { handleEvalTick } from '@/lib/server/eval-tick';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Evaluation helper: POST /api/eval/conversations/{id}/reminder
 * Simulates the reminder clock. First call → one reminder. Second call → ops handoff.
 * Body (optional): { "advance_seconds": number }
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleEvalTick(req, id);
}
