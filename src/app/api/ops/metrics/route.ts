import type { NextRequest } from 'next/server';
import { getOpsList } from '@/lib/server/service';
import { errorResponse, json, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ops console: GET /api/ops/metrics — live metrics over all conversations. */
export async function GET(req: NextRequest) {
  try {
    requireOps(req);
    const data = await getOpsList({ filter: 'all' });
    return json({ metrics: data.metrics, total: data.total, generatedAt: data.generatedAt });
  } catch (err) {
    return errorResponse(err);
  }
}
