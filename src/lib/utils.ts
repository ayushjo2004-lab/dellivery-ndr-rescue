import { createHash, randomBytes } from 'node:crypto';
import type { BrandConfig } from './types';
import { PILOT_BRAND_CONFIGS } from './config';

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(9).toString('hex')}`;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function shortHash(value: string, length = 16): string {
  return sha256Hex(value).slice(0, length);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function safeJsonParse<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** Calendar date in IST (Asia/Kolkata) as YYYY-MM-DD. */
export function istDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Add calendar days to a YYYY-MM-DD string without timezone drift. */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Day of week for a calendar date: 0 = Sunday … 6 = Saturday. */
export function weekdayOf(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12)).getUTCDay();
}

export function daysBetween(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86_400_000);
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatDateLong(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12));
  const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'long', timeZone: 'UTC' }).format(dt);
  return `${weekday}, ${d} ${MONTHS[(m || 1) - 1]} ${y}`;
}

export function formatDateShort(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${d} ${MONTHS[(m || 1) - 1].slice(0, 3)}`;
}

export function formatRelativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const delta = now - new Date(iso).getTime();
  const abs = Math.abs(delta);
  if (abs < 60_000) return 'just now';
  if (abs < 3_600_000) return `${Math.round(abs / 60_000)}m ago`;
  if (abs < 86_400_000) return `${Math.round(abs / 3_600_000)}h ago`;
  return `${Math.round(abs / 86_400_000)}d ago`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.round((ms % 3_600_000) / 60_000);
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

export function formatInr(value: number, decimals = 2): string {
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

export function usdToInr(usd: number, rate: number): number {
  return usd * rate;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function titleCase(value: string): string {
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const DEFAULT_ALLOWED = ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'] as const;

/** G2: brand-level configuration. Override any brand via BRAND_CONFIG_JSON env. */
export function getBrandConfig(brand: string): BrandConfig {
  let overrides: Record<string, Partial<BrandConfig>> = {};
  if (process.env.BRAND_CONFIG_JSON) {
    overrides = safeJsonParse<Record<string, Partial<BrandConfig>>>(process.env.BRAND_CONFIG_JSON, {});
  }
  const base = overrides[brand] || overrides['*'] || {};
  return {
    brand,
    tone: base.tone || PILOT_BRAND_CONFIGS[brand]?.tone || 'warm',
    allowedActions: (base.allowedActions as BrandConfig['allowedActions']) || [...DEFAULT_ALLOWED],
    languages: (base.languages as BrandConfig['languages']) || ['en', 'hi', 'hinglish', 'ta'],
  };
}

export function normalizeActionList(input: unknown): string[] {
  if (Array.isArray(input)) return input.map(String);
  if (typeof input === 'string') return input.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
