import type { NextRequest } from 'next/server';
import { getOpsList } from '@/lib/server/service';
import { errorResponse, json, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ops console: GET /api/ops/conversations?filter=&reason=&language=&q= */
export async function GET(req: NextRequest) {
  try {
    requireOps(req);
    const sp = req.nextUrl.searchParams;
    const data = await getOpsList({
      filter: sp.get('filter') || 'all',
      reason: sp.get('reason') || 'all',
      language: sp.get('language') || 'all',
      q: sp.get('q') || '',
    });
    return json(data);
  } catch (err) {
    return errorResponse(err);
  }
}
