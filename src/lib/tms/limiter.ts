/**
 * Sliding-window rate limiter, keyed per (TMS base URL + API key hash).
 * Keeps a 1-2 request safety margin below the TMS limit of 30/min.
 */
export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(opts: { limit: number; windowMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> }) {
    this.limit = Math.max(1, opts.limit);
    this.windowMs = opts.windowMs ?? 60_000;
    this.now = opts.now ?? (() => Date.now());
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async acquire(key: string): Promise<number> {
    for (let guard = 0; guard < 1000; guard++) {
      const t = this.now();
      const arr = (this.hits.get(key) || []).filter((ts) => t - ts < this.windowMs);
      this.hits.set(key, arr);
      if (arr.length < this.limit) {
        arr.push(t);
        return 0;
      }
      const waitMs = Math.max(5, arr[0] + this.windowMs - t + 10);
      await this.sleep(waitMs);
    }
    return 0;
  }

  /** Visible for diagnostics/tests. */
  usage(key: string): number {
    const t = this.now();
    const arr = (this.hits.get(key) || []).filter((ts) => t - ts < this.windowMs);
    this.hits.set(key, arr);
    return arr.length;
  }

  reset(): void {
    this.hits.clear();
  }
}
