import type { NextRequest } from 'next/server';
import { getConversationOrThrow, importOpenNdrConversations } from '@/lib/server/service';
import { errorResponse, json, readJson } from '@/lib/server/http';
import { logger } from '@/lib/logger';
import { getConversationStore } from '@/lib/store/conversation-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Optional TMS webhook receiver. The sandbox webhook can drop events, so the product
 * never depends on it — it is an accelerator. Supported events: ndr.created / ndr.updated.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson<Record<string, unknown>>(req);
    const event = String(body.event || body.type || '').toLowerCase();
    const awb = String(body.awb || (body.data as Record<string, unknown> | undefined)?.awb || '').trim();
    logger.info('webhook.tms_received', { event, awb: awb || null });
    if (event === 'ping' || event === 'test') return json({ ok: true, ignored: true });

    if (awb) {
      const all = await getConversationStore().list();
      const existing = all.find((c) => c.awb === awb);
      if (existing) {
        const conv = await getConversationOrThrow(existing.id);
        conv.events.push({
          id: `evt_${Date.now().toString(36)}`,
          at: new Date().toISOString(),
          type: 'tms_webhook',
          title: `TMS webhook: ${event || 'update'}`,
          detail: awb,
          tone: 'neutral',
        });
        conv.updatedAt = new Date().toISOString();
        await getConversationStore().save(conv);
        return json({ ok: true, matched: conv.id });
      }
    }
    if (event.includes('ndr')) {
      const res = await importOpenNdrConversations(5);
      return json({ ok: true, imported: res.created });
    }
    return json({ ok: true, ignored: true });
  } catch (err) {
    return errorResponse(err);
  }
}
