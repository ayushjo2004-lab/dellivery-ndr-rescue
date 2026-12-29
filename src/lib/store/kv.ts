import fs from 'node:fs/promises';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { get as blobGet, put as blobPut } from '@vercel/blob';

/**
 * Tiny key-value contract used by the conversation store.
 * Implementations: in-memory (tests), JSON file (local dev), Upstash Redis REST,
 * Postgres/Neon (production) and Vercel Blob.
 */
export interface KvDriver {
  readonly kind: 'memory' | 'file' | 'upstash' | 'postgres' | 'blob';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  sadd(key: string, member: string): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
}

export class MemoryKvDriver implements KvDriver {
  readonly kind = 'memory' as const;
  private strings = new Map<string, string>();
  private sets = new Map<string, Set<string>>();

  async get(key: string): Promise<string | null> {
    return this.strings.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.strings.set(key, value);
  }
  async del(key: string): Promise<void> {
    this.strings.delete(key);
    this.sets.delete(key);
  }
  async sadd(key: string, member: string): Promise<void> {
    const set = this.sets.get(key) || new Set<string>();
    set.add(member);
    this.sets.set(key, set);
  }
  async srem(key: string, member: string): Promise<void> {
    this.sets.get(key)?.delete(member);
  }
  async smembers(key: string): Promise<string[]> {
    return [...(this.sets.get(key) || new Set<string>())];
  }
  snapshot(): { strings: Record<string, string>; sets: Record<string, string[]> } {
    return {
      strings: Object.fromEntries(this.strings.entries()),
      sets: Object.fromEntries([...this.sets.entries()].map(([k, v]) => [k, [...v]])),
    };
  }
}

interface FileState {
  strings: Record<string, string>;
  sets: Record<string, string[]>;
}

/** Local development store. Data lives in .data/kv.json (gitignored). */
export class FileKvDriver implements KvDriver {
  readonly kind = 'file' as const;
  private filePath: string;
  private state: FileState | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath = filePath || path.join(process.cwd(), '.data', 'kv.json');
  }

  private async load(): Promise<FileState> {
    if (this.state) return this.state;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<FileState>;
      this.state = { strings: parsed.strings || {}, sets: parsed.sets || {} };
    } catch {
      this.state = { strings: {}, sets: {} };
    }
    return this.state;
  }

  private flush(): Promise<void> {
    const snapshot = JSON.stringify(this.state);
    this.writeQueue = this.writeQueue
      .catch(() => undefined)
      .then(async () => {
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        const tmp = `${this.filePath}.${process.pid}.tmp`;
        await fs.writeFile(tmp, snapshot, 'utf8');
        await fs.rename(tmp, this.filePath).catch(async () => {
          await fs.writeFile(this.filePath, snapshot, 'utf8');
        });
      });
    return this.writeQueue;
  }

  async get(key: string): Promise<string | null> {
    const state = await this.load();
    return state.strings[key] ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    const state = await this.load();
    state.strings[key] = value;
    await this.flush();
  }
  async del(key: string): Promise<void> {
    const state = await this.load();
    delete state.strings[key];
    delete state.sets[key];
    await this.flush();
  }
  async sadd(key: string, member: string): Promise<void> {
    const state = await this.load();
    const arr = state.sets[key] || [];
    if (!arr.includes(member)) arr.push(member);
    state.sets[key] = arr;
    await this.flush();
  }
  async srem(key: string, member: string): Promise<void> {
    const state = await this.load();
    state.sets[key] = (state.sets[key] || []).filter((m) => m !== member);
    await this.flush();
  }
  async smembers(key: string): Promise<string[]> {
    const state = await this.load();
    return [...(state.sets[key] || [])];
  }
}

interface UpstashResponse {
  result?: unknown;
  error?: string;
}

/**
 * Upstash Redis REST driver (works with Vercel Marketplace Upstash / Vercel KV).
 * Uses POST bodies so large conversation JSON is never put in a URL.
 */
export class UpstashKvDriver implements KvDriver {
  readonly kind = 'upstash' as const;
  private url: string;
  private token: string;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/+$/, '');
    this.token = token;
  }

  private async command(args: Array<string | number>): Promise<unknown> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args.map((a) => (typeof a === 'number' ? a : String(a)))),
      cache: 'no-store',
    });
    const text = await res.text();
    let json: UpstashResponse | null = null;
    try {
      json = text ? (JSON.parse(text) as UpstashResponse) : null;
    } catch {
      json = null;
    }
    if (!res.ok || !json || json.error) {
      throw new Error(`Upstash command ${String(args[0])} failed (HTTP ${res.status}): ${json?.error || 'unknown error'}`);
    }
    return json.result;
  }

  async get(key: string): Promise<string | null> {
    const result = await this.command(['GET', key]);
    return typeof result === 'string' ? result : null;
  }
  async set(key: string, value: string): Promise<void> {
    await this.command(['SET', key, value]);
  }
  async del(key: string): Promise<void> {
    await this.command(['DEL', key]);
  }
  async sadd(key: string, member: string): Promise<void> {
    await this.command(['SADD', key, member]);
  }
  async srem(key: string, member: string): Promise<void> {
    await this.command(['SREM', key, member]);
  }
  async smembers(key: string): Promise<string[]> {
    const result = await this.command(['SMEMBERS', key]);
    return Array.isArray(result) ? result.map(String) : [];
  }
}

/**
 * Postgres driver on Neon's HTTP serverless driver (`@neondatabase/serverless`).
 * Two small tables model the KV contract: `ndr_kv` (string values) and
 * `ndr_kv_set` (set members). Chosen automatically when DATABASE_URL / POSTGRES_URL
 * is present (the Vercel Neon integration sets both). Each query is a stateless
 * HTTPS round trip, so it works from any lambda without connection pooling.
 */
export class PostgresKvDriver implements KvDriver {
  readonly kind = 'postgres' as const;
  private readonly sql: ReturnType<typeof neon>;
  private schemaReady: Promise<void> | null = null;

  constructor(connectionString: string) {
    this.sql = neon(connectionString);
  }

  private ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = (async () => {
        await this.sql`CREATE TABLE IF NOT EXISTS ndr_kv (key text PRIMARY KEY, value text NOT NULL)`;
        await this.sql`CREATE TABLE IF NOT EXISTS ndr_kv_set (key text NOT NULL, member text NOT NULL, PRIMARY KEY (key, member))`;
      })().catch((err) => {
        this.schemaReady = null;
        throw err;
      });
    }
    return this.schemaReady;
  }

  async get(key: string): Promise<string | null> {
    await this.ensureSchema();
    const rows = (await this.sql`SELECT value FROM ndr_kv WHERE key = ${key}`) as Array<{ value: string }>;
    return rows[0]?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`INSERT INTO ndr_kv (key, value) VALUES (${key}, ${value})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  }

  async del(key: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`WITH d1 AS (DELETE FROM ndr_kv WHERE key = ${key}),
      d2 AS (DELETE FROM ndr_kv_set WHERE key = ${key}) SELECT 1`;
  }

  async sadd(key: string, member: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`INSERT INTO ndr_kv_set (key, member) VALUES (${key}, ${member})
      ON CONFLICT (key, member) DO NOTHING`;
  }

  async srem(key: string, member: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`DELETE FROM ndr_kv_set WHERE key = ${key} AND member = ${member}`;
  }

  async smembers(key: string): Promise<string[]> {
    await this.ensureSchema();
    const rows = (await this.sql`SELECT member FROM ndr_kv_set WHERE key = ${key} ORDER BY member`) as Array<{ member: string }>;
    return rows.map((row) => row.member);
  }
}

const BLOB_STATE_PATH = 'ndr/rescue-kv-state.json';

/**
 * Vercel Blob driver (first-party, private store). The whole KV namespace lives in one private
 * JSON blob so every serverless function reads the same current state. Optional fallback:
 * selected when BLOB_READ_WRITE_TOKEN is present and no higher-priority store is configured.
 */
export class BlobKvDriver implements KvDriver {
  readonly kind = 'blob' as const;

  private async read(): Promise<{ state: FileState }> {
    try {
      const res = await blobGet(BLOB_STATE_PATH, { access: 'private', useCache: false });
      if (!res || res.statusCode !== 200) return { state: { strings: {}, sets: {} } };
      const text = await new Response(res.stream).text();
      const parsed = JSON.parse(text) as Partial<FileState>;
      return { state: { strings: parsed.strings || {}, sets: parsed.sets || {} } };
    } catch {
      // A fresh store has no state blob yet.
      return { state: { strings: {}, sets: {} } };
    }
  }

  private async mutate(apply: (state: FileState) => void): Promise<void> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { state } = await this.read();
      apply(state);
      try {
        await blobPut(BLOB_STATE_PATH, JSON.stringify(state), {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
          cacheControlMaxAge: 60,
        });
        return;
      } catch (err) {
        lastError = err;
        await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)));
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Blob store write failed');
  }

  async get(key: string): Promise<string | null> {
    const { state } = await this.read();
    return state.strings[key] ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    await this.mutate((state) => {
      state.strings[key] = value;
    });
  }
  async del(key: string): Promise<void> {
    await this.mutate((state) => {
      delete state.strings[key];
      delete state.sets[key];
    });
  }
  async sadd(key: string, member: string): Promise<void> {
    await this.mutate((state) => {
      const arr = state.sets[key] || [];
      if (!arr.includes(member)) arr.push(member);
      state.sets[key] = arr;
    });
  }
  async srem(key: string, member: string): Promise<void> {
    await this.mutate((state) => {
      state.sets[key] = (state.sets[key] || []).filter((m) => m !== member);
    });
  }
  async smembers(key: string): Promise<string[]> {
    const { state } = await this.read();
    return [...(state.sets[key] || [])];
  }
}

const g = globalThis as unknown as { __ndrKvDriver?: KvDriver };

/**
 * Driver selection:
 *   1. STORE_DRIVER=memory  → in-memory (unit tests, harness)
 *   2. STORE_DRIVER=file    → local JSON file in .data/ (explicit local dev)
 *   3. Upstash REST env     → optional Redis-compatible driver
 *   4. Postgres/Neon env    → production durable store (DATABASE_URL / POSTGRES_URL)
 *   5. Vercel Blob token    → optional blob-backed store
 *   6. otherwise on Vercel  → warm-lambda memory fallback
 *   7. otherwise            → JSON file in .data/ (local development)
 */
export function getKvDriver(): KvDriver {
  if (g.__ndrKvDriver) return g.__ndrKvDriver;
  const explicit = (process.env.STORE_DRIVER || '').toLowerCase();
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  const postgresUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN || '';

  if (explicit === 'memory') {
    g.__ndrKvDriver = new MemoryKvDriver();
  } else if (explicit === 'file') {
    g.__ndrKvDriver = new FileKvDriver();
  } else if (redisUrl && redisToken) {
    g.__ndrKvDriver = new UpstashKvDriver(redisUrl, redisToken);
  } else if (postgresUrl) {
    g.__ndrKvDriver = new PostgresKvDriver(postgresUrl);
  } else if (blobToken) {
    g.__ndrKvDriver = new BlobKvDriver();
  } else if (process.env.VERCEL) {
    // Serverless filesystems are ephemeral. Memory keeps a preview functional only
    // within one warm lambda; attach Postgres/Neon, Upstash or Blob for durable shared state.
    console.warn('[store] No Postgres, Upstash or Blob env found on Vercel — falling back to warm-lambda memory.');
    g.__ndrKvDriver = new MemoryKvDriver();
  } else {
    g.__ndrKvDriver = new FileKvDriver();
  }
  return g.__ndrKvDriver;
}

/** Test helper: force a fresh in-memory driver. */
export function setKvDriver(driver: KvDriver | undefined): void {
  g.__ndrKvDriver = driver;
}
