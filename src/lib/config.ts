const DEFAULT_TMS_BASE_URL = 'https://d2fx6o52qv8n2b.cloudfront.net';

export const config = {
  tmsBaseUrl: (process.env.TMS_BASE_URL || DEFAULT_TMS_BASE_URL).replace(/\/+$/, ''),
  tmsApiKey: process.env.TMS_API_KEY || '',
  evalHooksEnabled:
    process.env.EVAL_HOOKS_ENABLED === 'true' ||
    (process.env.EVAL_HOOKS_ENABLED === undefined && process.env.NODE_ENV !== 'production'),
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  llmInputUsdPerM: Number(process.env.LLM_INPUT_USD_PER_M || 0.15),
  llmOutputUsdPerM: Number(process.env.LLM_OUTPUT_USD_PER_M || 0.75),
  usdToInr: Number(process.env.USD_TO_INR || 88),
  // Planning estimate for one outbound WhatsApp utility message (INR). Overridable.
  messagingCostPerMessageInr: Number(process.env.MESSAGING_COST_PER_MESSAGE_INR ?? 0.12),
  appSecret: process.env.APP_SECRET || 'dev-only-secret-change-me-in-production-32b',
  cronSecret: process.env.CRON_SECRET || '',
  reminderDelayMinutes: Number(process.env.REMINDER_DELAY_MINUTES || 30),
  handoffDelayMinutes: Number(process.env.HANDOFF_DELAY_MINUTES || 30),
  opsPasscode: process.env.OPS_PASSCODE || '',
  // Optional dry-run voice callback webhook (bonus). Leave blank to use the in-console queue only.
  voiceProviderUrl: process.env.VOICE_PROVIDER_URL || '',
  appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  tmsTimeoutMs: Number(process.env.TMS_TIMEOUT_MS || 7000),
  tmsMaxAttempts: Number(process.env.TMS_MAX_ATTEMPTS || 8),
  tmsRateLimitPerMinute: Number(process.env.TMS_RATE_LIMIT_PER_MINUTE || 30),
} as const;

export function tmsBaseUrl(): string {
  return config.tmsBaseUrl;
}

export function isVercel(): boolean {
  return Boolean(process.env.VERCEL);
}

export const PILOT_BRAND_CONFIGS: Record<string, { tone: 'warm' | 'concise' | 'playful' | 'premium' }> = {
  Wakefit: { tone: 'warm' },
  Plum: { tone: 'warm' },
  boAt: { tone: 'playful' },
  'Sugar Cosmetics': { tone: 'playful' },
  Mamaearth: { tone: 'warm' },
  Bewakoof: { tone: 'playful' },
  'Lenskart Lite': { tone: 'concise' },
  'Bombay Shaving Co': { tone: 'premium' },
  Snitch: { tone: 'concise' },
  'The Souled Store': { tone: 'playful' },
};
