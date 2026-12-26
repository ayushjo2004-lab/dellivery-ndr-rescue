import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextRequest } from 'next/server';
import { errorResponse, json, requireOps } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Ops console: GET /api/ops/eval — serves the committed G1 harness report
 * (data/eval_report.json) produced by `npm run eval`.
 */
export async function GET(req: NextRequest) {
  try {
    requireOps(req);
    const file = path.join(process.cwd(), 'data', 'eval_report.json');
    const raw = await fs.readFile(file, 'utf8');
    const report = JSON.parse(raw) as Record<string, unknown>;
    return json({ report, source: 'data/eval_report.json' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return json({ error: { code: 'EVAL_REPORT_MISSING', message: 'Run npm run eval to generate data/eval_report.json.' } }, 404);
    }
    return errorResponse(err);
  }
}
