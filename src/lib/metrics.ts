import { config } from './config';
import type { Conversation, OpsMetrics, Outcome } from './types';
import { RESCUED_OUTCOMES } from './types';
import { median, percentile } from './utils';

const KNOWN_OUTCOMES: Outcome[] = [
  'reattempt_scheduled',
  'address_updated',
  'prepaid_switched',
  'rto_confirmed',
  'opted_out',
  'no_reply',
  'closed_polite',
  'handed_to_ops',
];

/** Outcomes where the agent finished the loop (rescued + resolved-not-rescued). */
const RESOLVED_OUTCOMES: Outcome[] = [
  'reattempt_scheduled',
  'address_updated',
  'prepaid_switched',
  'rto_confirmed',
  'opted_out',
  'closed_polite',
];

function isRescued(outcome: Outcome | null): boolean {
  return Boolean(outcome && RESCUED_OUTCOMES.includes(outcome));
}

function isResolved(outcome: Outcome | null): boolean {
  return Boolean(outcome && RESOLVED_OUTCOMES.includes(outcome));
}

export function estimateConversationCostInr(conv: Conversation): { llm: number; messaging: number; total: number } {
  const llm = conv.llmCostUsd * config.usdToInr;
  const outbound = conv.messages.filter((m) => m.role === 'agent' || m.role === 'human').length;
  const messaging = outbound * config.messagingCostPerMessageInr;
  return { llm, messaging, total: llm + messaging };
}

export function computeMetrics(conversations: Conversation[]): OpsMetrics {
  const convs = conversations;
  const contacted = convs.length;
  const reached = convs.filter((c) => c.messages.some((m) => m.role === 'customer')).length;
  const rescued = convs.filter((c) => isRescued(c.outcome)).length;
  const resolved = convs.filter((c) => isResolved(c.outcome)).length;

  const durations = convs
    .filter((c) => isResolved(c.outcome) && c.resolvedAt)
    .map((c) => new Date(c.resolvedAt as string).getTime() - new Date(c.createdAt).getTime())
    .filter((n) => Number.isFinite(n) && n >= 0);

  const byOutcome: Record<string, number> = {};
  for (const o of KNOWN_OUTCOMES) byOutcome[o] = 0;
  const byReason: Record<string, { total: number; rescued: number; resolved: number }> = {};
  const byLanguage: Record<string, number> = {};

  let llmCostInr = 0;
  let messagingCostInr = 0;
  let llmCalls = 0;

  for (const c of convs) {
    if (c.outcome) byOutcome[c.outcome] = (byOutcome[c.outcome] || 0) + 1;
    let reasonRow = byReason[c.reasonCode];
    if (!reasonRow) {
      reasonRow = { total: 0, rescued: 0, resolved: 0 };
      byReason[c.reasonCode] = reasonRow;
    }
    reasonRow.total += 1;
    if (isRescued(c.outcome)) reasonRow.rescued += 1;
    if (isResolved(c.outcome)) reasonRow.resolved += 1;
    byLanguage[c.language] = (byLanguage[c.language] || 0) + 1;

    const cost = estimateConversationCostInr(c);
    llmCostInr += cost.llm;
    messagingCostInr += cost.messaging;
    llmCalls += c.llmCalls || 0;
  }

  const totalCostInr = llmCostInr + messagingCostInr;

  return {
    contacted,
    reached,
    resolved,
    rescued,
    rescuedRate: contacted ? rescued / contacted : 0,
    resolutionRate: contacted ? resolved / contacted : 0,
    medianTimeToResolveMs: median(durations),
    p90TimeToResolveMs: percentile(durations, 90),
    humanTakeovers: convs.filter((c) => c.humanTakeover || c.events.some((e) => e.type === 'human_takeover')).length,
    awaitingReply: convs.filter((c) => !c.outcome && !c.humanTakeover).length,
    optOuts: convs.filter((c) => c.optedOut).length,
    noReply: byOutcome.no_reply || 0,
    llmCalls,
    llmCostInr,
    messagingCostInr,
    totalCostInr,
    costPerRescueInr: rescued ? totalCostInr / rescued : 0,
    byOutcome,
    byReason,
    byLanguage,
  };
}

export interface ConversationSummary {
  id: string;
  awb: string;
  brand: string;
  customerName: string;
  customerFirstName: string;
  phoneMasked: string;
  city: string;
  language: string;
  reasonCode: string;
  stage: string;
  outcome: string | null;
  humanTakeover: boolean;
  optedOut: boolean;
  closed: boolean;
  messageCount: number;
  lastMessage: string;
  lastMessageRole: string;
  lastMessageAt: string | null;
  preview: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  origin: string;
  reminderSent: boolean;
  writebackStatus: 'none' | 'pending' | 'succeeded' | 'failed';
  codAmount: number;
  itemName: string;
}

function truncate(text: string, max = 96): string {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function summarizeConversation(c: Conversation): ConversationSummary {
  const last = c.messages[c.messages.length - 1];
  const lastMsg = c.messages.find((m) => m.role === 'agent' || m.role === 'customer' || m.role === 'human');
  const latestWrite = [...c.writebacks].reverse()[0];
  return {
    id: c.id,
    awb: c.awb,
    brand: c.brand,
    customerName: c.customerName,
    customerFirstName: c.customerName.split(/\s+/)[0] || 'Customer',
    phoneMasked: c.phoneMasked,
    city: c.city,
    language: c.language,
    reasonCode: c.reasonCode,
    stage: c.stage,
    outcome: c.outcome,
    humanTakeover: c.humanTakeover,
    optedOut: c.optedOut,
    closed: c.closed,
    messageCount: c.messages.length,
    lastMessage: last?.text || '',
    lastMessageRole: last?.role || '',
    lastMessageAt: last?.at || null,
    preview: truncate(last?.text || ''),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    resolvedAt: c.resolvedAt,
    origin: c.origin,
    reminderSent: c.reminderCount > 0,
    writebackStatus: latestWrite?.status || 'none',
    codAmount: c.codAmount,
    itemName: c.itemName,
  };
}

/** Strip encrypted secrets before returning a conversation to any browser. */
export function toClientConversation(c: Conversation): Omit<Conversation, 'tmsKeyEnc'> & { tmsKeyEnc?: never } {
  const { tmsKeyEnc: _omit, ...safe } = c;
  void _omit;
  return safe;
}
