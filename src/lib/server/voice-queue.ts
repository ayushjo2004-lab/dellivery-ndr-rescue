import { config } from '../config';
import { logger } from '../logger';
import { getKvDriver } from '../store/kv';
import type { Conversation } from '../types';

/**
 * Voice-callback queue (bonus).
 *
 * When a conversation is handed to ops because the customer never replied or a
 * TMS write-back could not be confirmed, the desk may want to ring them once.
 * This queue is provider-agnostic and PII-minimised:
 *   - it stores only the masked phone, first name, language, reason and AWB;
 *   - the default mode is a human callback queue on the Live Desk;
 *   - if VOICE_PROVIDER_URL is configured, a dry-run webhook is fired with the
 *     same PII-minimised task (no raw phone ever leaves the server).
 */

export type CallbackStatus = 'queued' | 'called' | 'skipped';

export interface VoiceCallbackTask {
  id: string;
  conversationId: string;
  awb: string;
  customerFirstName: string;
  phoneMasked: string;
  language: string;
  reasonCode: string;
  city: string;
  status: CallbackStatus;
  source: 'auto_handoff' | 'ops_manual';
  note?: string;
  createdAt: string;
  updatedAt: string;
  dispatched?: boolean;
  dispatchError?: string;
}

const INDEX_KEY = 'ndr:voice:tasks';
const TASK_PREFIX = 'ndr:voice:task:';

function taskIdFor(conversationId: string): string {
  return `vc_${conversationId.replace(/^conv_/, '')}`.slice(0, 80);
}

function keyFor(id: string): string {
  return `${TASK_PREFIX}${id}`;
}

const VALID_STATUS: CallbackStatus[] = ['queued', 'called', 'skipped'];

export function isCallbackStatus(value: unknown): value is CallbackStatus {
  return typeof value === 'string' && (VALID_STATUS as string[]).includes(value);
}

async function readTask(id: string): Promise<VoiceCallbackTask | null> {
  if (!/^vc_[a-zA-Z0-9_-]{4,76}$/.test(id)) return null;
  try {
    const raw = await getKvDriver().get(keyFor(id));
    return raw ? (JSON.parse(raw) as VoiceCallbackTask) : null;
  } catch (err) {
    logger.warn('voice.read_failed', { taskId: id, error: err instanceof Error ? err.message : 'unknown' });
    return null;
  }
}

async function writeTask(task: VoiceCallbackTask): Promise<void> {
  const kv = getKvDriver();
  await kv.set(keyFor(task.id), JSON.stringify(task));
  await kv.sadd(INDEX_KEY, task.id);
}

async function dispatch(task: VoiceCallbackTask): Promise<void> {
  if (!config.voiceProviderUrl) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(config.voiceProviderUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'voice.callback.requested',
        taskId: task.id,
        conversationId: task.conversationId,
        awb: task.awb,
        customerFirstName: task.customerFirstName,
        phoneMasked: task.phoneMasked,
        language: task.language,
        reasonCode: task.reasonCode,
        city: task.city,
        source: task.source,
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`voice provider HTTP ${res.status}`);
    task.dispatched = true;
    task.dispatchError = undefined;
  } catch (err) {
    task.dispatched = false;
    task.dispatchError = err instanceof Error ? err.message : 'voice provider unreachable';
    logger.warn('voice.dispatch_failed', { taskId: task.id, error: task.dispatchError });
  } finally {
    clearTimeout(timer);
  }
}

/** Idempotently queue a callback for a conversation (typically after an ops handoff). */
export async function ensureVoiceCallback(
  conv: Conversation,
  source: VoiceCallbackTask['source'],
): Promise<VoiceCallbackTask | null> {
  // Never contact a customer who said STOP, and never auto-queue synthetic eval traffic.
  if (conv.optedOut) return null;
  if (source === 'auto_handoff' && conv.origin === 'eval') return null;
  const id = taskIdFor(conv.id);
  const existing = await readTask(id);
  if (existing) return existing;
  const at = new Date().toISOString();
  const task: VoiceCallbackTask = {
    id,
    conversationId: conv.id,
    awb: conv.awb,
    customerFirstName: conv.customerName.split(/\s+/)[0] || 'Customer',
    phoneMasked: conv.phoneMasked,
    language: conv.language,
    reasonCode: conv.reasonCode,
    city: conv.city,
    status: 'queued',
    source,
    createdAt: at,
    updatedAt: at,
  };
  await dispatch(task);
  await writeTask(task);
  logger.info('voice.callback_queued', { taskId: task.id, source, dispatched: Boolean(task.dispatched) });
  return task;
}

/** Ops action: explicitly queue (or re-queue) a callback for a conversation. */
export async function queueVoiceCallbackManually(conv: Conversation): Promise<VoiceCallbackTask> {
  const id = taskIdFor(conv.id);
  const existing = await readTask(id);
  if (existing && existing.status === 'queued') return existing;
  if (existing) {
    existing.status = 'queued';
    existing.source = 'ops_manual';
    existing.note = undefined;
    existing.updatedAt = new Date().toISOString();
    await dispatch(existing);
    await writeTask(existing);
    return existing;
  }
  const task = await ensureVoiceCallback(conv, 'ops_manual');
  if (!task) throw new Error('Could not queue callback.');
  return task;
}

export async function listVoiceCallbacks(): Promise<{
  tasks: VoiceCallbackTask[];
  counts: Record<CallbackStatus | 'total', number>;
}> {
  let ids: string[] = [];
  try {
    ids = await getKvDriver().smembers(INDEX_KEY);
  } catch (err) {
    logger.warn('voice.list_failed', { error: err instanceof Error ? err.message : 'unknown' });
  }
  const tasks = (await Promise.all(ids.map((id) => readTask(id)))).filter((t): t is VoiceCallbackTask => Boolean(t));
  const rank: Record<CallbackStatus, number> = { queued: 0, called: 1, skipped: 2 };
  tasks.sort((a, b) => rank[a.status] - rank[b.status] || (a.updatedAt < b.updatedAt ? 1 : -1));
  const counts = {
    queued: tasks.filter((t) => t.status === 'queued').length,
    called: tasks.filter((t) => t.status === 'called').length,
    skipped: tasks.filter((t) => t.status === 'skipped').length,
    total: tasks.length,
  };
  return { tasks, counts };
}

export async function updateVoiceCallback(
  id: string,
  status: CallbackStatus,
  note?: string,
): Promise<VoiceCallbackTask | null> {
  const task = await readTask(id);
  if (!task) return null;
  task.status = status;
  if (typeof note === 'string') task.note = note.trim().slice(0, 200) || undefined;
  task.updatedAt = new Date().toISOString();
  await writeTask(task);
  logger.info('voice.callback_updated', { taskId: task.id, status });
  return task;
}
