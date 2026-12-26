import { NextResponse, type NextRequest } from 'next/server';
import { config } from '../config';
import { logger } from '../logger';
import { ServiceError } from './service';

export function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {}),
    },
  });
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ServiceError) {
    return json({ error: { code: err.code, message: err.message } }, err.status);
  }
  if (err instanceof SyntaxError) {
    return json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } }, 400);
  }
  logger.error('api.unhandled_error', { error: err instanceof Error ? err.message : 'unknown' });
  return json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' } }, 500);
}

export async function readJson<T = Record<string, unknown>>(req: NextRequest): Promise<T> {
  let text = '';
  try {
    text = await req.text();
  } catch {
    throw new ServiceError(400, 'INVALID_BODY', 'Could not read request body.');
  }
  if (!text.trim()) return {} as T;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ServiceError(400, 'INVALID_BODY', 'Request body must be a JSON object.');
    }
    return parsed as T;
  } catch (err) {
    if (err instanceof ServiceError) throw err;
    throw new ServiceError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

export function requireEvalHooks(): void {
  if (!config.evalHooksEnabled) {
    throw new ServiceError(404, 'EVAL_HOOKS_DISABLED', 'Evaluation hooks are disabled. Set EVAL_HOOKS_ENABLED=true.');
  }
}

/** Optional shared passcode for ops routes (leave OPS_PASSCODE unset for an open pilot demo). */
export function requireOps(req: NextRequest): void {
  if (!config.opsPasscode) return;
  const header = req.headers.get('x-ops-passcode') || '';
  const query = req.nextUrl.searchParams.get('passcode') || '';
  if (header !== config.opsPasscode && query !== config.opsPasscode) {
    throw new ServiceError(401, 'OPS_AUTH_REQUIRED', 'Ops passcode required.');
  }
}

export function requireCron(req: NextRequest): void {
  if (!config.cronSecret) return;
  const auth = req.headers.get('authorization') || '';
  const header = req.headers.get('x-cron-secret') || '';
  const query = req.nextUrl.searchParams.get('secret') || '';
  const ok = auth === `Bearer ${config.cronSecret}` || header === config.cronSecret || query === config.cronSecret;
  if (!ok) throw new ServiceError(401, 'CRON_AUTH_REQUIRED', 'Cron secret required.');
}

export function requireStringField(body: Record<string, unknown>, field: string, opts: { maxLength?: number } = {}): string {
  const value = body[field];
  if (typeof value !== 'string' || !value.trim()) {
    throw new ServiceError(400, 'MISSING_FIELD', `Field "${field}" must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (opts.maxLength && trimmed.length > opts.maxLength) {
    throw new ServiceError(400, 'FIELD_TOO_LONG', `Field "${field}" exceeds ${opts.maxLength} characters.`);
  }
  return trimmed;
}
