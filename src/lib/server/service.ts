import { ConversationEngine, buildConversationFromNdr, type NdrLike } from '../agent/engine';
import { copyFor } from '../agent/copy';
import { config } from '../config';
import { decryptSecret, encryptSecret, keyHint } from '../crypto';
import { logger } from '../logger';
import { computeMetrics, summarizeConversation, toClientConversation, type ConversationSummary } from '../metrics';
import { guardReply } from '../safety/guard';
import { getConversationStore, type ConversationStore } from '../store/conversation-store';
import { TmsClient, type TmsNdrRecord } from '../tms/client';
import { isTmsError } from '../tms/errors';
import { idempotencyKeys } from '../tms/idempotency';
import {
  ensureVoiceCallback,
  isCallbackStatus,
  listVoiceCallbacks,
  queueVoiceCallbackManually,
  updateVoiceCallback,
  type VoiceCallbackTask,
} from './voice-queue';
import type {
  ChatMessage,
  Conversation,
  Language,
  OpsMetrics,
  Outcome,
  ReasonCode,
} from '../types';
import { formatDateLong, istDateString, newId } from '../utils';

export class ServiceError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message || code);
    this.name = 'ServiceError';
    this.status = status;
    this.code = code;
  }
}

const REASON_CODES: ReasonCode[] = [
  'CUSTOMER_NOT_REACHABLE',
  'COD_NOT_READY',
  'CUSTOMER_REFUSED',
  'FUTURE_DELIVERY_REQUESTED',
  'ADDRESS_ISSUE',
];

function store(): ConversationStore {
  return getConversationStore();
}

function requireKey(key: string | undefined | null): string {
  const k = (key || '').trim();
  if (!k) throw new ServiceError(400, 'TMS_KEY_REQUIRED', 'A TMS API key is required.');
  return k;
}

function makeTmsClient(apiKey: string, baseUrl?: string): TmsClient {
  return new TmsClient({ apiKey, baseUrl: baseUrl || config.tmsBaseUrl });
}

export interface CreateConversationOptions {
  awb: string;
  tmsApiKey: string;
  tmsBaseUrl?: string;
  origin: Conversation['origin'];
  evalMode: boolean;
  languageOverride?: Language;
  now?: Date;
}

function wrapTmsError(err: unknown, context: string): never {
  if (isTmsError(err)) {
    if (err.status === 404) throw new ServiceError(404, 'AWB_NOT_FOUND', `No NDR found for AWB ${context}.`);
    logger.warn('service.tms_error', { context, status: err.status ?? null, code: err.code });
    throw new ServiceError(err.status === 422 ? 422 : 502, err.code || 'TMS_UNAVAILABLE', `TMS request failed: ${err.message}`);
  }
  if (err instanceof ServiceError) throw err;
  throw new ServiceError(500, 'INTERNAL_ERROR', err instanceof Error ? err.message : 'Unexpected error');
}

export async function createConversationFromAwb(opts: CreateConversationOptions): Promise<Conversation> {
  const apiKey = requireKey(opts.tmsApiKey);
  const awb = (opts.awb || '').trim();
  if (!awb) throw new ServiceError(400, 'AWB_REQUIRED', 'awb is required.');
  const baseUrl = opts.tmsBaseUrl || config.tmsBaseUrl;
  const client = makeTmsClient(apiKey, baseUrl);
  let ndr: TmsNdrRecord | null;
  try {
    const res = await client.getNdrByAwb(awb);
    ndr = res.data;
  } catch (err) {
    wrapTmsError(err, awb);
  }
  if (!ndr) {
    throw new ServiceError(404, 'AWB_NOT_FOUND', `No NDR found for AWB ${awb}.`);
  }
  const now = opts.now || new Date();
  const conv = buildConversationFromNdr({
    ndr: ndr as NdrLike,
    tmsKeyEnc: encryptSecret(apiKey),
    tmsKeyHint: keyHint(apiKey),
    tmsBaseUrl: baseUrl,
    origin: opts.origin,
    evalMode: opts.evalMode,
    languageOverride: opts.languageOverride,
    now,
  });
  await store().save(conv);
  logger.info('conversation.created', {
    conversationId: conv.id,
    awb: conv.awb,
    brand: conv.brand,
    reasonCode: conv.reasonCode,
    language: conv.language,
    origin: conv.origin,
  });
  return conv;
}

export function engineForConversation(conv: Conversation): ConversationEngine {
  const apiKey = decryptConversationKey(conv);
  const tms = makeTmsClient(apiKey, conv.tmsBaseUrl || config.tmsBaseUrl);
  return new ConversationEngine({
    tms,
    persist: (c) => store().save(c),
    llm: { enabled: Boolean(config.groqApiKey), apiKey: config.groqApiKey, model: config.groqModel },
  });
}

/**
 * Bonus (voice-call extension): whenever a conversation lands in the ops handoff
 * stage, queue a PII-minimised callback task. Evaluation traffic is skipped
 * inside the queue, and a failed queue write must never break the handoff itself.
 */
async function queueCallbackOnHandoff(conv: Conversation): Promise<void> {
  if (conv.stage !== 'handoff') return;
  try {
    await ensureVoiceCallback(conv, 'auto_handoff');
  } catch (err) {
    logger.warn('service.voice_queue_failed', {
      conversationId: conv.id,
      error: err instanceof Error ? err.message : 'unknown',
    });
  }
}

export function decryptConversationKey(conv: Conversation): string {
  return decryptSecret(conv.tmsKeyEnc);
}

export async function getConversationOrThrow(id: string): Promise<Conversation> {
  const conv = await store().get(id);
  if (!conv) throw new ServiceError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
  return conv;
}

export interface SendMessageResult {
  conversation: Conversation;
  replies: ChatMessage[];
}

export async function handleCustomerMessage(id: string, text: string): Promise<SendMessageResult> {
  const clean = (text || '').trim();
  if (!clean) throw new ServiceError(400, 'EMPTY_MESSAGE', 'Message text is required.');
  if (clean.length > 2000) throw new ServiceError(400, 'MESSAGE_TOO_LONG', 'Message is too long.');
  const conv = await getConversationOrThrow(id);
  const engine = engineForConversation(conv);
  const res = await engine.handleCustomerMessage(conv, clean);
  await queueCallbackOnHandoff(res.conversation);
  return { conversation: res.conversation, replies: res.replies };
}

/**
 * Advance the reminder clock for a conversation (eval + cron).
 * With no explicit `now`/`advanceSeconds`, the virtual clock jumps to the next
 * armed reminder/handoff deadline (or stays at "now" when nothing is armed), so
 * repeated default eval calls reliably produce reminder → handoff.
 */
export async function tickConversation(
  id: string,
  opts: { advanceSeconds?: number; now?: Date } = {},
): Promise<{ conversation: Conversation; reminderSent: boolean; handoff: boolean; messages: ChatMessage[] }> {
  const conv = await getConversationOrThrow(id);
  const engine = engineForConversation(conv);
  const realNowMs = Date.now();
  let targetMs = realNowMs;
  if (opts.now) {
    targetMs = opts.now.getTime();
  } else if (opts.advanceSeconds !== undefined) {
    targetMs = realNowMs + Math.max(0, opts.advanceSeconds) * 1000;
  } else {
    const armed: number[] = [];
    if (conv.reminderCount === 0 && conv.reminderDueAt) armed.push(new Date(conv.reminderDueAt).getTime());
    if (conv.reminderCount >= 1 && conv.handoffDueAt) armed.push(new Date(conv.handoffDueAt).getTime());
    const next = armed.filter((t) => Number.isFinite(t)).sort((a, b) => a - b)[0];
    if (next !== undefined) targetMs = Math.max(realNowMs, next);
  }
  const res = await engine.tick(conv, new Date(targetMs));
  if (res.handoff) await queueCallbackOnHandoff(res.conversation);
  return { conversation: res.conversation, reminderSent: res.reminderSent, handoff: res.handoff, messages: res.messages };
}

/**
 * Eval-only virtual clock across every open evaluation conversation.
 * Default: jump each conversation to its next armed deadline (call 1 → one
 * reminder each, call 2 → ops handoff each). Explicit advance_seconds moves the
 * clock forward from real "now" for every conversation.
 */
export async function tickEvalConversations(opts: { advanceSeconds?: number } = {}): Promise<{
  scanned: number;
  remindersSent: number;
  handoffs: number;
  conversations: Array<{
    conversationId: string;
    reminderSent: boolean;
    handoff: boolean;
    stage: Conversation['stage'];
    outcome: Outcome | null;
  }>;
}> {
  const convs = await store().list();
  const realNowMs = Date.now();
  let scanned = 0;
  let remindersSent = 0;
  let handoffs = 0;
  const conversations: Array<{
    conversationId: string;
    reminderSent: boolean;
    handoff: boolean;
    stage: Conversation['stage'];
    outcome: Outcome | null;
  }> = [];
  for (const conv of convs) {
    if (conv.origin !== 'eval' || conv.closed || conv.optedOut || conv.humanTakeover || conv.outcome) continue;
    scanned += 1;
    let targetMs = realNowMs;
    if (opts.advanceSeconds !== undefined) {
      targetMs = realNowMs + Math.max(0, opts.advanceSeconds) * 1000;
    } else {
      const armed: number[] = [];
      if (conv.reminderCount === 0 && conv.reminderDueAt) armed.push(new Date(conv.reminderDueAt).getTime());
      if (conv.reminderCount >= 1 && conv.handoffDueAt) armed.push(new Date(conv.handoffDueAt).getTime());
      const next = armed.filter((t) => Number.isFinite(t)).sort((a, b) => a - b)[0];
      if (next !== undefined) targetMs = Math.max(realNowMs, next);
    }
    try {
      const engine = engineForConversation(conv);
      const res = await engine.tick(conv, new Date(targetMs));
      if (res.reminderSent) remindersSent += 1;
      if (res.handoff) handoffs += 1;
      if (res.reminderSent || res.handoff) {
        conversations.push({
          conversationId: conv.id,
          reminderSent: res.reminderSent,
          handoff: res.handoff,
          stage: res.conversation.stage,
          outcome: res.conversation.outcome,
        });
      }
    } catch (err) {
      logger.warn('service.eval_tick_failed', { conversationId: conv.id, error: err instanceof Error ? err.message : 'unknown' });
    }
  }
  return { scanned, remindersSent, handoffs, conversations };
}

/** Cron: process every conversation whose reminder or handoff is due. */
export async function tickDueConversations(now = new Date()): Promise<{
  scanned: number;
  remindersSent: number;
  handoffs: number;
  conversationIds: string[];
}> {
  const convs = await store().list();
  let scanned = 0;
  let remindersSent = 0;
  let handoffs = 0;
  const conversationIds: string[] = [];
  const nowMs = now.getTime();
  for (const conv of convs) {
    if (conv.closed || conv.optedOut || conv.humanTakeover || conv.outcome) continue;
    const reminderDue = conv.reminderCount === 0 && conv.reminderDueAt && new Date(conv.reminderDueAt).getTime() <= nowMs;
    const handoffDue = conv.reminderCount >= 1 && conv.handoffDueAt && new Date(conv.handoffDueAt).getTime() <= nowMs;
    if (!reminderDue && !handoffDue) continue;
    scanned += 1;
    try {
      const engine = engineForConversation(conv);
      const res = await engine.tick(conv, now);
      if (res.reminderSent) remindersSent += 1;
      if (res.handoff) {
        handoffs += 1;
        await queueCallbackOnHandoff(res.conversation);
      }
      if (res.reminderSent || res.handoff) conversationIds.push(conv.id);
    } catch (err) {
      logger.warn('service.tick_failed', { conversationId: conv.id, error: err instanceof Error ? err.message : 'unknown' });
    }
  }
  return { scanned, remindersSent, handoffs, conversationIds };
}

export async function setHumanTakeover(id: string, enabled: boolean): Promise<Conversation> {
  const conv = await getConversationOrThrow(id);
  const at = new Date().toISOString();
  const was = conv.humanTakeover;
  conv.humanTakeover = Boolean(enabled);
  if (conv.humanTakeover && !was) {
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'human_takeover',
      title: 'Human agent took over',
      detail: 'Autopilot paused. Reminders and handoff cancelled.',
      tone: 'warning',
    });
    conv.messages.push({
      id: newId('msg'),
      role: 'system',
      text: 'A Dellivery ops specialist joined the chat.',
      at,
      kind: 'note',
    });
    conv.reminderDueAt = null;
    conv.handoffDueAt = null;
  } else if (!conv.humanTakeover && was) {
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'human_released',
      title: 'Conversation released to autopilot',
      detail: conv.outcome ? 'Conversation already has an outcome.' : 'Agent can reply to new messages again.',
      tone: 'neutral',
    });
  }
  conv.updatedAt = at;
  await store().save(conv);
  return conv;
}

export async function sendHumanMessage(id: string, text: string): Promise<Conversation> {
  const clean = (text || '').trim();
  if (!clean) throw new ServiceError(400, 'EMPTY_MESSAGE', 'Message text is required.');
  if (clean.length > 2000) throw new ServiceError(400, 'MESSAGE_TOO_LONG', 'Message is too long.');
  const conv = await getConversationOrThrow(id);
  if (conv.optedOut) {
    throw new ServiceError(
      409,
      'CUSTOMER_OPTED_OUT',
      'Customer sent STOP. All automated and manual messaging is disabled for this shipment.',
    );
  }
  const at = new Date().toISOString();
  if (!conv.humanTakeover) {
    conv.humanTakeover = true;
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'human_takeover',
      title: 'Human agent took over',
      detail: 'Autopilot paused for a manual reply.',
      tone: 'warning',
    });
  }
  const guarded = guardReply(clean, conv.language);
  if (guarded.flagged) {
    if (!conv.safetyFlags.includes('unsafe_promise_blocked_manual')) conv.safetyFlags.push('unsafe_promise_blocked_manual');
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'safety_guard',
      title: 'Reply guard blocked an unsafe promise in a manual reply',
      tone: 'warning',
    });
  }
  conv.messages.push({
    id: newId('msg'),
    role: 'human',
    text: guarded.text,
    at,
    kind: 'human',
    meta: { agent: 'Ops specialist' },
  });
  conv.events.push({
    id: newId('evt'),
    at,
    type: 'human_reply',
    title: 'Ops specialist replied',
    detail: `${clean.split(/\s+/).length} words`,
    tone: 'info',
  });
  conv.reminderDueAt = null;
  conv.handoffDueAt = null;
  conv.updatedAt = at;
  await store().save(conv);
  return conv;
}

/** Ops action: safely retry a failed or ambiguous write-back with the SAME idempotency key. */
export async function retryWriteback(id: string): Promise<{ ok: boolean; conversation: Conversation; replies: ChatMessage[] }> {
  const conv = await getConversationOrThrow(id);
  if (conv.pending) {
    const engine = engineForConversation(conv);
    const res = await engine.retryPending(conv);
    return { ok: res.ok, conversation: conv, replies: res.replies };
  }
  // Opt-out has no customer-confirmation pending action; retry its failed record directly.
  const failed = [...conv.writebacks].reverse().find((w) => w.status === 'failed');
  if (!failed) throw new ServiceError(409, 'NOTHING_TO_RETRY', 'No failed or pending write-back to retry.');
  const apiKey = decryptConversationKey(conv);
  const tms = makeTmsClient(apiKey, conv.tmsBaseUrl || config.tmsBaseUrl);
  const at = new Date().toISOString();
  try {
    if (failed.action !== 'opt_out') throw new ServiceError(409, 'NOTHING_TO_RETRY', 'No pending action available to retry.');
    const res = await tms.optOut(conv.awb, failed.idempotencyKey);
    failed.status = 'succeeded';
    failed.attempts += res.attempts || 1;
    failed.response = res.data as unknown as Record<string, unknown>;
    failed.error = undefined;
    failed.updatedAt = at;
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'ops_retry_succeeded',
      title: 'Ops retry succeeded',
      detail: `Opt-out written to TMS with key ${failed.idempotencyKey}`,
      tone: 'success',
    });
    await store().save(conv);
    return { ok: true, conversation: conv, replies: [] };
  } catch (err) {
    if (err instanceof ServiceError) throw err;
    failed.attempts += isTmsError(err) ? err.attempts || 1 : 1;
    failed.error = err instanceof Error ? err.message : 'TMS retry failed';
    failed.updatedAt = at;
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'ops_retry_failed',
      title: 'Ops retry failed',
      detail: failed.error,
      tone: 'danger',
    });
    await store().save(conv);
    return { ok: false, conversation: conv, replies: [] };
  }
}

export type OpsFilter = 'all' | 'active' | 'rescued' | 'handoff' | 'resolved' | 'human' | 'opt_out';

export function filterConversations(
  convs: Conversation[],
  opts: { filter?: string; reason?: string; language?: string; q?: string } = {},
): Conversation[] {
  const filter = (opts.filter || 'all').toLowerCase();
  const q = (opts.q || '').trim().toLowerCase();
  return convs.filter((c) => {
    switch (filter) {
      case 'active':
        if (c.outcome || c.closed) return false;
        break;
      case 'rescued':
        if (!c.outcome || !['reattempt_scheduled', 'address_updated', 'prepaid_switched'].includes(c.outcome)) return false;
        break;
      case 'handoff':
        if (!(c.stage === 'handoff' || c.outcome === 'handed_to_ops' || c.outcome === 'no_reply')) return false;
        break;
      case 'resolved':
        if (!c.outcome || !['reattempt_scheduled', 'address_updated', 'prepaid_switched', 'rto_confirmed', 'opted_out', 'closed_polite'].includes(c.outcome)) return false;
        break;
      case 'human':
        if (!c.humanTakeover) return false;
        break;
      case 'opt_out':
        if (!c.optedOut) return false;
        break;
      default:
        break;
    }
    if (opts.reason && opts.reason !== 'all' && c.reasonCode !== opts.reason) return false;
    if (opts.language && opts.language !== 'all' && c.language !== opts.language) return false;
    if (q) {
      const hay = `${c.id} ${c.awb} ${c.brand} ${c.customerName} ${c.city} ${c.reasonCode} ${c.language} ${c.pincode}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface OpsListResponse {
  conversations: ConversationSummary[];
  metrics: OpsMetrics;
  total: number;
  generatedAt: string;
}

export async function getOpsList(opts: { filter?: string; reason?: string; language?: string; q?: string } = {}): Promise<OpsListResponse> {
  const all = await store().list();
  const filtered = filterConversations(all, opts).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return {
    conversations: filtered.map(summarizeConversation),
    metrics: computeMetrics(all),
    total: all.length,
    generatedAt: new Date().toISOString(),
  };
}

export async function getOpsConversation(id: string): Promise<ReturnType<typeof toClientConversation>> {
  const conv = await getConversationOrThrow(id);
  return toClientConversation(conv);
}

/** Bonus: ops action — queue (or re-queue) a callback task for this conversation. */
export async function queueCallbackForConversation(id: string): Promise<VoiceCallbackTask> {
  const conv = await getConversationOrThrow(id);
  if (conv.optedOut) {
    throw new ServiceError(409, 'CUSTOMER_OPTED_OUT', 'Customer sent STOP. No callback can be queued.');
  }
  return queueVoiceCallbackManually(conv);
}

/** Bonus: list callback tasks, optionally for one conversation. */
export async function getVoiceCallbacks(conversationId?: string): Promise<{
  tasks: VoiceCallbackTask[];
  counts: Record<'queued' | 'called' | 'skipped' | 'total', number>;
}> {
  const data = await listVoiceCallbacks();
  if (conversationId) {
    const tasks = data.tasks.filter((t) => t.conversationId === conversationId);
    return { tasks, counts: { queued: tasks.filter((t) => t.status === 'queued').length, called: tasks.filter((t) => t.status === 'called').length, skipped: tasks.filter((t) => t.status === 'skipped').length, total: tasks.length } };
  }
  return data;
}

/** Bonus: ops action — mark a callback task called / skipped / re-queued. */
export async function setVoiceCallbackStatus(
  taskId: string,
  status: unknown,
  note?: unknown,
): Promise<VoiceCallbackTask> {
  if (!isCallbackStatus(status)) {
    throw new ServiceError(400, 'INVALID_STATUS', 'status must be one of queued, called, skipped.');
  }
  const task = await updateVoiceCallback(taskId, status, typeof note === 'string' ? note : undefined);
  if (!task) throw new ServiceError(404, 'CALLBACK_NOT_FOUND', 'Callback task not found.');
  return task;
}

export async function clearAllConversations(): Promise<void> {
  await store().clear();
}

/** Import new open NDRs from the server's TMS key into the ops desk (pilot demo helper). */
export async function importOpenNdrConversations(limit = 12): Promise<{ created: number; conversationIds: string[]; awbs: string[] }> {
  const apiKey = config.tmsApiKey;
  if (!apiKey) throw new ServiceError(503, 'TMS_API_KEY_MISSING', 'TMS_API_KEY is not configured on the server.');
  const max = Math.max(1, Math.min(25, Math.floor(limit) || 12));
  const client = makeTmsClient(apiKey);
  let page: Awaited<ReturnType<TmsClient['listNdrPage']>>;
  try {
    page = await client.listNdrPage({ status: 'open', page: 1, perPage: 50 });
  } catch (err) {
    wrapTmsError(err, 'open-ndr-feed');
  }
  const existing = await store().list();
  const existingAwbs = new Set(existing.map((c) => c.awb));
  const created: Conversation[] = [];
  const enc = encryptSecret(apiKey);
  const hint = keyHint(apiKey);
  for (const ndr of page.data.data || []) {
    if (created.length >= max) break;
    if (existingAwbs.has(ndr.awb)) continue;
    if (!REASON_CODES.includes(ndr.reason_code as ReasonCode)) continue;
    const conv = buildConversationFromNdr({
      ndr: ndr as unknown as NdrLike,
      tmsKeyEnc: enc,
      tmsKeyHint: hint,
      tmsBaseUrl: config.tmsBaseUrl,
      origin: 'seed',
      evalMode: false,
    });
    await store().save(conv);
    created.push(conv);
    existingAwbs.add(ndr.awb);
  }
  return { created: created.length, conversationIds: created.map((c) => c.id), awbs: created.map((c) => c.awb) };
}

const DEMO_NAMES: Record<Language, string> = {
  en: 'Aarav Sharma',
  hi: 'अंकित वर्मा',
  hinglish: 'Rohan Gupta',
  ta: 'கார்த்திக்',
};

const DEMO_NDR_LANGUAGE: Record<Language, string> = {
  en: 'en',
  hi: 'hi',
  hinglish: 'en',
  ta: 'ta',
};

const REASON_REMARKS: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Phone switched off, no answer at door',
  COD_NOT_READY: 'Customer did not have cash',
  CUSTOMER_REFUSED: 'Refused at door',
  FUTURE_DELIVERY_REQUESTED: 'Customer asked to come later',
  ADDRESS_ISSUE: 'Address incomplete, house number missing',
};

/** Customer demo: mint (or pick) a fresh NDR and open a conversation with the server TMS key. */
export async function startDemoConversation(input: {
  reason_code?: string;
  language?: string;
}): Promise<{ conversation: Conversation; demo: boolean }> {
  const apiKey = config.tmsApiKey;
  if (!apiKey) throw new ServiceError(503, 'TMS_API_KEY_MISSING', 'TMS_API_KEY is not configured on the server.');
  const reason = (REASON_CODES.includes(input.reason_code as ReasonCode) ? input.reason_code : 'CUSTOMER_NOT_REACHABLE') as ReasonCode;
  const language = (['en', 'hi', 'hinglish', 'ta'].includes(input.language || '') ? input.language : 'en') as Language;
  const client = makeTmsClient(apiKey);
  let ndr: NdrLike | null = null;
  try {
    // Minting is a convenience: cap retries so the demo falls back to the open NDR feed quickly.
    const res = await client.createSandboxNdr(
      {
        reason_code: reason,
        language: DEMO_NDR_LANGUAGE[language],
        customer_name: DEMO_NAMES[language],
      },
      { maxAttempts: 3 },
    );
    if (res.data && res.data.awb && res.data.customer) ndr = res.data as unknown as NdrLike;
  } catch (err) {
    logger.warn('demo.sandbox_ndr_failed', { error: err instanceof Error ? err.message : 'unknown' });
  }
  if (!ndr) {
    // Fallback: pick an open NDR with the same reason from the feed.
    try {
      const page = await client.listNdrPage({ status: 'open', page: 1, perPage: 50 });
      ndr = ((page.data.data || []).find((n) => n.reason_code === reason) as unknown as NdrLike) || null;
    } catch (err) {
      wrapTmsError(err, 'demo-feed');
    }
  }
  if (!ndr) throw new ServiceError(502, 'DEMO_UNAVAILABLE', 'Could not create a sandbox NDR for the demo.');
  const normalized: NdrLike = {
    ...ndr,
    reason_code: reason,
    courier_remark: ndr.courier_remark || REASON_REMARKS[reason],
    customer: {
      name: DEMO_NAMES[language],
      phone: ndr.customer?.phone || '9000000000',
      preferred_language: DEMO_NDR_LANGUAGE[language],
    },
    items: ndr.items?.length ? ndr.items : [{ sku: 'DEMO-SKU', name: 'Kurta', qty: 1 }],
  };
  const conv = buildConversationFromNdr({
    ndr: normalized,
    tmsKeyEnc: encryptSecret(apiKey),
    tmsKeyHint: keyHint(apiKey),
    tmsBaseUrl: config.tmsBaseUrl,
    origin: 'demo',
    evalMode: false,
    languageOverride: language,
  });
  await store().save(conv);
  logger.info('demo.conversation_started', { conversationId: conv.id, reasonCode: reason, language });
  return { conversation: conv, demo: true };
}

/** Debug/inspection helper used by the customer demo page. */
export function demoSuggestedReplies(language: Language, stage: string, reasonCode: string, pendingType?: string): string[] {
  void copyFor(language);
  const today = istDateString();
  const tomorrow = formatDateLong(addOneDay(today));
  void stage;
  void pendingType;
  const map: Record<Language, string[]> = {
    en: ['Tomorrow morning works', 'Day after tomorrow evening works', 'Can I pay online?', 'I want to return it'],
    hi: ['कल सुबह ठीक है', 'परसों शाम को भेज दीजिए', 'क्या मैं ऑनलाइन भुगतान कर सकता हूँ?', 'मुझे यह नहीं चाहिए, वापस ले जाइए'],
    hinglish: ['Kal subah theek hai', 'Parso shaam ko bhej do', 'Online pay kar sakta hoon kya?', 'Nahi chahiye, wapas le jao'],
    ta: ['நாளை காலை வாருங்கள்', 'நாளை மறுநாள் மாலை அனுப்புங்கள்', 'ஆன்லைனில் செலுத்தலாமா?', 'இனி வேண்டாம், திருப்பி அனுப்புங்கள்'],
  };
  void tomorrow;
  void reasonCode;
  return map[language] || map.en;
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

/** Small helper for tests/seed: mark a conversation outcome explicitly. */
export function describeOutcome(outcome: Outcome | null): string {
  if (!outcome) return 'In progress';
  return outcome.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export { idempotencyKeys };
