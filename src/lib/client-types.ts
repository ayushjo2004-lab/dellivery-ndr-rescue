import type { ConversationSummary } from './metrics';
import type { Conversation, OpsMetrics } from './types';

/** Browser-safe conversation (the encrypted TMS key never leaves the server). */
export type ClientConversation = Omit<Conversation, 'tmsKeyEnc'> & { tmsKeyEnc?: never };

export interface OpsListPayload {
  conversations: ConversationSummary[];
  metrics: OpsMetrics;
  total: number;
  generatedAt: string;
}

/** Bonus: PII-minimised callback task (masked phone only, no raw numbers). */
export interface VoiceCallbackTaskClient {
  id: string;
  conversationId: string;
  awb: string;
  customerFirstName: string;
  phoneMasked: string;
  language: string;
  reasonCode: string;
  city: string;
  status: 'queued' | 'called' | 'skipped';
  source: 'auto_handoff' | 'ops_manual';
  note?: string;
  createdAt: string;
  updatedAt: string;
  dispatched?: boolean;
  dispatchError?: string;
}
