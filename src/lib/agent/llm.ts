import { config } from '../config';
import { logger } from '../logger';
import { redactForLLM } from '../safety/pii';
import type { Language, ReasonCode } from '../types';

export type LlmIntent =
  | 'reattempt'
  | 'address_update'
  | 'prepaid'
  | 'rto'
  | 'opt_out'
  | 'abuse'
  | 'off_topic'
  | 'discount_request'
  | 'affirm'
  | 'deny'
  | 'other';

export interface LlmClassification {
  intent: LlmIntent;
  day_offset: number | null;
  slot: 'morning' | 'afternoon' | 'evening' | null;
  confidence: number;
}

export interface LlmCallResult {
  classification: LlmClassification | null;
  called: boolean;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  model: string;
  latencyMs: number;
  error?: string;
}

export interface LlmInput {
  text: string;
  language: Language;
  reasonCode: ReasonCode;
  stage: string;
}

/**
 * Build the only payload shape ever sent to a third-party LLM.
 * Customer message is redacted locally; no name, phone, address, pincode, AWB or
 * TMS key is included. Exported for safety tests.
 */
export function buildLlmPrompt(input: LlmInput): Array<{ role: 'system' | 'user'; content: string }> {
  const safeText = redactForLLM(input.text);
  return [
    {
      role: 'system',
      content:
        'You classify one customer message in an Indian last-mile delivery chat. ' +
        'Return ONLY compact JSON: {"intent": string, "day_offset": number|null, "slot": "morning"|"afternoon"|"evening"|null, "confidence": number}. ' +
        'Allowed intents: reattempt, address_update, prepaid, rto, opt_out, abuse, off_topic, discount_request, affirm, deny, other. ' +
        'day_offset is 0 for today, 1 for tomorrow, 2 for day after tomorrow, 3 for three days later. ' +
        'Never write a customer reply. Never invent personal data. If unsure use "other".',
    },
    {
      role: 'user',
      content: `language=${input.language}; stage=${input.stage}; reason=${input.reasonCode}; message=${safeText}`,
    },
  ];
}

const ALLOWED: Set<string> = new Set([
  'reattempt', 'address_update', 'prepaid', 'rto', 'opt_out', 'abuse', 'off_topic', 'discount_request', 'affirm', 'deny', 'other',
]);

export function parseLlmClassification(content: string): LlmClassification | null {
  try {
    const start = content.indexOf('{');
    const end = content.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    const raw = JSON.parse(content.slice(start, end + 1)) as Record<string, unknown>;
    const intent = String(raw.intent || 'other');
    if (!ALLOWED.has(intent)) return null;
    const day = raw.day_offset === null || raw.day_offset === undefined ? null : Number(raw.day_offset);
    const slot = raw.slot === 'morning' || raw.slot === 'afternoon' || raw.slot === 'evening' ? raw.slot : null;
    return {
      intent: intent as LlmIntent,
      day_offset: day !== null && Number.isFinite(day) && day >= 0 && day <= 7 ? Math.round(day) : null,
      slot,
      confidence: Math.max(0, Math.min(1, Number(raw.confidence ?? 0.5))),
    };
  } catch {
    return null;
  }
}

export function llmCostUsd(tokensIn: number, tokensOut: number): number {
  return (tokensIn / 1_000_000) * config.llmInputUsdPerM + (tokensOut / 1_000_000) * config.llmOutputUsdPerM;
}

/**
 * Optional LLM intent fallback via Groq's OpenAI-compatible API.
 * The agent remains fully deterministic when no key is configured or the call fails.
 */
export async function classifyWithLlm(input: LlmInput, opts: { fetchImpl?: typeof fetch; apiKey?: string; model?: string } = {}): Promise<LlmCallResult> {
  const apiKey = opts.apiKey ?? config.groqApiKey;
  const model = opts.model ?? config.groqModel;
  const base: LlmCallResult = { classification: null, called: false, tokensIn: 0, tokensOut: 0, costUsd: 0, model, latencyMs: 0 };
  if (!apiKey) return base;

  const messages = buildLlmPrompt(input);
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await (opts.fetchImpl || fetch)('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0,
        max_tokens: 120,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => null)) as
      | {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { message?: string };
        }
      | null;
    if (!res.ok || !json?.choices?.[0]?.message?.content) {
      const error = json?.error?.message ? String(json.error.message).slice(0, 140) : `HTTP ${res.status}`;
      logger.warn('llm.failed', { model, status: res.status, error });
      return { ...base, called: true, latencyMs: Date.now() - started, error };
    }
    const tokensIn = Number(json.usage?.prompt_tokens || 0);
    const tokensOut = Number(json.usage?.completion_tokens || 0);
    const classification = parseLlmClassification(json.choices[0].message.content || '');
    const latencyMs = Date.now() - started;
    logger.info('llm.called', { model, tokensIn, tokensOut, latencyMs, intent: classification?.intent || null });
    return {
      classification,
      called: true,
      tokensIn,
      tokensOut,
      costUsd: llmCostUsd(tokensIn, tokensOut),
      model,
      latencyMs,
    };
  } catch (err) {
    const error = err instanceof Error ? err.name : 'unknown';
    logger.warn('llm.failed', { model, error });
    return { ...base, called: true, latencyMs: Date.now() - started, error };
  } finally {
    clearTimeout(timer);
  }
}
