export class TmsError extends Error {
  status?: number;
  code: string;
  retryable: boolean;
  /**
   * True when a write may have been applied by the TMS even though we did not
   * receive a successful response (network drop, timeout, 5xx). Callers must
   * verify before retrying with a new intent.
   */
  ambiguous: boolean;
  attempts: number;
  retryAfterMs?: number;

  constructor(
    message: string,
    opts: {
      status?: number;
      code?: string;
      retryable?: boolean;
      ambiguous?: boolean;
      attempts?: number;
      retryAfterMs?: number;
    } = {},
  ) {
    super(message);
    this.name = 'TmsError';
    this.status = opts.status;
    this.code = opts.code || 'TMS_ERROR';
    this.retryable = opts.retryable ?? false;
    this.ambiguous = opts.ambiguous ?? false;
    this.attempts = opts.attempts ?? 0;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export function isTmsError(err: unknown): err is TmsError {
  return err instanceof TmsError || (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'TmsError');
}
