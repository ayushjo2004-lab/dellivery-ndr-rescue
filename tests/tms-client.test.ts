import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TmsClient, type FetchLike } from '../src/lib/tms/client';
import { SlidingWindowLimiter } from '../src/lib/tms/limiter';
import { isTmsError, type TmsError } from '../src/lib/tms/errors';

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function fastLimiter(limit = 1000): SlidingWindowLimiter {
  return new SlidingWindowLimiter({ limit, now: () => 0, sleep: async () => undefined });
}

async function expectTmsError(fn: () => Promise<unknown>): Promise<TmsError> {
  try {
    await fn();
  } catch (err) {
    if (isTmsError(err)) return err;
    throw new Error(`Expected TmsError, got ${String(err)}`);
  }
  throw new Error('Expected TmsError, but the call resolved');
}

test('TMS client retries 503 and 429 with backoff, honours Retry-After, and reuses the Idempotency-Key', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const sleeps: number[] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    calls.push({ url: String(input), init: init || {} });
    if (calls.length === 1) return json({ error: { code: 'UPSTREAM', message: 'temporary' } }, 503);
    if (calls.length === 2) return json({ error: { code: 'RATE_LIMITED', message: 'slow down' } }, 429, { 'retry-after': '2' });
    return json({ awb: 'AWB1', status: 'REATTEMPT_SCHEDULED', next_attempt: { date: '2026-12-15', slot: 'morning' } });
  };
  const client = new TmsClient({
    apiKey: 'tms_test_key',
    baseUrl: 'https://tms.test/',
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.5,
    limiter: fastLimiter(),
    baseDelayMs: 100,
    maxDelayMs: 1000,
  });

  const result = await client.scheduleReattempt(
    'AWB1',
    { date: '2026-12-15', slot: 'morning', note: 'Customer confirmed' },
    'ndr:AWB1:reattempt:abc',
  );

  assert.equal(result.attempts, 3);
  assert.equal(result.data.next_attempt?.date, '2026-12-15');
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.equal(call.url, 'https://tms.test/v1/shipments/AWB1/reattempt');
    assert.equal(call.init.method, 'POST');
    const headers = call.init.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer tms_test_key');
    assert.equal(headers['Idempotency-Key'], 'ndr:AWB1:reattempt:abc');
    assert.equal(headers['Content-Type'], 'application/json');
  }
  assert.equal(sleeps.length, 2);
  assert.ok(sleeps[0] >= 100, `first backoff too small: ${sleeps[0]}`);
  assert.ok(sleeps[1] >= 2000, `Retry-After not honoured: ${sleeps[1]}`);
  assert.equal(JSON.parse(String(calls[0].init.body)).slot, 'morning');
});

test('TMS client refuses to send any write without an Idempotency-Key', async () => {
  let called = 0;
  const client = new TmsClient({
    apiKey: 'tms_test_key',
    baseUrl: 'https://tms.test',
    fetchImpl: async () => {
      called += 1;
      return json({});
    },
    sleep: async () => undefined,
    limiter: fastLimiter(),
  });

  const err = await expectTmsError(() => client.scheduleReattempt('AWB1', { date: '2026-12-15', slot: 'morning', note: '' }, ''));
  assert.equal(err.code, 'MISSING_IDEMPOTENCY_KEY');
  assert.equal(err.retryable, false);
  assert.equal(err.ambiguous, false);
  assert.equal(called, 0);
});

test('TMS client fails fast on definite 4xx rejections and marks them non-ambiguous', async () => {
  let called = 0;
  const client = new TmsClient({
    apiKey: 'tms_test_key',
    baseUrl: 'https://tms.test',
    fetchImpl: async () => {
      called += 1;
      return json({ error: { code: 'SUNDAY_NOT_ALLOWED', message: 'Sunday is not a delivery day' } }, 422);
    },
    sleep: async () => {
      throw new Error('must not sleep on a definite 4xx');
    },
    limiter: fastLimiter(),
  });

  const err = await expectTmsError(() =>
    client.scheduleReattempt('AWB1', { date: '2026-12-20', slot: 'morning', note: '' }, 'ndr:AWB1:reattempt:key'),
  );
  assert.equal(err.code, 'SUNDAY_NOT_ALLOWED');
  assert.equal(err.status, 422);
  assert.equal(err.retryable, false);
  assert.equal(err.ambiguous, false);
  assert.equal(err.attempts, 1);
  assert.equal(called, 1);
});

test('TMS client flags exhausted write failures as ambiguous, but never flags GET failures', async () => {
  let called = 0;
  const client = new TmsClient({
    apiKey: 'tms_test_key',
    baseUrl: 'https://tms.test',
    maxAttempts: 3,
    baseDelayMs: 1,
    maxDelayMs: 2,
    random: () => 0,
    fetchImpl: async () => {
      called += 1;
      return json({ error: { code: 'UPSTREAM', message: 'boom' } }, 503);
    },
    sleep: async () => undefined,
    limiter: fastLimiter(),
  });

  const writeErr = await expectTmsError(() => client.switchToPrepaid('AWB1', 'ndr:AWB1:prepaid'));
  assert.equal(writeErr.retryable, true);
  assert.equal(writeErr.ambiguous, true);
  assert.equal(writeErr.status, 503);
  assert.equal(writeErr.attempts, 3);
  assert.equal(called, 3);

  called = 0;
  const readErr = await expectTmsError(() => client.getShipment('AWB1'));
  assert.equal(readErr.retryable, true);
  assert.equal(readErr.ambiguous, false);
  assert.equal(readErr.attempts, 3);
  assert.equal(called, 3);
});

test('TMS client pagination follows next_page until null', async () => {
  const urls: string[] = [];
  const fetchImpl: FetchLike = async (input) => {
    const url = new URL(String(input));
    urls.push(`${url.pathname}${url.search}`);
    const page = Number(url.searchParams.get('page') || 1);
    if (page === 1) return json({ data: [{ awb: 'A1' }, { awb: 'A2' }], page: 1, per_page: 2, total: 5, next_page: 2 });
    if (page === 2) return json({ data: [{ awb: 'A3' }, { awb: 'A4' }], page: 2, per_page: 2, total: 5, next_page: 3 });
    return json({ data: [{ awb: 'A5' }], page: 3, per_page: 2, total: 5, next_page: null });
  };
  const client = new TmsClient({
    apiKey: 'tms_test_key',
    baseUrl: 'https://tms.test',
    fetchImpl,
    sleep: async () => undefined,
    limiter: fastLimiter(),
  });

  const res = await client.listAllNdr({ status: 'open', perPage: 2 });
  assert.deepEqual(
    res.items.map((i) => i.awb),
    ['A1', 'A2', 'A3', 'A4', 'A5'],
  );
  assert.equal(res.pages, 3);
  assert.deepEqual(urls, [
    '/v1/ndr?status=open&page=1&per_page=2',
    '/v1/ndr?status=open&page=2&per_page=2',
    '/v1/ndr?status=open&page=3&per_page=2',
  ]);
});

test('rate limiter allows N requests per key per sliding window and never blocks a different key', async () => {
  let now = 0;
  const sleeps: number[] = [];
  const limiter = new SlidingWindowLimiter({
    limit: 3,
    windowMs: 60_000,
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
  });

  for (let i = 0; i < 3; i++) await limiter.acquire('key-a');
  assert.equal(now, 0);
  assert.equal(sleeps.length, 0);
  assert.equal(limiter.usage('key-a'), 3);

  // The 4th request in the same minute waits for the window to slide.
  await limiter.acquire('key-a');
  assert.ok(now >= 60_000, `expected to wait out the window, now=${now}`);
  assert.equal(sleeps.length, 1);
  assert.equal(limiter.usage('key-a'), 1);

  // A different TMS key has its own bucket.
  const before = now;
  await limiter.acquire('key-b');
  assert.equal(now, before);
  assert.equal(limiter.usage('key-b'), 1);
});

test('TMS client buckets the limiter by base URL + hashed key and never stores the raw key in the limiter key', async () => {
  let clock = 0;
  const sleeps: number[] = [];
  const limiter = new SlidingWindowLimiter({
    limit: 2,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
  });
  const fetchImpl: FetchLike = async () => json({ ok: true });
  const clientA = new TmsClient({ apiKey: 'tms_super_secret_key_a', baseUrl: 'https://tms.test', limiter, fetchImpl, sleep: async () => undefined, maxAttempts: 1 });
  const clientB = new TmsClient({ apiKey: 'tms_super_secret_key_b', baseUrl: 'https://tms.test', limiter, fetchImpl, sleep: async () => undefined, maxAttempts: 1 });

  assert.equal(clientA.limiterKey.includes('tms_super_secret_key_a'), false);
  assert.notEqual(clientA.limiterKey, clientB.limiterKey);

  await clientA.getShipment('A1');
  await clientA.getShipment('A2');
  assert.equal(sleeps.length, 0);
  await clientA.getShipment('A3');
  assert.equal(sleeps.length, 1);

  // Key B is unaffected while key A is cooling down.
  const waitsBefore = sleeps.length;
  await clientB.getShipment('B1');
  assert.equal(sleeps.length, waitsBefore);
});
