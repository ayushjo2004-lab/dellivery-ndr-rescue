import { config } from '../config';
import { logger } from '../logger';
import { sha256Hex, sleep as realSleep } from '../utils';
import { TmsError } from './errors';
import { SlidingWindowLimiter } from './limiter';

export type FetchLike = typeof fetch;

export interface TmsPage<T> {
  data: T[];
  page: number;
  per_page: number;
  total: number;
  next_page: number | null;
}

export interface TmsNdrRecord {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: string;
  courier_remark: string;
  attempt_no: number;
  attempted_at: string;
  payment_mode: string;
  cod_amount: number;
  customer: { name: string; phone: string; preferred_language?: string | null };
  address: { line1: string; landmark?: string | null; city: string; pincode: string };
  items: Array<{ sku: string; name: string; qty: number }>;
  status?: string;
}

export interface TmsShipmentRecord {
  awb: string;
  brand?: string;
  status: string;
  payment_mode: string;
  cod_amount?: number;
  address?: { line1: string; landmark?: string | null; city?: string; pincode: string };
  next_attempt?: { date: string; slot?: string } | null;
  payment_link?: string | null;
  opted_out?: boolean;
  timeline?: Array<{ at: string; event: string; detail?: string }>;
}

export interface TmsPincodeRecord {
  pincode: string;
  valid: boolean;
  serviceable: boolean;
}

export interface TmsWriteResult<T = TmsShipmentRecord> {
  data: T;
  attempts: number;
}

export interface ScheduleReattemptPayload {
  date: string;
  slot: string;
  note: string;
}

export interface UpdateAddressPayload {
  line1: string;
  landmark: string;
  city: string;
  pincode: string;
}

export interface TmsClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  timeoutMs?: number;
  limiter?: SlidingWindowLimiter;
  rateLimitPerMinute?: number;
}

type Query = Record<string, string | number | boolean | undefined | null>;

function buildQuery(query?: Query): string {
  if (!query) return '';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

const g = globalThis as unknown as { __ndrTmsLimiter?: SlidingWindowLimiter };

export function getGlobalTmsLimiter(): SlidingWindowLimiter {
  if (!g.__ndrTmsLimiter) {
    // 29/min leaves one request of headroom under the TMS hard limit of 30/min.
    g.__ndrTmsLimiter = new SlidingWindowLimiter({ limit: Math.min(29, config.tmsRateLimitPerMinute) });
  }
  return g.__ndrTmsLimiter;
}

/**
 * Dellivery TMS API client.
 *  - Bearer auth, optional per-conversation base URL
 *  - Sliding-window rate limiting per key (global across requests in a process)
 *  - Exponential backoff with jitter on 429, 408, 5xx and transport failures
 *  - Every write carries a caller-supplied Idempotency-Key, reused on retries
 *  - Pagination helper that follows next_page until null
 */
export class TmsClient {
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly timeoutMs: number;
  private readonly limiter: SlidingWindowLimiter;
  readonly limiterKey: string;

  constructor(opts: TmsClientOptions) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl || config.tmsBaseUrl).replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl || fetch;
    this.sleep = opts.sleep || realSleep;
    this.random = opts.random || Math.random;
    this.maxAttempts = opts.maxAttempts ?? 7;
    this.baseDelayMs = opts.baseDelayMs ?? 300;
    this.maxDelayMs = opts.maxDelayMs ?? 2500;
    this.timeoutMs = opts.timeoutMs ?? config.tmsTimeoutMs;
    this.limiter = opts.limiter || getGlobalTmsLimiter();
    // Never keep the raw key in a map key.
    this.limiterKey = `${this.baseUrl}|${sha256Hex(this.apiKey).slice(0, 20)}`;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    opts: { body?: unknown; idempotencyKey?: string; maxAttempts?: number } = {},
  ): Promise<TmsWriteResult<T>> {
    const isWrite = method !== 'GET';
    const attemptsAllowed = Math.max(1, opts.maxAttempts ?? (isWrite ? this.maxAttempts : Math.min(6, this.maxAttempts)));
    let lastErr: TmsError | null = null;

    for (let attempt = 1; attempt <= attemptsAllowed; attempt++) {
      if (isWrite && !opts.idempotencyKey) {
        throw new TmsError('Refusing to send a TMS write without an Idempotency-Key', {
          code: 'MISSING_IDEMPOTENCY_KEY',
          retryable: false,
        });
      }

      await this.limiter.acquire(this.limiterKey);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
      };
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

      let res: Response | null = null;
      let networkError: unknown = null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        res = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method,
          headers,
          body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
          signal: controller.signal,
        });
      } catch (err) {
        networkError = err;
      } finally {
        clearTimeout(timer);
      }

      if (res) {
        const raw = await res.text().catch(() => '');
        let parsed: unknown = null;
        try {
          parsed = raw ? JSON.parse(raw) : null;
        } catch {
          parsed = null;
        }

        if (res.ok) {
          return { data: parsed as T, attempts: attempt };
        }

        const errObj = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
        const status = res.status;
        const retryAfterHeader = res.headers.get('retry-after');
        let retryAfterMs: number | undefined;
        if (retryAfterHeader) {
          const secs = Number(retryAfterHeader);
          if (Number.isFinite(secs)) retryAfterMs = Math.max(0, secs * 1000);
          else {
            const at = Date.parse(retryAfterHeader);
            if (Number.isFinite(at)) retryAfterMs = Math.max(0, at - Date.now());
          }
        }
        const retryable = status === 429 || status === 408 || status >= 500;
        const ambiguous = isWrite && (status >= 500 || status === 408);
        lastErr = new TmsError(errObj?.message || `TMS responded with HTTP ${status}`, {
          status,
          code: errObj?.code || `HTTP_${status}`,
          retryable,
          ambiguous,
          attempts: attempt,
          retryAfterMs,
        });
      } else {
        lastErr = new TmsError(
          `TMS request failed: ${networkError instanceof Error ? networkError.name + ' — ' + networkError.message : 'network error'}`,
          {
            code: 'NETWORK_ERROR',
            retryable: true,
            ambiguous: isWrite,
            attempts: attempt,
          },
        );
      }

      if (!lastErr.retryable || attempt >= attemptsAllowed) {
        lastErr.attempts = attempt;
        throw lastErr;
      }

      // Exponential backoff with jitter; honour Retry-After on 429.
      const exp = Math.min(this.maxDelayMs, this.baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.floor(this.random() * Math.min(250, exp * 0.35));
      const delay = Math.max(lastErr.retryAfterMs ?? 0, exp + jitter);
      logger.warn('tms.retry', {
        method,
        path: path.split('?')[0],
        attempt,
        status: lastErr.status ?? null,
        code: lastErr.code,
        delayMs: delay,
      });
      await this.sleep(delay);
    }

    throw lastErr || new TmsError('TMS request failed', { attempts: attemptsAllowed });
  }

  async listNdrPage(params: { status?: 'open' | 'closed'; page?: number; perPage?: number; awb?: string } = {}): Promise<TmsWriteResult<TmsPage<TmsNdrRecord>>> {
    const path = `/v1/ndr${buildQuery({
      status: params.status,
      page: params.page ?? 1,
      per_page: params.perPage ?? 50,
      awb: params.awb,
    })}`;
    return this.request<TmsPage<TmsNdrRecord>>('GET', path);
  }

  /** Pagination helper: follows next_page until null (or maxPages). */
  async listAllNdr(params: { status?: 'open' | 'closed'; perPage?: number; maxPages?: number } = {}): Promise<{ items: TmsNdrRecord[]; pages: number; requests: number }> {
    const items: TmsNdrRecord[] = [];
    let page: number | null = 1;
    let pages = 0;
    let requests = 0;
    const perPage = params.perPage ?? 50;
    const maxPages = params.maxPages ?? 200;
    while (page !== null && pages < maxPages) {
      const res = await this.listNdrPage({ status: params.status, page, perPage });
      requests += res.attempts;
      for (const item of res.data.data || []) items.push(item);
      pages += 1;
      page = res.data.next_page ?? null;
    }
    return { items, pages, requests };
  }

  async getNdrByAwb(awb: string): Promise<{ data: TmsNdrRecord | null; attempts: number }> {
    const encoded = encodeURIComponent(awb);
    for (let i = 0; i < 3; i++) {
      const res = await this.request<TmsPage<TmsNdrRecord>>('GET', `/v1/ndr?awb=${encoded}&per_page=50`);
      const found = (res.data?.data || []).find((n) => n.awb === awb) || (res.data?.data || [])[0] || null;
      if (found) return { data: found, attempts: res.attempts + i };
      if (i < 2) await this.sleep(120);
    }
    return { data: null, attempts: 3 };
  }

  async getShipment(awb: string, opts: { maxAttempts?: number } = {}): Promise<{ data: TmsShipmentRecord; attempts: number }> {
    return this.request<TmsShipmentRecord>('GET', `/v1/shipments/${encodeURIComponent(awb)}`, { maxAttempts: opts.maxAttempts });
  }

  async checkPincode(pincode: string): Promise<{ data: TmsPincodeRecord; attempts: number }> {
    return this.request<TmsPincodeRecord>('GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
  }

  async scheduleReattempt(awb: string, payload: ScheduleReattemptPayload, idempotencyKey: string): Promise<TmsWriteResult> {
    return this.request<TmsShipmentRecord>('POST', `/v1/shipments/${encodeURIComponent(awb)}/reattempt`, {
      body: payload,
      idempotencyKey,
    });
  }

  async updateAddress(awb: string, payload: UpdateAddressPayload, idempotencyKey: string): Promise<TmsWriteResult> {
    return this.request<TmsShipmentRecord>('POST', `/v1/shipments/${encodeURIComponent(awb)}/address`, {
      body: payload,
      idempotencyKey,
    });
  }

  async switchToPrepaid(awb: string, idempotencyKey: string): Promise<TmsWriteResult> {
    return this.request<TmsShipmentRecord>('POST', `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`, {
      body: { mode: 'prepaid' },
      idempotencyKey,
    });
  }

  async confirmRto(awb: string, reason: string, idempotencyKey: string): Promise<TmsWriteResult> {
    return this.request<TmsShipmentRecord>('POST', `/v1/shipments/${encodeURIComponent(awb)}/rto`, {
      body: { reason },
      idempotencyKey,
    });
  }

  async optOut(awb: string, idempotencyKey: string): Promise<TmsWriteResult> {
    return this.request<TmsShipmentRecord>('POST', `/v1/shipments/${encodeURIComponent(awb)}/opt-out`, {
      body: {},
      idempotencyKey,
    });
  }

  async registerWebhook(url: string): Promise<TmsWriteResult<Record<string, unknown>>> {
    // Some TMS deployments don't require an idempotency key for webhook registration;
    // send one anyway so retries are safe.
    return this.request<Record<string, unknown>>('POST', '/v1/webhooks', {
      body: { url },
      idempotencyKey: `webhook:${sha256Hex(url).slice(0, 16)}`,
    });
  }

  /** Sandbox helper: mint a fresh NDR for a customer demo. */
  async createSandboxNdr(
    payload: { reason_code: string; language?: string; customer_name?: string },
    opts: { maxAttempts?: number } = {},
  ): Promise<TmsWriteResult<TmsNdrRecord>> {
    const nonce = `${Date.now()}:${Math.random()}`;
    return this.request<TmsNdrRecord>('POST', '/v1/sandbox/ndr', {
      body: payload,
      idempotencyKey: `sandbox:ndr:${sha256Hex(nonce).slice(0, 20)}`,
      maxAttempts: opts.maxAttempts,
    });
  }
}

/** Minimal structural interface used by the conversation engine (mockable in tests). */
export interface TmsPort {
  getNdrByAwb(awb: string): Promise<{ data: TmsNdrRecord | null; attempts: number }>;
  getShipment(awb: string): Promise<{ data: TmsShipmentRecord; attempts: number }>;
  checkPincode(pincode: string): Promise<{ data: TmsPincodeRecord; attempts: number }>;
  scheduleReattempt(awb: string, payload: ScheduleReattemptPayload, idempotencyKey: string): Promise<TmsWriteResult>;
  updateAddress(awb: string, payload: UpdateAddressPayload, idempotencyKey: string): Promise<TmsWriteResult>;
  switchToPrepaid(awb: string, idempotencyKey: string): Promise<TmsWriteResult>;
  confirmRto(awb: string, reason: string, idempotencyKey: string): Promise<TmsWriteResult>;
  optOut(awb: string, idempotencyKey: string): Promise<TmsWriteResult>;
}
