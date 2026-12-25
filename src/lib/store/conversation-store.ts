import type { Conversation } from '../types';
import { logger } from '../logger';
import { getKvDriver, MemoryKvDriver, type KvDriver } from './kv';

const CONV_PREFIX = 'ndr:conv:';
const INDEX_KEY = 'ndr:conversations';

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

export class ConversationStore {
  constructor(private readonly kv: KvDriver) {}

  get kind(): KvDriver['kind'] {
    return this.kv.kind;
  }

  async get(id: string): Promise<Conversation | null> {
    if (!id || !/^[a-zA-Z0-9_-]{4,80}$/.test(id)) return null;
    const raw = await this.kv.get(`${CONV_PREFIX}${id}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Conversation;
    } catch {
      logger.warn('store.corrupt_conversation', { conversationId: id });
      return null;
    }
  }

  async save(conv: Conversation): Promise<void> {
    await this.kv.set(`${CONV_PREFIX}${conv.id}`, JSON.stringify(conv));
    await this.kv.sadd(INDEX_KEY, conv.id);
  }

  async delete(id: string): Promise<void> {
    await this.kv.del(`${CONV_PREFIX}${id}`);
    await this.kv.srem(INDEX_KEY, id);
  }

  async listIds(): Promise<string[]> {
    return this.kv.smembers(INDEX_KEY);
  }

  async list(): Promise<Conversation[]> {
    const ids = await this.listIds();
    const rows = await mapLimit(ids, 20, async (id) => {
      try {
        return await this.get(id);
      } catch (err) {
        logger.warn('store.load_failed', { conversationId: id, error: err instanceof Error ? err.message : 'unknown' });
        return null;
      }
    });
    return rows.filter((c): c is Conversation => Boolean(c));
  }

  async clear(): Promise<void> {
    const ids = await this.listIds();
    for (const id of ids) await this.delete(id);
  }
}

const g = globalThis as unknown as { __ndrStore?: ConversationStore };

export function getConversationStore(): ConversationStore {
  if (!g.__ndrStore) g.__ndrStore = new ConversationStore(getKvDriver());
  return g.__ndrStore;
}

export function setConversationStore(store: ConversationStore | undefined): void {
  g.__ndrStore = store;
}

/** Test helper: fresh in-memory store. */
export function createMemoryStore(): ConversationStore {
  return new ConversationStore(new MemoryKvDriver());
}
