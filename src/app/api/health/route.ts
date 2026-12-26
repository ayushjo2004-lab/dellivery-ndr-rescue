import { config } from '@/lib/config';
import { getConversationStore } from '@/lib/store/conversation-store';
import { errorResponse, json } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return json({
      ok: true,
      service: 'dellivery-ndr-rescue',
      version: '1.0.0',
      time: new Date().toISOString(),
      eval_hooks_enabled: config.evalHooksEnabled,
      store: getConversationStore().kind,
      llm_fallback: Boolean(config.groqApiKey),
      tms_base_url: config.tmsBaseUrl,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
