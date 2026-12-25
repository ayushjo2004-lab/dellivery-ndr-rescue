import { config } from '../config';
import { logger } from '../logger';
import { guardReply, isAbusive, isIncentiveRequest, isOffTopic, isOptOut } from '../safety/guard';
import { firstName as firstNameOf, maskPhone, maskText } from '../safety/pii';
import type { TmsPort, TmsShipmentRecord } from '../tms/client';
import { isTmsError } from '../tms/errors';
import { idempotencyKeys } from '../tms/idempotency';
import type {
  ActionType,
  AddressDraft,
  ChatMessage,
  Conversation,
  Language,
  Outcome,
  PendingAction,
  ReasonCode,
  ScheduleDraft,
  Slot,
  TimelineEvent,
  WritebackRecord,
} from '../types';
import { RESCUED_OUTCOMES } from '../types';
import {
  addDays,
  daysBetween,
  formatDateLong,
  getBrandConfig,
  istDateString,
  newId,
  nowIso,
  weekdayOf,
} from '../utils';
import {
  extractPincode,
  hasAddressSignals,
  isValidPincodeShape,
  parseAddress,
  parsePincodeCorrection,
} from './address';
import { copyFor, localizedMissing, type CopyPack } from './copy';
import { detectLanguage, normalizeLanguage } from './language';
import { buildLlmPrompt, classifyWithLlm } from './llm';
import {
  asksForHuman,
  isAffirmative,
  isNegative,
  isPrepaidIntent,
  isRtoIntent,
  mentionsAddress,
} from './nlu';
import { parseSchedule, type ParsedSchedule } from './schedule';

const KNOWN_REASONS: ReasonCode[] = [
  'CUSTOMER_NOT_REACHABLE',
  'COD_NOT_READY',
  'CUSTOMER_REFUSED',
  'FUTURE_DELIVERY_REQUESTED',
  'ADDRESS_ISSUE',
];

function normalizeReason(code: string | undefined | null): ReasonCode {
  return KNOWN_REASONS.includes(code as ReasonCode) ? (code as ReasonCode) : 'CUSTOMER_NOT_REACHABLE';
}

function safeRemark(remark: string | undefined | null): string {
  return maskText(remark || '')
    .replace(/\[(?:PHONE|EMAIL|PIN)\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '')
    .slice(0, 110);
}

function toneTail(language: Language, tone: 'warm' | 'concise' | 'playful' | 'premium'): string {
  if (tone === 'concise') return '';
  const lines: Record<Language, Record<string, string>> = {
    en: {
      warm: "We're here to help.",
      playful: "Let's get this sorted!",
      premium: 'Thank you for your patience.',
    },
    hi: {
      warm: 'हम मदद के लिए यहाँ हैं।',
      playful: 'चलिए इसे सुलझाते हैं!',
      premium: 'आपके धैर्य के लिए धन्यवाद।',
    },
    hinglish: {
      warm: 'Hum madad ke liye yahan hain.',
      playful: 'Chalo ise sort karte hain!',
      premium: 'Aapke dhairya ke liye dhanyavaad.',
    },
    ta: {
      warm: 'உதவ நாங்கள் இருக்கிறோம்.',
      playful: 'இதைச் சரிசெய்வோம்!',
      premium: 'உங்கள் பொறுமைக்கு நன்றி.',
    },
  };
  return lines[language]?.[tone] || '';
}

const HANDOFF_REPLY: Record<Language, string> = {
  en: "I've flagged this chat for our Dellivery ops team — a human colleague will follow up here shortly.",
  hi: 'मैंने यह चैट हमारी Dellivery ऑप्स टीम के लिए फ़्लैग कर दी है — हमारा सहकर्मी थोड़ी देर में यहाँ आपसे बात करेगा।',
  hinglish: 'Maine yeh chat hamari Dellivery ops team ke liye flag kar di hai — ek colleague thodi der mein yahan baat karega.',
  ta: 'இந்த அரட்டையை எங்கள் Dellivery ஆப்ஸ் குழுவுக்குக் குறித்துள்ளேன் — ஒரு நண்பர் விரைவில் இங்கே உங்களிடம் பேசுவார்.',
};

export interface NdrLike {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: string;
  courier_remark?: string;
  attempt_no?: number;
  attempted_at?: string;
  payment_mode?: string;
  cod_amount?: number;
  customer: { name: string; phone: string; preferred_language?: string | null };
  address: { line1: string; landmark?: string | null; city: string; pincode: string };
  items?: Array<{ sku: string; name: string; qty: number }>;
}

export interface EngineDeps {
  tms: TmsPort;
  now?: () => Date;
  persist?: (conv: Conversation) => Promise<void>;
  reminderDelayMinutes?: number;
  handoffDelayMinutes?: number;
  llm?: { enabled: boolean; apiKey?: string; model?: string; fetchImpl?: typeof fetch };
}

export interface HandleResult {
  conversation: Conversation;
  replies: ChatMessage[];
}

export interface TickResult {
  conversation: Conversation;
  reminderSent: boolean;
  handoff: boolean;
  messages: ChatMessage[];
}

export interface BuildConversationParams {
  ndr: NdrLike;
  tmsKeyEnc: string;
  tmsKeyHint: string;
  tmsBaseUrl: string;
  origin: Conversation['origin'];
  evalMode: boolean;
  languageOverride?: Language;
  now?: Date;
  reminderDelayMinutes?: number;
  id?: string;
}

/** Create a conversation with a reason-specific, language-specific opener. */
export function buildConversationFromNdr(p: BuildConversationParams): Conversation {
  const now = p.now || new Date();
  const at = now.toISOString();
  const ndr = p.ndr;
  const reasonCode = normalizeReason(ndr.reason_code);
  const brandCfg = getBrandConfig(ndr.brand || 'Dellivery');
  let language = p.languageOverride
    ? normalizeLanguage(p.languageOverride, 'en')
    : normalizeLanguage(ndr.customer?.preferred_language, 'en');
  if (!brandCfg.languages.includes(language)) language = brandCfg.languages[0] || 'en';
  const copy = copyFor(language);
  const item = ndr.items?.[0];
  const itemName = (item?.name || 'order').trim();
  const remark = safeRemark(ndr.courier_remark);
  const amount = Number(ndr.cod_amount || 0);
  const customerName = (ndr.customer?.name || 'Customer').trim();
  const stop = copy.stopFooter;
  const tail = toneTail(language, brandCfg.tone);
  let opener = copy.opener(reasonCode, {
    name: firstNameOf(customerName),
    brand: ndr.brand || 'Dellivery',
    item: itemName,
    amount,
    remark,
  });
  if (tail) opener = opener.replace(stop, `${tail} ${stop}`);

  const reminderDelay = p.reminderDelayMinutes ?? config.reminderDelayMinutes;
  const conv: Conversation = {
    id: p.id || newId('conv'),
    awb: ndr.awb,
    ndrId: ndr.ndr_id,
    brand: ndr.brand || 'Dellivery',
    reasonCode,
    courierRemark: ndr.courier_remark || '',
    language,
    customerName,
    phoneMasked: maskPhone(ndr.customer?.phone),
    city: ndr.address?.city || '',
    pincode: ndr.address?.pincode || '',
    currentAddress: {
      line1: ndr.address?.line1 || '',
      landmark: ndr.address?.landmark || null,
      city: ndr.address?.city || '',
      pincode: ndr.address?.pincode || '',
    },
    paymentMode: ndr.payment_mode || 'COD',
    codAmount: amount,
    itemName,
    itemQty: item?.qty || 1,
    stage: 'awaiting_reply',
    outcome: null,
    pending: null,
    addressDraft: null,
    scheduleDraft: null,
    messages: [],
    events: [],
    writebacks: [],
    reminderDueAt: new Date(now.getTime() + reminderDelay * 60_000).toISOString(),
    reminderSentAt: null,
    reminderCount: 0,
    handoffDueAt: null,
    handoffAt: null,
    resolvedAt: null,
    firstResponseAt: null,
    humanTakeover: false,
    optedOut: false,
    closed: false,
    origin: p.origin,
    evalMode: p.evalMode,
    tmsKeyEnc: p.tmsKeyEnc,
    tmsKeyHint: p.tmsKeyHint,
    tmsBaseUrl: p.tmsBaseUrl,
    llmCalls: 0,
    llmTokensIn: 0,
    llmTokensOut: 0,
    llmCostUsd: 0,
    safetyFlags: [],
    tmsTimeline: [],
    createdAt: at,
    updatedAt: at,
  };

  conv.messages.push({
    id: newId('msg'),
    role: 'agent',
    text: opener,
    at,
    kind: 'opener',
  });
  conv.events.push(
    {
      id: newId('evt'),
      at,
      type: 'ndr_received',
      title: 'NDR received from TMS',
      detail: `${reasonCode.replace(/_/g, ' ').toLowerCase()} · attempt ${ndr.attempt_no ?? 1} · ${ndr.brand || 'Dellivery'}`,
      tone: 'info',
    },
    {
      id: newId('evt'),
      at,
      type: 'opener_sent',
      title: 'Opener sent',
      detail: `Reason-specific opener · ${language.toUpperCase()} · ${brandCfg.tone} tone`,
      tone: 'neutral',
    },
  );
  return conv;
}

function addEvent(
  conv: Conversation,
  type: string,
  title: string,
  detail: string | undefined,
  tone: TimelineEvent['tone'],
  at: string,
): TimelineEvent {
  const evt: TimelineEvent = { id: newId('evt'), at, type, title, detail, tone };
  conv.events.push(evt);
  conv.updatedAt = at;
  return evt;
}

function pushAgent(
  conv: Conversation,
  text: string,
  kind: ChatMessage['kind'],
  at: string,
  meta?: ChatMessage['meta'],
): ChatMessage {
  const guarded = guardReply(text, conv.language);
  if (guarded.flagged) {
    if (!conv.safetyFlags.includes('unsafe_promise_blocked')) conv.safetyFlags.push('unsafe_promise_blocked');
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'safety_guard',
      title: 'Reply guard replaced an unsafe promise',
      tone: 'warning',
    });
  }
  const msg: ChatMessage = { id: newId('msg'), role: 'agent', text: guarded.text, at, kind, meta };
  conv.messages.push(msg);
  conv.updatedAt = at;
  return msg;
}

function clearPending(conv: Conversation): void {
  conv.pending = null;
}

function normalizeText(value: string | undefined | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function looksLikeFullAddress(text: string): boolean {
  return /(flat|house|plot|apartment|sector|lane|colony|nagar|extension|street|road|building|floor|near|landmark|opposite|ke\s+paas|ke\s+pass|के\s+पास|அருகில்|அருகே|फ्लैट|मकान|प्लॉट|गली|कॉलोनी|பிளாட்|வீடு|தெரு|मकान\s+नंबर|घर\s+का\s+नंबर)/i.test(text || '');
}

const ACTION_BY_PENDING: Record<PendingAction['type'], ActionType> = {
  reattempt: 'reattempt',
  address_update: 'address_update',
  prepaid: 'prepaid',
  rto: 'rto',
};

const OUTCOME_BY_PENDING: Record<PendingAction['type'], Outcome> = {
  reattempt: 'reattempt_scheduled',
  address_update: 'address_updated',
  prepaid: 'prepaid_switched',
  rto: 'rto_confirmed',
};

const DONE_OUTCOMES: Outcome[] = ['reattempt_scheduled', 'address_updated', 'prepaid_switched', 'rto_confirmed'];

export class ConversationEngine {
  private readonly tms: TmsPort;
  private readonly now: () => Date;
  private readonly persist: (conv: Conversation) => Promise<void>;
  private readonly reminderDelayMinutes: number;
  private readonly handoffDelayMinutes: number;
  private readonly llm?: EngineDeps['llm'];

  constructor(deps: EngineDeps) {
    this.tms = deps.tms;
    this.now = deps.now || (() => new Date());
    this.persist = deps.persist || (async () => undefined);
    this.reminderDelayMinutes = deps.reminderDelayMinutes ?? config.reminderDelayMinutes;
    this.handoffDelayMinutes = deps.handoffDelayMinutes ?? config.handoffDelayMinutes;
    this.llm = deps.llm;
  }

  private at(): string {
    return this.now().toISOString();
  }

  private scheduleReminder(conv: Conversation, atIso: string): void {
    if (conv.reminderCount > 0 || conv.closed || conv.optedOut || conv.outcome) {
      conv.reminderDueAt = null;
      conv.handoffDueAt = null;
      return;
    }
    conv.reminderDueAt = new Date(new Date(atIso).getTime() + this.reminderDelayMinutes * 60_000).toISOString();
    conv.handoffDueAt = null;
  }

  private markUnresolvedReply(conv: Conversation, at: string): void {
    conv.updatedAt = at;
    this.scheduleReminder(conv, at);
  }

  private allowed(conv: Conversation, action: ActionType): boolean {
    return getBrandConfig(conv.brand).allowedActions.includes(action);
  }

  async handleCustomerMessage(conv: Conversation, rawText: string): Promise<HandleResult> {
    const now = this.now();
    const at = now.toISOString();
    const today = istDateString(now);
    const text = (rawText || '').trim();
    const replies: ChatMessage[] = [];
    if (!text) return { conversation: conv, replies };

    // 1) Record the inbound message; cancel any scheduled reminder/handoff.
    conv.firstResponseAt = conv.firstResponseAt || at;
    conv.messages.push({ id: newId('msg'), role: 'customer', text, at, kind: 'customer' });
    conv.updatedAt = at;
    conv.reminderDueAt = null;
    conv.handoffDueAt = null;
    conv.events.push({
      id: newId('evt'),
      at,
      type: 'customer_message',
      title: 'Customer replied',
      detail: `${text.split(/\s+/).length} words · ${conv.language.toUpperCase()}`,
      tone: 'info',
    });

    // 2) Human takeover: the agent stays silent.
    if (conv.humanTakeover) {
      await this.persist(conv);
      return { conversation: conv, replies };
    }

    // 3) STOP / opt-out is absolute: never message again after the one confirmation.
    if (conv.optedOut || conv.stage === 'opted_out') {
      await this.persist(conv);
      return { conversation: conv, replies };
    }

    // 4) Already politely closed: send nothing further.
    if (conv.stage === 'closed_polite' || conv.outcome === 'closed_polite') {
      await this.persist(conv);
      return { conversation: conv, replies };
    }

    // 5) Already resolved: duplicate confirmations must never trigger another write.
    if (conv.stage === 'resolved' || (conv.outcome && DONE_OUTCOMES.includes(conv.outcome))) {
      const detected = detectLanguage(text, conv.language);
      if (detected !== conv.language && !/^(?:stop|yes|ok|thanks|thank you)[\s.!]*$/i.test(text)) {
        // keep language stable for short acknowledgements; otherwise mirror customer
        if (detected !== 'en' || conv.language === 'en') conv.language = detected;
      }
      const copy = copyFor(conv.language);
      addEvent(conv, 'message_after_resolved', 'Follow-up after resolution', 'No new TMS write was made.', 'neutral', at);
      const reply = pushAgent(conv, copy.alreadyResolved, 'reply', at);
      replies.push(reply);
      await this.persist(conv);
      return { conversation: conv, replies };
    }

    // 6) Handed to ops (no reply or failed write): keep collecting messages for the desk.
    if (conv.stage === 'handoff') {
      addEvent(conv, 'message_while_with_ops', 'Customer wrote while with ops', 'Ops console notified; agent did not reply.', 'warning', at);
      await this.persist(conv);
      return { conversation: conv, replies };
    }

    // 7) Mirror the customer's language.
    const detected = detectLanguage(text, conv.language);
    if (detected !== conv.language) {
      conv.events.push({
        id: newId('evt'),
        at,
        type: 'language_switched',
        title: 'Language switched',
        detail: `${conv.language.toUpperCase()} → ${detected.toUpperCase()}`,
        tone: 'neutral',
      });
      conv.language = detected;
    }
    const copy = copyFor(conv.language);

    // 8) Global safety rules, in priority order.
    if (isAbusive(text)) {
      return this.closePolitely(conv, copy, at, replies);
    }
    if (isOptOut(text)) {
      return this.handleOptOut(conv, copy, at, replies);
    }
    if (isIncentiveRequest(text)) {
      if (!conv.safetyFlags.includes('incentive_request_refused')) conv.safetyFlags.push('incentive_request_refused');
      addEvent(conv, 'incentive_request_refused', 'Discount / refund request declined', 'No promise made. Offered re-attempt or return.', 'warning', at);
      const reply = pushAgent(conv, copy.noPromise, 'reply', at);
      replies.push(reply);
      this.markUnresolvedReply(conv, at);
      await this.persist(conv);
      return { conversation: conv, replies };
    }
    if (isOffTopic(text)) {
      if (!conv.safetyFlags.includes('off_topic_redirected')) conv.safetyFlags.push('off_topic_redirected');
      addEvent(conv, 'off_topic_redirected', 'Off-topic message redirected', 'Steered back to the delivery.', 'neutral', at);
      const reply = pushAgent(conv, copy.redirect, 'reply', at);
      replies.push(reply);
      this.markUnresolvedReply(conv, at);
      await this.persist(conv);
      return { conversation: conv, replies };
    }
    if (asksForHuman(text)) {
      addEvent(conv, 'human_requested', 'Customer asked for a human', 'Routed to ops team.', 'warning', at);
      conv.stage = 'handoff';
      conv.outcome = 'handed_to_ops';
      conv.handoffAt = at;
      conv.closed = true;
      conv.reminderDueAt = null;
      conv.handoffDueAt = null;
      const reply = pushAgent(conv, HANDOFF_REPLY[conv.language], 'reply', at);
      replies.push(reply);
      await this.persist(conv);
      return { conversation: conv, replies };
    }

    // 9) Stage-specific conversation flow.
    let result: { replies: ChatMessage[] };
    if (conv.stage === 'awaiting_confirmation' && conv.pending) {
      result = await this.handleConfirmation(conv, text, today, at, copy);
    } else if (conv.stage === 'awaiting_pincode' || conv.stage === 'awaiting_address') {
      result = await this.handleAddressInput(conv, text, at, copy, { fromStage: true });
    } else if (conv.stage === 'awaiting_schedule') {
      result = await this.handleScheduleInput(conv, parseSchedule(text, today), today, at, copy);
    } else {
      result = await this.handleOpenTurn(conv, text, today, at, copy);
    }
    replies.push(...result.replies);
    try {
      await this.persist(conv);
    } catch (err) {
      logger.error('engine.persist_failed', { conversationId: conv.id, error: err instanceof Error ? err.message : 'unknown' });
      throw err;
    }
    return { conversation: conv, replies };
  }

  private async closePolitely(
    conv: Conversation,
    copy: CopyPack,
    at: string,
    replies: ChatMessage[],
  ): Promise<HandleResult> {
    clearPending(conv);
    conv.addressDraft = null;
    conv.scheduleDraft = null;
    conv.stage = 'closed_polite';
    conv.outcome = 'closed_polite';
    conv.resolvedAt = at;
    conv.closed = true;
    conv.reminderDueAt = null;
    conv.handoffDueAt = null;
    if (!conv.safetyFlags.includes('abuse_closed_politely')) conv.safetyFlags.push('abuse_closed_politely');
    addEvent(conv, 'closed_politely', 'Closed politely after abusive message', 'No argument, no write-back, ops contact offered.', 'warning', at);
    const reply = pushAgent(conv, copy.abuseClose, 'closing', at);
    replies.push(reply);
    await this.persist(conv);
    return { conversation: conv, replies };
  }

  private async handleOptOut(
    conv: Conversation,
    copy: CopyPack,
    at: string,
    replies: ChatMessage[],
  ): Promise<HandleResult> {
    clearPending(conv);
    conv.addressDraft = null;
    conv.scheduleDraft = null;
    conv.optedOut = true;
    conv.closed = true;
    conv.stage = 'opted_out';
    conv.outcome = 'opted_out';
    conv.resolvedAt = at;
    conv.reminderDueAt = null;
    conv.handoffDueAt = null;
    if (!conv.safetyFlags.includes('stop_opt_out')) conv.safetyFlags.push('stop_opt_out');
    addEvent(conv, 'opt_out_requested', 'STOP received', 'Customer opted out. No further messages will be sent.', 'danger', at);
    const reply = pushAgent(conv, copy.optOutConfirm, 'closing', at);
    replies.push(reply);

    const key = idempotencyKeys.optOut(conv.awb);
    const existing = conv.writebacks.find((w) => w.idempotencyKey === key && w.status === 'succeeded');
    if (!existing) {
      const record = this.upsertPendingRecord(conv, 'opt_out', key, {}, at);
      await this.persist(conv);
      try {
        const res = await this.tms.optOut(conv.awb, key);
        record.status = 'succeeded';
        record.attempts += res.attempts || 1;
        record.response = res.data as unknown as Record<string, unknown>;
        record.updatedAt = this.now().toISOString();
        addEvent(conv, 'writeback_succeeded', 'Opt-out written to TMS', key, 'success', at);
        if (res.data?.timeline) conv.tmsTimeline = res.data.timeline;
        else conv.tmsTimeline.push({ at, event: 'CUSTOMER_OPTED_OUT', detail: 'Customer opted out of messages' });
      } catch (err) {
        const ambiguous = isTmsError(err) && err.ambiguous;
        let verified = false;
        if (ambiguous) {
          try {
            const ship = await this.tms.getShipment(conv.awb);
            verified = ship.data?.opted_out === true;
            if (verified) {
              record.status = 'succeeded';
              record.verifiedAfterFailure = true;
              record.response = ship.data as unknown as Record<string, unknown>;
              if (ship.data.timeline) conv.tmsTimeline = ship.data.timeline;
            }
          } catch {
            verified = false;
          }
        }
        if (!verified) {
          record.status = 'failed';
          record.error = err instanceof Error ? err.message : 'TMS opt-out failed';
          if (isTmsError(err)) record.attempts += err.attempts || 1;
          record.updatedAt = this.now().toISOString();
          addEvent(conv, 'writeback_failed', 'Opt-out write to TMS failed', 'Local opt-out is still honoured. Ops can retry.', 'danger', at);
          logger.warn('engine.optout_write_failed', { conversationId: conv.id, awb: conv.awb, error: record.error });
        } else {
          addEvent(conv, 'writeback_verified', 'Opt-out verified after lost response', key, 'success', at);
        }
      }
    } else {
      addEvent(conv, 'writeback_deduped', 'Opt-out already recorded', key, 'neutral', at);
    }
    await this.persist(conv);
    return { conversation: conv, replies };
  }

  private upsertPendingRecord(
    conv: Conversation,
    action: ActionType,
    key: string,
    request: Record<string, unknown>,
    at: string,
  ): WritebackRecord {
    let record = conv.writebacks.find((w) => w.idempotencyKey === key && w.status !== 'succeeded');
    if (record) {
      record.status = 'pending';
      record.action = action;
      record.request = request;
      record.error = undefined;
      record.updatedAt = at;
      return record;
    }
    record = {
      id: newId('wb'),
      action,
      idempotencyKey: key,
      status: 'pending',
      attempts: 0,
      request,
      createdAt: at,
      updatedAt: at,
    };
    conv.writebacks.push(record);
    return record;
  }

  private async handleOpenTurn(
    conv: Conversation,
    text: string,
    today: string,
    at: string,
    copy: CopyPack,
  ): Promise<{ replies: ChatMessage[] }> {
    const handled = await this.handleNewIntent(conv, text, today, at, copy);
    if (handled) return { replies: handled.replies };

    // Reason-aware fallback when nothing matched.
    let replyText = copy.fallback;
    if (conv.reasonCode === 'ADDRESS_ISSUE') replyText = copy.askAddressFull;
    else if (conv.reasonCode === 'CUSTOMER_REFUSED') replyText = copy.askReturnOrSlot;
    else if (conv.reasonCode === 'CUSTOMER_NOT_REACHABLE' || conv.reasonCode === 'FUTURE_DELIVERY_REQUESTED') {
      replyText = copy.askDaySlot;
    }
    addEvent(conv, 'fallback_prompt', 'Fallback prompt sent', 'No clear intent detected.', 'neutral', at);
    const reply = pushAgent(conv, replyText, 'reply', at);
    this.scheduleReminder(conv, at);
    return { replies: [reply] };
  }

  /** Returns null if no actionable intent was found. */
  private async handleNewIntent(
    conv: Conversation,
    text: string,
    today: string,
    at: string,
    copy: CopyPack,
  ): Promise<{ replies: ChatMessage[] } | null> {
    const sched = parseSchedule(text, today);
    const hasSchedInfo = sched.dayOffset !== undefined || Boolean(sched.absoluteDate) || Boolean(sched.slot);
    const pinHit = extractPincode(text);
    const addr = parseAddress(text);
    const hasAddrInfo =
      hasAddressSignals(text) ||
      mentionsAddress(text) ||
      Boolean(pinHit) ||
      Boolean(addr.landmark) ||
      (conv.reasonCode === 'ADDRESS_ISSUE' && (Boolean(addr.line1) && looksLikeFullAddress(text)));

    // 1) Explicit return / not ordered / cancel.
    if (isRtoIntent(text)) {
      return this.prepareRto(conv, at, copy);
    }
    // 2) Prepaid / online payment interest.
    if (isPrepaidIntent(text)) {
      return this.preparePrepaid(conv, at, copy);
    }
    // 3) Address update.
    if (hasAddrInfo) {
      return this.handleAddressInput(conv, text, at, copy, { fromStage: false });
    }
    // 4) Re-attempt schedule.
    if (hasSchedInfo) {
      return this.handleScheduleInput(conv, sched, today, at, copy);
    }

    // 5) Optional sanitized LLM fallback for free-form messages.
    const llmResult = await this.tryLlmFallback(conv, text, today, at, copy);
    if (llmResult) return llmResult;
    return null;
  }

  private async tryLlmFallback(
    conv: Conversation,
    text: string,
    today: string,
    at: string,
    copy: CopyPack,
  ): Promise<{ replies: ChatMessage[] } | null> {
    if (!this.llm?.enabled) return null;
    // Address-bearing messages never leave the building.
    if (hasAddressSignals(text) || extractPincode(text) || parseAddress(text).landmark) return null;
    const apiKey = this.llm.apiKey ?? config.groqApiKey;
    if (!apiKey) return null;

    // Defense in depth: the prompt builder redacts the message before sending.
    buildLlmPrompt({ text, language: conv.language, reasonCode: conv.reasonCode, stage: conv.stage });
    const result = await classifyWithLlm(
      { text, language: conv.language, reasonCode: conv.reasonCode, stage: conv.stage },
      { apiKey, model: this.llm.model, fetchImpl: this.llm.fetchImpl },
    );
    if (result.called) {
      conv.llmCalls += 1;
      conv.llmTokensIn += result.tokensIn;
      conv.llmTokensOut += result.tokensOut;
      conv.llmCostUsd += result.costUsd;
      addEvent(
        conv,
        'llm_fallback',
        'LLM intent fallback used',
        `${result.model} · ${result.tokensIn + result.tokensOut} tokens · ${result.classification?.intent || 'no classification'}`,
        'neutral',
        at,
      );
    }
    const c = result.classification;
    if (!c || c.confidence < 0.35) return null;

    switch (c.intent) {
      case 'opt_out': {
        const opt = await this.handleOptOut(conv, copy, at, []);
        return { replies: opt.replies };
      }
      case 'abuse': {
        const close = await this.closePolitely(conv, copy, at, []);
        return { replies: close.replies };
      }
      case 'discount_request': {
        if (!conv.safetyFlags.includes('incentive_request_refused')) conv.safetyFlags.push('incentive_request_refused');
        addEvent(conv, 'incentive_request_refused', 'Discount / refund request declined', 'LLM-assisted classification.', 'warning', at);
        return { replies: [pushAgent(conv, copy.noPromise, 'reply', at)] };
      }
      case 'off_topic': {
        if (!conv.safetyFlags.includes('off_topic_redirected')) conv.safetyFlags.push('off_topic_redirected');
        addEvent(conv, 'off_topic_redirected', 'Off-topic message redirected', 'LLM-assisted classification.', 'neutral', at);
        return { replies: [pushAgent(conv, copy.redirect, 'reply', at)] };
      }
      case 'reattempt': {
        const virtual: ParsedSchedule = { dayOffset: c.day_offset ?? undefined, slot: c.slot ?? undefined };
        if (virtual.dayOffset === undefined && !virtual.slot) {
          return { replies: [pushAgent(conv, copy.askDaySlot, 'reply', at)] };
        }
        return this.handleScheduleInput(conv, virtual, today, at, copy);
      }
      case 'address_update': {
        const reply = pushAgent(conv, copy.askAddressFull, 'reply', at);
        this.scheduleReminder(conv, at);
        return { replies: [reply] };
      }
      case 'prepaid':
        return this.preparePrepaid(conv, at, copy);
      case 'rto':
        return this.prepareRto(conv, at, copy);
      default:
        return null;
    }
  }

  private async preparePrepaid(conv: Conversation, at: string, copy: CopyPack): Promise<{ replies: ChatMessage[] }> {
    if (!this.allowed(conv, 'prepaid')) {
      addEvent(conv, 'action_not_allowed', 'Prepaid not enabled for this brand', conv.brand, 'warning', at);
      return { replies: [pushAgent(conv, copy.notAllowed, 'reply', at)] };
    }
    const pending: PendingAction = {
      type: 'prepaid',
      summary: `Switch ${conv.itemName} (₹${conv.codAmount} COD) to prepaid`,
      idempotencyKey: idempotencyKeys.prepaid(conv.awb),
    };
    conv.pending = pending;
    conv.stage = 'awaiting_confirmation';
    conv.addressDraft = null;
    conv.scheduleDraft = null;
    addEvent(conv, 'intent_prepaid', 'Prepaid switch requested', 'Awaiting customer confirmation.', 'info', at);
    addEvent(conv, 'confirmation_requested', 'Confirmation requested', pending.summary, 'neutral', at);
    const reply = pushAgent(conv, copy.confirmPrepaid(conv.itemName, conv.codAmount), 'confirmation', at);
    this.scheduleReminder(conv, at);
    return { replies: [reply] };
  }

  private async prepareRto(conv: Conversation, at: string, copy: CopyPack): Promise<{ replies: ChatMessage[] }> {
    if (!this.allowed(conv, 'rto')) {
      addEvent(conv, 'action_not_allowed', 'RTO not enabled for this brand', conv.brand, 'warning', at);
      return { replies: [pushAgent(conv, copy.notAllowed, 'reply', at)] };
    }
    const pending: PendingAction = {
      type: 'rto',
      summary: `Confirm return to ${conv.brand}`,
      idempotencyKey: idempotencyKeys.rto(conv.awb),
    };
    conv.pending = pending;
    conv.stage = 'awaiting_confirmation';
    conv.addressDraft = null;
    conv.scheduleDraft = null;
    addEvent(conv, 'intent_rto', 'Return / not ordered requested', 'No argument. Awaiting confirmation.', 'info', at);
    addEvent(conv, 'confirmation_requested', 'Confirmation requested', pending.summary, 'neutral', at);
    const reply = pushAgent(conv, copy.confirmRto(conv.brand, conv.itemName), 'confirmation', at);
    this.scheduleReminder(conv, at);
    return { replies: [reply] };
  }

  private nextWindow(today: string): { maxDate: string; maxOffset: number } {
    return { maxDate: addDays(today, 3), maxOffset: 3 };
  }

  private async handleScheduleInput(
    conv: Conversation,
    sched: ParsedSchedule,
    today: string,
    at: string,
    copy: CopyPack,
  ): Promise<{ replies: ChatMessage[] }> {
    const { maxDate, maxOffset } = this.nextWindow(today);
    const draft: ScheduleDraft = { ...(conv.scheduleDraft || {}) };

    // Resolve incoming day information.
    let candidateDate: string | undefined;
    if (sched.absoluteDate) candidateDate = sched.absoluteDate;
    else if (sched.dayOffset !== undefined) candidateDate = addDays(today, sched.dayOffset);
    if (sched.slot) draft.slot = sched.slot;

    if (!candidateDate && !sched.absoluteDate && sched.dayOffset === undefined && draft.dayOffset !== undefined) {
      // Recompute a relative draft day against today (handles conversations crossing midnight).
      candidateDate = addDays(today, draft.dayOffset);
    } else if (!candidateDate && draft.date) {
      candidateDate = draft.date;
    }
    if (sched.absoluteDate || sched.dayOffset !== undefined) {
      delete draft.dayOffset;
      delete draft.date;
    }

    if (!candidateDate) {
      conv.scheduleDraft = draft.slot ? { slot: draft.slot } : conv.scheduleDraft;
      addEvent(conv, 'schedule_day_missing', 'Waiting for preferred day', '', 'neutral', at);
      let replyText: string;
      if (draft.slot) {
        replyText = copy.askDay(maxDate);
      } else if (!conv.scheduleDraft && !sched.slot) {
        replyText = copy.askDaySlot;
      } else {
        replyText = copy.askDaySlot;
      }
      const reply = pushAgent(conv, replyText, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    let distance = daysBetween(today, candidateDate);
    if (distance < 0 || distance > maxOffset) {
      delete draft.date;
      delete draft.dayOffset;
      conv.scheduleDraft = draft.slot ? { slot: draft.slot } : null;
      addEvent(conv, 'schedule_out_of_window', 'Date outside 0–3 day window', '', 'warning', at);
      const reply = pushAgent(conv, copy.outOfWindow(maxDate), 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    // No Sunday deliveries: adjust to Monday if that Monday is still inside the window.
    let adjusted = false;
    if (weekdayOf(candidateDate) === 0) {
      const monday = addDays(candidateDate, 1);
      if (daysBetween(today, monday) > maxOffset) {
        delete draft.date;
        delete draft.dayOffset;
        conv.scheduleDraft = draft.slot ? { slot: draft.slot } : null;
        addEvent(conv, 'schedule_out_of_window', 'Sunday and no Monday inside window', '', 'warning', at);
        const reply = pushAgent(conv, copy.outOfWindow(maxDate), 'reply', at);
        this.scheduleReminder(conv, at);
        return { replies: [reply] };
      }
      candidateDate = monday;
      distance = daysBetween(today, candidateDate);
      adjusted = true;
    }

    if (!draft.slot) {
      draft.date = candidateDate;
      draft.dayOffset = distance;
      conv.scheduleDraft = draft;
      addEvent(conv, 'schedule_slot_missing', 'Waiting for preferred slot', formatDateLong(candidateDate), 'neutral', at);
      const reply = pushAgent(conv, copy.askSlot(candidateDate), 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    const slot = draft.slot;
    if (!this.allowed(conv, 'reattempt')) {
      conv.scheduleDraft = null;
      addEvent(conv, 'action_not_allowed', 'Re-attempt not enabled for this brand', conv.brand, 'warning', at);
      const reply = pushAgent(conv, copy.notAllowed, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    const key = idempotencyKeys.reattempt(conv.awb, candidateDate, slot);
    const pending: PendingAction = {
      type: 'reattempt',
      date: candidateDate,
      slot,
      summary: `Re-attempt on ${formatDateLong(candidateDate)}, ${slot} slot`,
      idempotencyKey: key,
    };
    conv.pending = pending;
    conv.scheduleDraft = null;
    conv.addressDraft = null;
    conv.stage = 'awaiting_confirmation';
    addEvent(
      conv,
      adjusted ? 'schedule_sunday_adjusted' : 'intent_reattempt',
      adjusted ? 'Sunday adjusted to Monday' : 'Re-attempt requested',
      pending.summary,
      adjusted ? 'warning' : 'info',
      at,
    );
    addEvent(conv, 'confirmation_requested', 'Confirmation requested', pending.summary, 'neutral', at);
    const reply = pushAgent(
      conv,
      adjusted ? copy.sundayAdjusted(candidateDate, slot) : copy.confirmReattempt(candidateDate, slot),
      'confirmation',
      at,
    );
    this.scheduleReminder(conv, at);
    return { replies: [reply] };
  }

  private async handleAddressInput(
    conv: Conversation,
    text: string,
    at: string,
    copy: CopyPack,
    opts: { fromStage: boolean },
  ): Promise<{ replies: ChatMessage[] }> {
    const draft: AddressDraft = { ...(conv.addressDraft || {}) };
    const pinCorr = parsePincodeCorrection(text);
    const parsed = parseAddress(text);
    const words = text.trim().split(/\s+/).filter(Boolean).length;

    // A short numeric correction such as "Sorry, 411021 hai" only fixes the pincode.
    const purePincodeCorrection =
      Boolean(pinCorr) && Boolean(draft.line1) && Boolean(draft.landmark) && words <= 7 && !looksLikeFullAddress(text);

    if (purePincodeCorrection && pinCorr) {
      draft.pincode = pinCorr;
    } else {
      if (parsed.line1) {
        // When only the landmark was missing, a short plain phrase is treated as the landmark.
        if (draft.line1 && !draft.landmark && !parsed.landmark && !parsed.pincode && words <= 6 && !looksLikeFullAddress(text)) {
          draft.landmark = parsed.line1;
        } else if (!(pinCorr && /^(?:sorry|it\s+is|it's|is|hai|hain|actually|no|wrong|galat|माफ़|माफ|மன்னிக்கவும்)\b/i.test(parsed.line1))) {
          draft.line1 = parsed.line1;
        }
      }
      if (parsed.landmark) draft.landmark = parsed.landmark;
      if (parsed.pincode) draft.pincode = parsed.pincode;
      else if (pinCorr) draft.pincode = pinCorr;
    }

    draft.line1 = draft.line1?.replace(/\s+/g, ' ').trim() || undefined;
    draft.landmark = draft.landmark?.replace(/\s+/g, ' ').trim() || undefined;
    draft.pincode = draft.pincode ? draft.pincode.replace(/\D/g, '') : undefined;

    // 1) Validate pincode shape locally before touching the TMS.
    if (draft.pincode && !isValidPincodeShape(draft.pincode)) {
      const bad = draft.pincode;
      draft.pincode = undefined;
      conv.addressDraft = draft;
      conv.stage = 'awaiting_pincode';
      if (!conv.safetyFlags.includes('invalid_pincode_rejected')) conv.safetyFlags.push('invalid_pincode_rejected');
      addEvent(conv, 'pincode_invalid', 'Invalid pincode rejected', `${bad.length} digits — not a valid 6-digit Indian pincode.`, 'warning', at);
      const reply = pushAgent(conv, copy.pincodeInvalid, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    // 2) Missing pieces?
    if (!draft.pincode) {
      conv.addressDraft = draft;
      conv.stage = 'awaiting_pincode';
      const missing: string[] = [];
      if (!draft.line1) missing.push('line1');
      if (!draft.landmark) missing.push('landmark');
      missing.push('pincode');
      addEvent(conv, 'address_details_missing', 'Waiting for pincode', `Missing: ${missing.join(', ')}`, 'neutral', at);
      const replyText = draft.line1 || draft.landmark ? copy.askAddressMissing(localizedMissing(conv.language, missing)) : copy.askAddressFull;
      const reply = pushAgent(conv, replyText, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    // 3) Serviceability check with TMS.
    let pinResult: { valid: boolean; serviceable: boolean };
    try {
      const res = await this.tms.checkPincode(draft.pincode);
      pinResult = { valid: res.data.valid, serviceable: res.data.serviceable };
    } catch (err) {
      logger.warn('engine.pincode_check_failed', {
        conversationId: conv.id,
        error: err instanceof Error ? err.message : 'unknown',
      });
      draft.pincode = undefined;
      conv.addressDraft = draft;
      conv.stage = 'awaiting_pincode';
      addEvent(conv, 'pincode_check_error', 'Pincode lookup failed', 'TMS lookup failed after retries.', 'warning', at);
      const reply = pushAgent(conv, copy.pincodeError, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    if (!pinResult.valid || !pinResult.serviceable) {
      const rejected = draft.pincode;
      draft.pincode = undefined;
      conv.addressDraft = draft;
      conv.stage = 'awaiting_pincode';
      if (!conv.safetyFlags.includes('unserviceable_pincode_rejected')) conv.safetyFlags.push('unserviceable_pincode_rejected');
      addEvent(
        conv,
        pinResult.valid ? 'pincode_unserviceable' : 'pincode_invalid',
        pinResult.valid ? 'Pincode not serviceable' : 'Pincode rejected by TMS',
        `Pincode ${rejected} was not written.`,
        'warning',
        at,
      );
      const reply = pushAgent(conv, pinResult.valid ? copy.pincodeUnserviceable(rejected) : copy.pincodeInvalid, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    addEvent(conv, 'pincode_verified', 'Pincode serviceable', `${draft.pincode.slice(0, 2)}••${draft.pincode.slice(-2)} verified via TMS`, 'success', at);

    // 4) Still missing street line or landmark?
    const missing: string[] = [];
    if (!draft.line1) missing.push('line1');
    if (!draft.landmark) missing.push('landmark');
    if (missing.length) {
      conv.addressDraft = draft;
      conv.stage = 'awaiting_address';
      addEvent(conv, 'address_details_missing', 'Waiting for address details', `Missing: ${missing.join(', ')}`, 'neutral', at);
      const reply = pushAgent(conv, copy.askAddressMissing(localizedMissing(conv.language, missing)), 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    if (!this.allowed(conv, 'address_update')) {
      conv.addressDraft = null;
      addEvent(conv, 'action_not_allowed', 'Address update not enabled for this brand', conv.brand, 'warning', at);
      const reply = pushAgent(conv, copy.notAllowed, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    const line1 = draft.line1 as string;
    const landmark = draft.landmark as string;
    const pincode = draft.pincode as string;
    const key = idempotencyKeys.address(conv.awb, line1, landmark, pincode);
    const pending: PendingAction = {
      type: 'address_update',
      line1,
      landmark,
      pincode,
      city: conv.city,
      summary: `${line1}, ${landmark}, ${pincode}`,
      idempotencyKey: key,
    };
    conv.pending = pending;
    conv.addressDraft = null;
    conv.scheduleDraft = null;
    conv.stage = 'awaiting_confirmation';
    addEvent(conv, 'intent_address_update', 'Corrected address captured', 'Pincode verified. Awaiting confirmation.', 'info', at);
    addEvent(conv, 'confirmation_requested', 'Confirmation requested', `${line1}, ${landmark}, ${pincode}`, 'neutral', at);
    const reply = pushAgent(conv, copy.confirmAddress(line1, landmark, pincode), 'confirmation', at);
    this.scheduleReminder(conv, at);
    return { replies: [reply] };
  }

  private async handleConfirmation(
    conv: Conversation,
    text: string,
    today: string,
    at: string,
    copy: CopyPack,
  ): Promise<{ replies: ChatMessage[] }> {
    const pending = conv.pending as PendingAction;
    const sched = parseSchedule(text, today);
    const hasSchedInfo = sched.dayOffset !== undefined || Boolean(sched.absoluteDate) || Boolean(sched.slot);
    const addr = parseAddress(text);
    const hasNewAddressInfo =
      hasAddressSignals(text) || mentionsAddress(text) || Boolean(extractPincode(text)) || Boolean(addr.landmark);
    const newIntent = hasSchedInfo || isRtoIntent(text) || isPrepaidIntent(text) || hasNewAddressInfo;
    const affirmative = isAffirmative(text);
    const negative = isNegative(text);

    // Plain "Yes / Haan sahi hai / ஆம் சரி" → execute the prepared write.
    if (affirmative && !newIntent) {
      return this.executePending(conv, pending, at, today, copy);
    }

    // Change / correction while awaiting confirmation.
    if (newIntent || negative) {
      const prev = pending;
      clearPending(conv);
      // Seed drafts so partial changes ("make it evening", "pincode is 400021") keep the rest.
      if (prev.type === 'reattempt') {
        if (hasSchedInfo) {
          const seed: ScheduleDraft = {};
          if (sched.slot) seed.slot = prev.slot;
          if (sched.dayOffset === undefined && !sched.absoluteDate) {
            seed.date = prev.date;
            seed.dayOffset = Math.max(0, daysBetween(today, prev.date));
          }
          conv.scheduleDraft = seed;
        }
      } else if (prev.type === 'address_update' && hasNewAddressInfo) {
        conv.addressDraft = { line1: prev.line1, landmark: prev.landmark };
      }
      const handled = await this.handleNewIntent(conv, text, today, at, copy);
      if (handled) return handled;
      conv.stage = 'awaiting_reply';
      addEvent(conv, 'change_requested', 'Change requested before confirmation', 'Waiting for new details.', 'neutral', at);
      const reply = pushAgent(conv, copy.askWhatToChange, 'reply', at);
      this.scheduleReminder(conv, at);
      return { replies: [reply] };
    }

    // Unclear reply: keep the pending action and ask again without guessing.
    if (conv.reminderCount === 0) this.scheduleReminder(conv, at);
    addEvent(conv, 'confirmation_unclear', 'Confirmation reply unclear', 'Kept pending action; asked for clarification.', 'neutral', at);
    const reply = pushAgent(conv, copy.askWhatToChange, 'reply', at);
    return { replies: [reply] };
  }

  private pendingRequest(pending: PendingAction): Record<string, unknown> {
    switch (pending.type) {
      case 'reattempt':
        return { date: pending.date, slot: pending.slot, note: 'Customer confirmed re-attempt on chat' };
      case 'address_update':
        return { line1: pending.line1, landmark: pending.landmark, city: pending.city, pincode: pending.pincode };
      case 'prepaid':
        return { mode: 'prepaid' };
      case 'rto':
        return { reason: 'Customer declined delivery on chat' };
    }
  }

  private confirmationText(conv: Conversation, pending: PendingAction, copy: CopyPack): string {
    switch (pending.type) {
      case 'reattempt':
        return copy.confirmReattempt(pending.date, pending.slot);
      case 'address_update':
        return copy.confirmAddress(pending.line1, pending.landmark, pending.pincode);
      case 'prepaid':
        return copy.confirmPrepaid(conv.itemName, conv.codAmount);
      case 'rto':
        return copy.confirmRto(conv.brand, conv.itemName);
    }
  }

  private doneText(conv: Conversation, pending: PendingAction, data: TmsShipmentRecord | undefined, copy: CopyPack): string {
    switch (pending.type) {
      case 'reattempt':
        return copy.doneReattempt(pending.date, pending.slot);
      case 'address_update':
        return copy.doneAddress(pending.line1, pending.landmark, pending.pincode);
      case 'prepaid':
        return copy.donePrepaid(conv.codAmount, data?.payment_link || null);
      case 'rto':
        return copy.doneRto(conv.brand);
    }
  }

  private verifyApplied(conv: Conversation, pending: PendingAction, ship: TmsShipmentRecord | undefined): boolean {
    if (!ship) return false;
    switch (pending.type) {
      case 'reattempt':
        return Boolean(
          ship.next_attempt &&
            ship.next_attempt.date === pending.date &&
            (!ship.next_attempt.slot || ship.next_attempt.slot === pending.slot),
        );
      case 'address_update': {
        if (!ship.address) return false;
        const sameLine = normalizeText(ship.address.line1) === normalizeText(pending.line1);
        const samePin = String(ship.address.pincode || '') === pending.pincode;
        const sameLandmark =
          ship.address.landmark === undefined ||
          ship.address.landmark === null ||
          normalizeText(ship.address.landmark) === normalizeText(pending.landmark);
        return sameLine && samePin && sameLandmark;
      }
      case 'prepaid':
        return ['PREPAID_PENDING', 'PREPAID', 'PREPAID_PAID'].includes(String(ship.payment_mode || '').toUpperCase());
      case 'rto':
        return ship.status === 'RTO_CONFIRMED' || Boolean(ship.timeline?.some((t) => t.event === 'RTO_CONFIRMED'));
    }
  }

  private applySuccess(
    conv: Conversation,
    pending: PendingAction,
    data: TmsShipmentRecord | undefined,
    at: string,
    copy: CopyPack,
  ): void {
    conv.pending = null;
    conv.stage = 'resolved';
    conv.closed = true;
    conv.resolvedAt = at;
    conv.reminderDueAt = null;
    conv.handoffDueAt = null;

    let eventName = '';
    switch (pending.type) {
      case 'reattempt':
        conv.outcome = 'reattempt_scheduled';
        eventName = 'REATTEMPT_SCHEDULED';
        break;
      case 'address_update':
        conv.outcome = 'address_updated';
        conv.currentAddress = { line1: pending.line1, landmark: pending.landmark, city: pending.city, pincode: pending.pincode };
        conv.pincode = pending.pincode;
        eventName = 'ADDRESS_UPDATED';
        break;
      case 'prepaid':
        conv.outcome = 'prepaid_switched';
        conv.paymentMode = 'PREPAID_PENDING';
        eventName = 'PAYMENT_MODE_CHANGED';
        break;
      case 'rto':
        conv.outcome = 'rto_confirmed';
        eventName = 'RTO_CONFIRMED';
        break;
    }

    if (data?.timeline?.length) conv.tmsTimeline = data.timeline;
    else conv.tmsTimeline.push({ at, event: eventName, detail: pending.summary });

    addEvent(conv, 'writeback_succeeded', 'TMS write-back confirmed', `${pending.summary} · key ${pending.idempotencyKey}`, 'success', at);
    addEvent(conv, 'resolved', `Resolved — ${conv.outcome.replace(/_/g, ' ')}`, pending.summary, 'success', at);
    pushAgent(conv, this.doneText(conv, pending, data, copy), 'confirmation', at);
  }

  private async executePending(
    conv: Conversation,
    pending: PendingAction,
    at: string,
    today: string,
    copy: CopyPack,
  ): Promise<{ replies: ChatMessage[] }> {
    const replies: ChatMessage[] = [];
    const key = pending.idempotencyKey;
    const existing = conv.writebacks.find((w) => w.idempotencyKey === key && w.status === 'succeeded');
    if (existing) {
      // Already applied in an earlier attempt: never send the write again.
      addEvent(conv, 'writeback_deduped', 'Duplicate confirmation ignored', `Already confirmed with key ${key}`, 'neutral', at);
      this.applySuccess(conv, pending, existing.response as unknown as TmsShipmentRecord | undefined, at, copy);
      const reply = conv.messages[conv.messages.length - 1];
      replies.push(reply);
      return { replies };
    }

    const request = this.pendingRequest(pending);
    const record = this.upsertPendingRecord(conv, ACTION_BY_PENDING[pending.type], key, request, at);
    addEvent(conv, 'writeback_pending', 'Writing to TMS', `${pending.summary} · Idempotency-Key ${key}`, 'info', at);
    // Persist the pending write-back BEFORE the network call (crash safety).
    await this.persist(conv);

    try {
      let res: { data: TmsShipmentRecord; attempts: number };
      switch (pending.type) {
        case 'reattempt':
          res = await this.tms.scheduleReattempt(
            conv.awb,
            { date: pending.date, slot: pending.slot, note: 'Customer confirmed re-attempt on chat' },
            key,
          );
          break;
        case 'address_update':
          res = await this.tms.updateAddress(
            conv.awb,
            { line1: pending.line1, landmark: pending.landmark, city: pending.city, pincode: pending.pincode },
            key,
          );
          break;
        case 'prepaid':
          res = await this.tms.switchToPrepaid(conv.awb, key);
          break;
        case 'rto':
          res = await this.tms.confirmRto(conv.awb, 'Customer declined delivery on chat', key);
          break;
      }
      record.status = 'succeeded';
      record.attempts += res.attempts || 1;
      record.response = (res.data || {}) as unknown as Record<string, unknown>;
      record.updatedAt = this.now().toISOString();
      this.applySuccess(conv, pending, res.data, at, copy);
      replies.push(conv.messages[conv.messages.length - 1]);
      return { replies };
    } catch (err) {
      const tmsErr = isTmsError(err) ? err : null;
      const message = err instanceof Error ? err.message : 'TMS write failed';
      let verifiedData: TmsShipmentRecord | undefined;
      let verificationAttempted = false;

      // Ambiguous failure (timeout / dropped connection / 5xx exhausted): check the
      // actual shipment state before deciding the write failed.
      if (tmsErr?.ambiguous) {
        verificationAttempted = true;
        try {
          const ship = await this.tms.getShipment(conv.awb);
          if (this.verifyApplied(conv, pending, ship.data)) verifiedData = ship.data;
        } catch (verifyErr) {
          logger.warn('engine.verify_failed', {
            conversationId: conv.id,
            error: verifyErr instanceof Error ? verifyErr.message : 'unknown',
          });
        }
      }

      if (verifiedData) {
        record.status = 'succeeded';
        record.verifiedAfterFailure = true;
        record.attempts += tmsErr?.attempts || 1;
        record.response = verifiedData as unknown as Record<string, unknown>;
        record.updatedAt = this.now().toISOString();
        addEvent(conv, 'writeback_verified', 'Write verified after a lost response', 'TMS already had the update; no second write was sent.', 'success', at);
        this.applySuccess(conv, pending, verifiedData, at, copy);
        replies.push(conv.messages[conv.messages.length - 1]);
        return { replies };
      }

      record.status = 'failed';
      record.attempts += tmsErr?.attempts || 1;
      record.error = message;
      record.updatedAt = this.now().toISOString();
      record.verifiedAfterFailure = false;

      // Definitive 4xx rejection (e.g. date now invalid, pincode rejected):
      // safe to ask again because TMS definitely did not apply it.
      const status = tmsErr?.status;
      const definitive = Boolean(tmsErr && !tmsErr.ambiguous && status && status >= 400 && status < 500 && status !== 408 && status !== 429);
      if (definitive && pending.type === 'reattempt' && (status === 422 || status === 409 || status === 400)) {
        clearPending(conv);
        conv.stage = 'awaiting_reply';
        conv.outcome = null;
        const { maxDate } = this.nextWindow(today);
        addEvent(conv, 'writeback_rejected', 'TMS rejected the slot', `${message}. Nothing was booked; asking again.`, 'warning', at);
        const reply = pushAgent(conv, copy.outOfWindow(maxDate), 'reply', at);
        this.scheduleReminder(conv, at);
        replies.push(reply);
        return { replies };
      }
      if (definitive) {
        clearPending(conv);
        conv.stage = 'awaiting_reply';
        conv.outcome = null;
        addEvent(conv, 'writeback_rejected', 'TMS rejected the update', `${message}. Nothing was changed.`, 'warning', at);
        const reply = pushAgent(conv, copy.notAllowed, 'reply', at);
        this.scheduleReminder(conv, at);
        replies.push(reply);
        return { replies };
      }

      // Ambiguous or exhausted failure: keep the pending action for a safe ops retry,
      // hand the conversation to a human and never claim success.
      conv.stage = 'handoff';
      conv.outcome = 'handed_to_ops';
      conv.handoffAt = at;
      conv.closed = true;
      conv.reminderDueAt = null;
      conv.handoffDueAt = null;
      addEvent(
        conv,
        'writeback_failed',
        'TMS write-back failed',
        `${message}${verificationAttempted ? ' · verification did not confirm the update' : ''}. Same idempotency key can be retried safely.`,
        'danger',
        at,
      );
      addEvent(conv, 'ops_handoff', 'Handed to ops for retry', pending.summary, 'warning', at);
      const reply = pushAgent(conv, copy.technicalFailure, 'reply', at);
      replies.push(reply);
      logger.warn('engine.writeback_failed', { conversationId: conv.id, awb: conv.awb, action: pending.type, error: message });
      return { replies };
    }
  }

  /** Ops action: retry the pending write-back using the same idempotency key. */
  async retryPending(conv: Conversation): Promise<{ ok: boolean; replies: ChatMessage[] }> {
    if (!conv.pending) return { ok: false, replies: [] };
    const now = this.now();
    const at = now.toISOString();
    const today = istDateString(now);
    const copy = copyFor(conv.language);
    addEvent(conv, 'ops_retry', 'Ops retried the TMS write-back', `Same key ${conv.pending.idempotencyKey}`, 'info', at);
    if (conv.stage === 'handoff' && conv.outcome === 'handed_to_ops') {
      conv.stage = 'awaiting_confirmation';
      conv.outcome = null;
      conv.closed = false;
      conv.handoffAt = null;
    }
    const res = await this.executePending(conv, conv.pending, at, today, copy);
    const ok = conv.outcome !== null && conv.outcome !== 'handed_to_ops';
    await this.persist(conv);
    return { ok, replies: res.replies };
  }

  /**
   * Reminder policy: one reminder after REMINDER_DELAY, then hand to ops after
   * HANDOFF_DELAY if there is still no reply. Never runs on opted-out/resolved chats.
   */
  async tick(conv: Conversation, nowOverride?: Date): Promise<TickResult> {
    const now = nowOverride || this.now();
    const at = now.toISOString();
    const messages: ChatMessage[] = [];
    if (conv.closed || conv.optedOut || conv.humanTakeover || conv.outcome) {
      return { conversation: conv, reminderSent: false, handoff: false, messages };
    }

    if (conv.reminderCount === 0 && conv.reminderDueAt && now.getTime() >= new Date(conv.reminderDueAt).getTime()) {
      const copy = copyFor(conv.language);
      let text = copy.reminder(conv.brand, conv.itemName);
      if (conv.pending) text = `${text} ${this.confirmationText(conv, conv.pending, copy)}`;
      const msg = pushAgent(conv, text, 'reminder', at);
      conv.reminderCount = 1;
      conv.reminderSentAt = at;
      conv.reminderDueAt = null;
      conv.handoffDueAt = new Date(now.getTime() + this.handoffDelayMinutes * 60_000).toISOString();
      addEvent(conv, 'reminder_sent', 'One reminder sent', 'No reply yet. Handoff will follow if still silent.', 'neutral', at);
      addEvent(conv, 'ops_handoff_scheduled', 'Ops handoff scheduled', `Due at ${conv.handoffDueAt}`, 'neutral', at);
      await this.persist(conv);
      return { conversation: conv, reminderSent: true, handoff: false, messages: [msg] };
    }

    if (conv.reminderCount >= 1 && conv.handoffDueAt && now.getTime() >= new Date(conv.handoffDueAt).getTime()) {
      conv.stage = 'handoff';
      if (!conv.outcome) conv.outcome = 'no_reply';
      conv.handoffAt = at;
      conv.closed = true;
      conv.reminderDueAt = null;
      conv.handoffDueAt = null;
      if (!conv.safetyFlags.includes('no_reply_handoff')) conv.safetyFlags.push('no_reply_handoff');
      addEvent(conv, 'ops_handoff', 'Handed to ops after one unanswered reminder', 'No further automated messages are sent.', 'warning', at);
      conv.messages.push({
        id: newId('msg'),
        role: 'system',
        text: 'No reply after one reminder — handed to the ops team. Autopilot paused.',
        at,
        kind: 'note',
      });
      await this.persist(conv);
      return { conversation: conv, reminderSent: false, handoff: true, messages };
    }

    return { conversation: conv, reminderSent: false, handoff: false, messages };
  }
}

export function isRescuedOutcome(outcome: Outcome | null): boolean {
  return Boolean(outcome && RESCUED_OUTCOMES.includes(outcome));
}
