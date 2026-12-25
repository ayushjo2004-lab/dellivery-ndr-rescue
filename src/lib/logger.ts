import { sanitizeForLog } from './safety/pii';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/**
 * Structured logger. Every payload passes through sanitizeForLog so raw phone
 * numbers, addresses, names, TMS keys and tokens never reach stdout/log drains.
 */
export function logEvent(level: LogLevel, event: string, data: Record<string, unknown> = {}): void {
  const safe = sanitizeForLog(data) as Record<string, unknown>;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...safe });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (event: string, data?: Record<string, unknown>) => logEvent('debug', event, data),
  info: (event: string, data?: Record<string, unknown>) => logEvent('info', event, data),
  warn: (event: string, data?: Record<string, unknown>) => logEvent('warn', event, data),
  error: (event: string, data?: Record<string, unknown>) => logEvent('error', event, data),
};
