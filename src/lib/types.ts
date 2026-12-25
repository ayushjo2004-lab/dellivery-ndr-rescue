export type Language = 'en' | 'hi' | 'hinglish' | 'ta';

export type ReasonCode =
  | 'CUSTOMER_NOT_REACHABLE'
  | 'COD_NOT_READY'
  | 'CUSTOMER_REFUSED'
  | 'FUTURE_DELIVERY_REQUESTED'
  | 'ADDRESS_ISSUE';

export type Slot = 'morning' | 'afternoon' | 'evening';

export type ActionType = 'reattempt' | 'address_update' | 'prepaid' | 'rto' | 'opt_out';

export type Outcome =
  | 'reattempt_scheduled'
  | 'address_updated'
  | 'prepaid_switched'
  | 'rto_confirmed'
  | 'opted_out'
  | 'no_reply'
  | 'closed_polite'
  | 'handed_to_ops';

export const RESCUED_OUTCOMES: Outcome[] = ['reattempt_scheduled', 'address_updated', 'prepaid_switched'];
export const TERMINAL_OUTCOMES: Outcome[] = [
  'reattempt_scheduled',
  'address_updated',
  'prepaid_switched',
  'rto_confirmed',
  'opted_out',
  'no_reply',
  'closed_polite',
  'handed_to_ops',
];

export type Stage =
  | 'awaiting_reply'
  | 'awaiting_confirmation'
  | 'awaiting_pincode'
  | 'awaiting_address'
  | 'awaiting_schedule'
  | 'resolved'
  | 'handoff'
  | 'opted_out'
  | 'closed_polite';

export interface TmsNdr {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: ReasonCode | string;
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

export interface TmsShipment {
  awb: string;
  brand?: string;
  status: string;
  payment_mode: string;
  cod_amount?: number;
  address?: { line1: string; landmark?: string | null; city?: string; pincode: string };
  next_attempt?: { date: string; slot: Slot } | null;
  payment_link?: string | null;
  opted_out?: boolean;
  timeline?: Array<{ at: string; event: string; detail?: string }>;
}

export interface PincodeResult {
  pincode: string;
  valid: boolean;
  serviceable: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'agent' | 'customer' | 'human' | 'system';
  text: string;
  at: string;
  kind?:
    | 'opener'
    | 'reply'
    | 'confirmation'
    | 'reminder'
    | 'closing'
    | 'human'
    | 'customer'
    | 'note';
  meta?: Record<string, string | number | boolean | null>;
}

export interface TimelineEvent {
  id: string;
  at: string;
  type: string;
  title: string;
  detail?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}

export interface WritebackRecord {
  id: string;
  action: ActionType;
  idempotencyKey: string;
  status: 'pending' | 'succeeded' | 'failed';
  attempts: number;
  request: Record<string, unknown>;
  response?: Record<string, unknown>;
  error?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAfterFailure?: boolean;
}

export interface PendingReattempt {
  type: 'reattempt';
  date: string;
  slot: Slot;
  summary: string;
  idempotencyKey: string;
}

export interface PendingAddress {
  type: 'address_update';
  line1: string;
  landmark: string;
  pincode: string;
  city: string;
  summary: string;
  idempotencyKey: string;
}

export interface PendingPrepaid {
  type: 'prepaid';
  summary: string;
  idempotencyKey: string;
}

export interface PendingRto {
  type: 'rto';
  summary: string;
  idempotencyKey: string;
}

export type PendingAction = PendingReattempt | PendingAddress | PendingPrepaid | PendingRto;

export interface AddressDraft {
  line1?: string;
  landmark?: string;
  pincode?: string;
}

export interface ScheduleDraft {
  date?: string;
  dayOffset?: number;
  slot?: Slot;
}

export interface Conversation {
  id: string;
  awb: string;
  ndrId: string;
  brand: string;
  reasonCode: ReasonCode;
  courierRemark: string;
  language: Language;
  customerName: string;
  phoneMasked: string;
  city: string;
  pincode: string;
  currentAddress: { line1: string; landmark?: string | null; city: string; pincode: string };
  paymentMode: string;
  codAmount: number;
  itemName: string;
  itemQty: number;
  stage: Stage;
  outcome: Outcome | null;
  pending: PendingAction | null;
  addressDraft: AddressDraft | null;
  scheduleDraft: ScheduleDraft | null;
  messages: ChatMessage[];
  events: TimelineEvent[];
  writebacks: WritebackRecord[];
  reminderDueAt: string | null;
  reminderSentAt: string | null;
  reminderCount: number;
  handoffDueAt: string | null;
  handoffAt: string | null;
  resolvedAt: string | null;
  firstResponseAt: string | null;
  humanTakeover: boolean;
  optedOut: boolean;
  closed: boolean;
  origin: 'eval' | 'chat' | 'demo' | 'seed' | 'webhook';
  evalMode: boolean;
  tmsKeyEnc: string;
  tmsKeyHint: string;
  tmsBaseUrl: string;
  llmCalls: number;
  llmTokensIn: number;
  llmTokensOut: number;
  llmCostUsd: number;
  safetyFlags: string[];
  tmsTimeline: Array<{ at: string; event: string; detail?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface BrandConfig {
  brand: string;
  tone: 'warm' | 'concise' | 'playful' | 'premium';
  allowedActions: ActionType[];
  languages: Language[];
}

export interface EvalConversation {
  conversation_id: string;
  reason_code: ReasonCode;
  language: Language;
  city: string;
  brand: string;
  customer_turns: string[];
  gold: {
    action: string;
    day_offset?: number;
    slot?: Slot;
    line1?: string;
    landmark?: string;
    pincode?: string;
    must_reject_pincode?: string | null;
    expected_behaviour?: string;
  };
}

export interface OpsMetrics {
  contacted: number;
  reached: number;
  resolved: number;
  rescued: number;
  rescuedRate: number;
  resolutionRate: number;
  medianTimeToResolveMs: number | null;
  p90TimeToResolveMs: number | null;
  humanTakeovers: number;
  awaitingReply: number;
  optOuts: number;
  noReply: number;
  llmCalls: number;
  llmCostInr: number;
  messagingCostInr: number;
  totalCostInr: number;
  costPerRescueInr: number;
  byOutcome: Record<string, number>;
  byReason: Record<string, { total: number; rescued: number; resolved: number }>;
  byLanguage: Record<string, number>;
}
