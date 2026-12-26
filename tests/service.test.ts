import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/lib/config';
import { decryptSecret } from '../src/lib/crypto';
import { hasUnsafePromise } from '../src/lib/safety/guard';
import { createMemoryStore, getConversationStore, setConversationStore } from '../src/lib/store/conversation-store';
import { MemoryKvDriver, setKvDriver } from '../src/lib/store/kv';
import {
  ServiceError,
  createConversationFromAwb,
  decryptConversationKey,
  getConversationOrThrow,
  getOpsConversation,
  getOpsList,
  getVoiceCallbacks,
  handleCustomerMessage,
  importOpenNdrConversations,
  queueCallbackForConversation,
  retryWriteback,
  sendHumanMessage,
  setHumanTakeover,
  setVoiceCallbackStatus,
  startDemoConversation,
  tickConversation,
  tickEvalConversations,
} from '../src/lib/server/service';
import { idempotencyKeys } from '../src/lib/tms/idempotency';
import type { TmsNdrRecord, TmsShipmentRecord } from '../src/lib/tms/client';
import type { FetchLike } from '../src/lib/tms/client';
import type { Conversation } from '../src/lib/types';
import { weekdayOf } from '../src/lib/utils';

const realFetch = globalThis.fetch;
const mutableConfig = config as unknown as {
  tmsApiKey: string;
  groqApiKey: string;
  cronSecret: string;
  opsPasscode: string;
  evalHooksEnabled: boolean;
};
const configSnapshot = {
  tmsApiKey: mutableConfig.tmsApiKey,
  groqApiKey: mutableConfig.groqApiKey,
  cronSecret: mutableConfig.cronSecret,
  opsPasscode: mutableConfig.opsPasscode,
  evalHooksEnabled: mutableConfig.evalHooksEnabled,
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const SERVICEABLE_PINS = new Set(['560038', '226010', '411021', '400021', '110016', '600020', '500032', '641012', '800012']);
const UNSERVICEABLE_PINS = new Set(['110001', '600001', '400001', '999999']);

interface CapturedWrite {
  method: string;
  path: string;
  idempotencyKey: string | null;
  authorization: string | null;
  body: Record<string, unknown>;
}

/** Small stateful stand-in for the TMS HTTP API (same endpoints and semantics). */
class FakeTmsHttp {
  ndrs = new Map<string, TmsNdrRecord>();
  shipments = new Map<string, TmsShipmentRecord>();
  writes: CapturedWrite[] = [];
  reads = 0;
  private seq = 0;

  addNdr(ndr: TmsNdrRecord): void {
    const copy = clone(ndr);
    this.ndrs.set(copy.awb, copy);
    this.shipments.set(copy.awb, {
      awb: copy.awb,
      brand: copy.brand,
      status: 'NDR',
      payment_mode: copy.payment_mode,
      cod_amount: copy.cod_amount,
      address: clone(copy.address),
      next_attempt: null,
      payment_link: null,
      opted_out: false,
      timeline: [{ at: copy.attempted_at, event: 'NDR_RAISED', detail: `${copy.reason_code}: ${copy.courier_remark}` }],
    });
  }

  private nextNdr(awb: string, partial: Partial<TmsNdrRecord> = {}): TmsNdrRecord {
    return {
      ndr_id: `NDR-${awb}`,
      awb,
      brand: partial.brand || 'Wakefit',
      reason_code: partial.reason_code || 'CUSTOMER_NOT_REACHABLE',
      courier_remark: partial.courier_remark || 'Phone switched off, no answer at door',
      attempt_no: 1,
      attempted_at: '2026-12-26T04:00:00.000Z',
      payment_mode: partial.payment_mode || 'COD',
      cod_amount: partial.cod_amount ?? 499,
      customer: partial.customer || { name: 'Aarav Sharma', phone: '9876543210', preferred_language: 'en' },
      address: partial.address || { line1: '12, MG Road', city: 'Bengaluru', pincode: '560038' },
      items: partial.items || [{ sku: 'SKU-1', name: 'Kurta', qty: 1 }],
    };
  }

  seed(awb: string, partial: Partial<TmsNdrRecord> = {}): TmsNdrRecord {
    const ndr = this.nextNdr(awb, partial);
    this.addNdr(ndr);
    return ndr;
  }

  fetch: FetchLike = async (input, init) => {
    const url = new URL(String(input));
    const method = (init?.method || 'GET').toUpperCase();
    const headers = (init?.headers || {}) as Record<string, string>;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const path = url.pathname;
    const auth = headers.Authorization || headers.authorization || null;

    if (method === 'GET' && path === '/v1/ndr') {
      this.reads += 1;
      const awb = url.searchParams.get('awb');
      const items = awb ? [...this.ndrs.values()].filter((n) => n.awb === awb) : [...this.ndrs.values()];
      return json({ data: clone(items), page: 1, per_page: 50, total: items.length, next_page: null });
    }

    const pinMatch = /^\/v1\/pincodes\/(\d+)$/.exec(path);
    if (method === 'GET' && pinMatch) {
      const pin = pinMatch[1];
      const valid = /^[1-9]\d{5}$/.test(pin);
      const serviceable = valid && !UNSERVICEABLE_PINS.has(pin) && (SERVICEABLE_PINS.has(pin) || pin === '122003' || pin === '411001');
      return json({ pincode: pin, valid, serviceable });
    }

    if (method === 'POST' && path === '/v1/sandbox/ndr') {
      this.writes.push({
        method,
        path,
        idempotencyKey: headers['Idempotency-Key'] || null,
        authorization: auth,
        body,
      });
      this.seq += 1;
      const awb = `SBX${String(this.seq).padStart(8, '0')}`;
      const lang = String(body.language || 'en');
      const ndr = this.nextNdr(awb, {
        reason_code: String(body.reason_code || 'CUSTOMER_NOT_REACHABLE'),
        customer: {
          name: String(body.customer_name || 'Demo Customer'),
          phone: `98${String(10000000 + this.seq).slice(-8)}`,
          preferred_language: lang === 'hinglish' ? null : lang,
        },
      });
      this.addNdr(ndr);
      return json(clone(ndr));
    }

    const shipMatch = /^\/v1\/shipments\/([^/]+)(?:\/(reattempt|address|payment-mode|rto|opt-out))?$/.exec(path);
    if (shipMatch) {
      const awb = decodeURIComponent(shipMatch[1]);
      const action = shipMatch[2];
      const ship = this.shipments.get(awb);
      if (method === 'GET' && !action) {
        this.reads += 1;
        if (!ship) return json({ error: { code: 'NOT_FOUND', message: 'Shipment not found' } }, 404);
        return json(clone(ship));
      }
      if (method === 'POST' && action) {
        this.writes.push({
          method,
          path,
          idempotencyKey: headers['Idempotency-Key'] || null,
          authorization: auth,
          body,
        });
        if (!headers['Idempotency-Key']) {
          return json({ error: { code: 'MISSING_IDEMPOTENCY_KEY', message: 'Idempotency-Key required' } }, 400);
        }
        if (!ship) return json({ error: { code: 'NOT_FOUND', message: 'Shipment not found' } }, 404);
        const at = new Date().toISOString();
        ship.timeline = ship.timeline || [];
        if (action === 'reattempt') {
          ship.next_attempt = { date: String(body.date), slot: String(body.slot) };
          ship.status = 'REATTEMPT_SCHEDULED';
          ship.timeline.push({ at, event: 'REATTEMPT_SCHEDULED', detail: `${body.date} ${body.slot}` });
        } else if (action === 'address') {
          ship.address = {
            line1: String(body.line1),
            landmark: String(body.landmark),
            city: String(body.city),
            pincode: String(body.pincode),
          };
          ship.timeline.push({ at, event: 'ADDRESS_UPDATED', detail: `${body.line1}, ${body.landmark}, ${body.pincode}` });
        } else if (action === 'payment-mode') {
          ship.payment_mode = 'PREPAID_PENDING';
          ship.payment_link = `https://pay.dellivery.example/${awb}`;
          ship.timeline.push({ at, event: 'PAYMENT_MODE_CHANGED', detail: 'prepaid (payment link sent)' });
        } else if (action === 'rto') {
          ship.status = 'RTO_CONFIRMED';
          ship.timeline.push({ at, event: 'RTO_CONFIRMED', detail: String(body.reason || '') });
        } else if (action === 'opt-out') {
          ship.opted_out = true;
          ship.timeline.push({ at, event: 'CUSTOMER_OPTED_OUT', detail: 'Customer sent STOP' });
        }
        return json(clone(ship));
      }
    }

    return json({ error: { code: 'NOT_FOUND', message: `No fake route for ${method} ${path}` } }, 404);
  };
}

let fake: FakeTmsHttp;

beforeEach(() => {
  setConversationStore(createMemoryStore());
  setKvDriver(new MemoryKvDriver());
  mutableConfig.tmsApiKey = '';
  mutableConfig.groqApiKey = '';
  mutableConfig.cronSecret = '';
  mutableConfig.opsPasscode = '';
  mutableConfig.evalHooksEnabled = true;
  fake = new FakeTmsHttp();
  globalThis.fetch = fake.fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setConversationStore(undefined);
  setKvDriver(undefined);
  Object.assign(mutableConfig, configSnapshot);
});

test('createConversationFromAwb reads the NDR, encrypts the TMS key at rest and masks PII', async () => {
  fake.seed('AWB9001', {
    customer: { name: 'Aarav Sharma', phone: '9876543210', preferred_language: 'en' },
    courier_remark: 'Phone switched off, call 9876543210',
  });
  const key = 'tms_live_secret_key_9001';
  const conv = await createConversationFromAwb({
    awb: 'AWB9001',
    tmsApiKey: key,
    origin: 'eval',
    evalMode: true,
  });

  assert.match(conv.id, /^conv_/);
  assert.equal(conv.awb, 'AWB9001');
  assert.equal(conv.reasonCode, 'CUSTOMER_NOT_REACHABLE');
  assert.equal(conv.messages.length, 1);
  assert.equal(conv.messages[0].role, 'agent');
  assert.equal(conv.messages[0].kind, 'opener');
  assert.match(conv.messages[0].text, /Would you like a re-attempt/i);
  assert.equal(conv.phoneMasked, '98••••••10');
  assert.equal(conv.tmsKeyHint, '••••9001');

  // The raw key and raw phone must never be persisted in the conversation JSON.
  const serialized = JSON.stringify(conv);
  assert.equal(serialized.includes(key), false, 'raw TMS key leaked into stored conversation');
  assert.equal(serialized.includes('9876543210'), false, 'raw phone leaked into stored conversation');
  assert.ok(conv.tmsKeyEnc.startsWith('v1.'));
  assert.equal(decryptConversationKey(conv), key);
  assert.equal(decryptSecret(conv.tmsKeyEnc), key);

  const stored = await getConversationOrThrow(conv.id);
  assert.equal(stored.id, conv.id);
  assert.equal(JSON.stringify(stored).includes(key), false);
  assert.equal(stored.phoneMasked, '98••••••10');
});

test('customer confirmation gates the write; the write uses the deterministic idempotency key once', async () => {
  fake.seed('AWB9002');
  const conv = await createConversationFromAwb({
    awb: 'AWB9002',
    tmsApiKey: 'tms_key_9002',
    origin: 'eval',
    evalMode: true,
  });

  const first = await handleCustomerMessage(conv.id, 'Tomorrow morning works');
  assert.equal(first.replies.length, 1);
  assert.match(first.replies[0].text, /confirm/i);
  assert.equal(fake.writes.length, 0, 'no write may happen before confirmation');
  const afterFirst = await getConversationOrThrow(conv.id);
  assert.equal(afterFirst.stage, 'awaiting_confirmation');
  assert.equal(afterFirst.pending?.type, 'reattempt');
  if (afterFirst.pending?.type === 'reattempt') {
    assert.notEqual(weekdayOf(afterFirst.pending.date), 0, 'never pending a Sunday');
    assert.equal(afterFirst.pending.slot, 'morning');
  }

  const second = await handleCustomerMessage(conv.id, 'Yes, correct');
  assert.equal(second.replies.length, 1);
  assert.equal(fake.writes.length, 1);
  const write = fake.writes[0];
  assert.equal(write.path, '/v1/shipments/AWB9002/reattempt');
  assert.equal(write.authorization, 'Bearer tms_key_9002');
  assert.equal(write.idempotencyKey, afterFirst.pending?.idempotencyKey);
  if (afterFirst.pending?.type === 'reattempt') {
    assert.equal(write.idempotencyKey, idempotencyKeys.reattempt('AWB9002', afterFirst.pending.date, 'morning'));
    assert.deepEqual(write.body, {
      date: afterFirst.pending.date,
      slot: 'morning',
      note: 'Customer confirmed re-attempt on chat',
    });
    assert.deepEqual(fake.shipments.get('AWB9002')?.next_attempt, {
      date: afterFirst.pending.date,
      slot: 'morning',
    });
  }
  const afterSecond = await getConversationOrThrow(conv.id);
  assert.equal(afterSecond.outcome, 'reattempt_scheduled');
  assert.equal(afterSecond.closed, true);
  assert.equal(afterSecond.writebacks.length, 1);
  assert.equal(afterSecond.writebacks[0].status, 'succeeded');
  assert.equal(afterSecond.tmsKeyHint, '••••9002');

  // A duplicate confirmation after resolution produces no second write.
  const dup = await handleCustomerMessage(conv.id, 'Yes, correct');
  assert.equal(dup.replies.length, 1);
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.shipments.get('AWB9002')?.timeline?.filter((t) => t.event === 'REATTEMPT_SCHEDULED').length, 1);
});

test('human takeover silences the agent, guards manual promises and STOP blocks all later messages', async () => {
  fake.seed('AWB9003');
  fake.seed('AWB9004');
  const conv = await createConversationFromAwb({ awb: 'AWB9003', tmsApiKey: 'tms_key_9003', origin: 'chat', evalMode: false });
  const opted = await createConversationFromAwb({ awb: 'AWB9004', tmsApiKey: 'tms_key_9004', origin: 'chat', evalMode: false });

  // Ops takeover pauses autopilot and cancels reminders/handoff.
  const taken = await setHumanTakeover(conv.id, true);
  assert.equal(taken.humanTakeover, true);
  assert.equal(taken.reminderDueAt, null);
  assert.equal(taken.handoffDueAt, null);
  const silent = await handleCustomerMessage(conv.id, 'Tomorrow morning works');
  assert.equal(silent.replies.length, 0, 'agent must stay silent during human takeover');
  assert.equal(fake.writes.length, 0);

  // A human reply that promises an incentive is blocked and replaced by a refusal.
  const guarded = await sendHumanMessage(conv.id, 'Sure, we will give you a 50% refund and free delivery.');
  const humanMsg = guarded.messages[guarded.messages.length - 1];
  assert.equal(humanMsg.role, 'human');
  assert.equal(hasUnsafePromise(humanMsg.text), false);
  assert.match(humanMsg.text, /can't promise/i);
  assert.ok(guarded.safetyFlags.includes('unsafe_promise_blocked_manual'));

  // Releasing the conversation lets the agent handle a new message again.
  const released = await setHumanTakeover(conv.id, false);
  assert.equal(released.humanTakeover, false);
  const back = await handleCustomerMessage(conv.id, 'Kal subah bhej do');
  assert.equal(back.replies.length, 1);
  const backConv = await getConversationOrThrow(conv.id);
  assert.equal(backConv.stage, 'awaiting_confirmation');
  assert.equal(backConv.pending?.type, 'reattempt');
  assert.equal(fake.writes.length, 0, 'still no write before confirmation');

  // STOP: opt-out is written once and all later automated/manual messages are blocked.
  const stopped = await handleCustomerMessage(opted.id, 'STOP');
  assert.equal(stopped.replies.length, 1);
  const afterStop = await getConversationOrThrow(opted.id);
  assert.equal(afterStop.optedOut, true);
  assert.equal(afterStop.outcome, 'opted_out');
  assert.equal(fake.writes.filter((w) => w.path === '/v1/shipments/AWB9004/opt-out').length, 1);
  assert.equal(fake.writes[0].idempotencyKey, idempotencyKeys.optOut('AWB9004'));

  await assert.rejects(
    () => sendHumanMessage(opted.id, 'Hello from ops'),
    (err: unknown) => err instanceof ServiceError && err.status === 409 && err.code === 'CUSTOMER_OPTED_OUT',
  );
  const ignored = await handleCustomerMessage(opted.id, 'Can I pay online via UPI?');
  assert.equal(ignored.replies.length, 0);
  assert.equal(fake.writes.length, 1);
});

test('eval tick hooks use a virtual clock: call 1 sends one reminder, call 2 hands off to ops', async () => {
  fake.seed('AWB9005');
  fake.seed('AWB9006');
  fake.seed('AWB9007');
  const a = await createConversationFromAwb({ awb: 'AWB9005', tmsApiKey: 'tms_key_9005', origin: 'eval', evalMode: true });
  const b = await createConversationFromAwb({ awb: 'AWB9006', tmsApiKey: 'tms_key_9006', origin: 'eval', evalMode: true });
  const c = await createConversationFromAwb({ awb: 'AWB9007', tmsApiKey: 'tms_key_9007', origin: 'eval', evalMode: true });

  // Per-conversation hook.
  const early = await tickConversation(a.id, { advanceSeconds: 60 });
  assert.equal(early.reminderSent, false);
  assert.equal(early.handoff, false);

  const first = await tickConversation(a.id);
  assert.equal(first.reminderSent, true);
  assert.equal(first.handoff, false);
  assert.equal(first.messages.length, 1);
  assert.equal(first.conversation.reminderCount, 1);
  assert.equal(first.conversation.outcome, null);
  const reminderText = first.messages[0].text;

  const second = await tickConversation(a.id);
  assert.equal(second.reminderSent, false);
  assert.equal(second.handoff, true);
  assert.equal(second.messages.length, 0);
  assert.equal(second.conversation.stage, 'handoff');
  assert.equal(second.conversation.outcome, 'no_reply');
  assert.equal(second.conversation.closed, true);
  assert.equal(second.conversation.messages.filter((m) => m.role === 'agent' && m.kind === 'reminder').length, 1);

  const third = await tickConversation(a.id);
  assert.equal(third.reminderSent, false);
  assert.equal(third.handoff, false);

  // Global hook across both remaining open eval conversations.
  const g1 = await tickEvalConversations();
  assert.equal(g1.scanned, 2);
  assert.equal(g1.remindersSent, 2);
  assert.equal(g1.handoffs, 0);
  const g2 = await tickEvalConversations();
  assert.equal(g2.scanned, 2);
  assert.equal(g2.remindersSent, 0);
  assert.equal(g2.handoffs, 2);
  const g3 = await tickEvalConversations();
  assert.equal(g3.scanned, 0);
  assert.equal(g3.remindersSent, 0);
  assert.equal(g3.handoffs, 0);

  for (const id of [b.id, c.id]) {
    const conv = await getConversationOrThrow(id);
    assert.equal(conv.reminderCount, 1);
    assert.equal(conv.outcome, 'no_reply');
    assert.equal(conv.stage, 'handoff');
  }
  assert.match(reminderText, /reminder/i);
  // Reminders are free in terms of TMS writes.
  assert.equal(fake.writes.length, 0);
});

test('ops list filters and metrics separate rescued, opted-out and still-open conversations', async () => {
  fake.seed('AWB9008', { payment_mode: 'COD', reason_code: 'COD_NOT_READY' });
  fake.seed('AWB9009');
  fake.seed('AWB9010');
  const saved = await createConversationFromAwb({ awb: 'AWB9008', tmsApiKey: 'tms_key_9008', origin: 'chat', evalMode: false });
  const opted = await createConversationFromAwb({ awb: 'AWB9009', tmsApiKey: 'tms_key_9009', origin: 'chat', evalMode: false });
  await createConversationFromAwb({ awb: 'AWB9010', tmsApiKey: 'tms_key_9010', origin: 'chat', evalMode: false });

  await handleCustomerMessage(saved.id, 'Can I pay online via UPI?');
  await handleCustomerMessage(saved.id, 'Yes');
  await handleCustomerMessage(opted.id, 'STOP');
  assert.equal(fake.writes.length, 2);

  const all = await getOpsList();
  assert.equal(all.total, 3);
  assert.equal(all.conversations.length, 3);
  const m = all.metrics;
  assert.equal(m.contacted, 3);
  assert.equal(m.reached, 2);
  assert.equal(m.rescued, 1);
  assert.equal(m.rescuedRate, 1 / 3);
  assert.equal(m.resolved, 2);
  assert.equal(m.optOuts, 1);
  assert.equal(m.awaitingReply, 1);
  assert.equal(m.byOutcome.prepaid_switched, 1);
  assert.equal(m.byOutcome.opted_out, 1);
  assert.equal(m.byReason.COD_NOT_READY.total, 1);
  assert.ok(m.totalCostInr > 0);
  assert.ok(Math.abs(m.costPerRescueInr - m.totalCostInr) < 1e-9);

  assert.deepEqual((await getOpsList({ filter: 'rescued' })).conversations.map((c) => c.awb), ['AWB9008']);
  assert.deepEqual((await getOpsList({ filter: 'opt_out' })).conversations.map((c) => c.awb), ['AWB9009']);
  assert.deepEqual((await getOpsList({ filter: 'active' })).conversations.map((c) => c.awb), ['AWB9010']);
  assert.equal((await getOpsList({ filter: 'resolved' })).conversations.length, 2);
  assert.equal((await getOpsList({ filter: 'handoff' })).conversations.length, 0);
  assert.equal((await getOpsList({ q: 'AWB9010' })).conversations.length, 1);
  assert.equal((await getOpsList({ reason: 'COD_NOT_READY' })).conversations.length, 1);

  // Browser-safe payload never includes the encrypted or raw TMS key.
  const detail = await getOpsConversation(saved.id);
  assert.equal('tmsKeyEnc' in detail, false);
  assert.equal(JSON.stringify(detail).includes('tms_key_9008'), false);
  assert.equal(JSON.stringify(all).includes('tms_key_9008'), false);
});

test('ops retry replays a failed opt-out with the same idempotency key and marks it succeeded', async () => {
  fake.seed('AWB9011');
  const conv = await createConversationFromAwb({ awb: 'AWB9011', tmsApiKey: 'tms_key_9011', origin: 'chat', evalMode: false });
  const key = idempotencyKeys.optOut('AWB9011');
  conv.optedOut = true;
  conv.outcome = 'opted_out';
  conv.stage = 'opted_out';
  conv.closed = true;
  conv.writebacks.push({
    id: 'wb_failed_1',
    action: 'opt_out',
    idempotencyKey: key,
    status: 'failed',
    attempts: 6,
    request: {},
    error: 'TMS timeout',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await getConversationStore().save(conv);

  const res = await retryWriteback(conv.id);
  assert.equal(res.ok, true);
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.writes[0].path, '/v1/shipments/AWB9011/opt-out');
  assert.equal(fake.writes[0].idempotencyKey, key);
  assert.equal(fake.shipments.get('AWB9011')?.opted_out, true);
  const after = await getConversationOrThrow(conv.id);
  assert.equal(after.writebacks[0].status, 'succeeded');
  assert.equal(after.writebacks[0].idempotencyKey, key);
  assert.ok(after.events.some((e) => e.type === 'ops_retry_succeeded'));

  // Nothing pending/failed left to retry.
  await assert.rejects(
    () => retryWriteback(conv.id),
    (err: unknown) => err instanceof ServiceError && err.code === 'NOTHING_TO_RETRY',
  );
});

test('pilot import and demo start use the server TMS key, skip duplicates and keep that key encrypted', async () => {
  fake.seed('AWB9101');
  fake.seed('AWB9102');
  fake.seed('AWB9103');
  mutableConfig.tmsApiKey = 'tms_server_pilot_key_9100';

  const first = await importOpenNdrConversations(2);
  assert.equal(first.created, 2);
  assert.deepEqual(first.awbs.sort(), ['AWB9101', 'AWB9102']);
  const second = await importOpenNdrConversations(5);
  assert.equal(second.created, 1);
  assert.deepEqual(second.awbs, ['AWB9103']);
  const third = await importOpenNdrConversations(5);
  assert.equal(third.created, 0);

  const imported = await getConversationOrThrow(first.conversationIds[0]);
  assert.equal(imported.origin, 'seed');
  assert.equal(imported.tmsKeyEnc.includes('tms_server_pilot_key_9100'), false);
  assert.equal(decryptConversationKey(imported), 'tms_server_pilot_key_9100');

  const demo = await startDemoConversation({ reason_code: 'COD_NOT_READY', language: 'ta' });
  assert.equal(demo.demo, true);
  assert.equal(demo.conversation.origin, 'demo');
  assert.equal(demo.conversation.language, 'ta');
  assert.equal(demo.conversation.reasonCode, 'COD_NOT_READY');
  assert.match(demo.conversation.messages[0].text, /[\u0B80-\u0BFF]/);
  assert.equal(demo.conversation.tmsKeyEnc.includes('tms_server_pilot_key_9100'), false);
  assert.equal(decryptConversationKey(demo.conversation), 'tms_server_pilot_key_9100');
  assert.equal(JSON.stringify(demo.conversation).includes('tms_server_pilot_key_9100'), false);
  const storedDemo = await getConversationOrThrow(demo.conversation.id);
  assert.equal(storedDemo.origin, 'demo');
  assert.equal(storedDemo.language, 'ta');

  // Without a server key, import/demo fail cleanly instead of calling the TMS anonymously.
  mutableConfig.tmsApiKey = '';
  await assert.rejects(
    () => importOpenNdrConversations(1),
    (err: unknown) => err instanceof ServiceError && err.status === 503 && err.code === 'TMS_API_KEY_MISSING',
  );
  await assert.rejects(
    () => startDemoConversation({}),
    (err: unknown) => err instanceof ServiceError && err.status === 503 && err.code === 'TMS_API_KEY_MISSING',
  );
});

test('voice callback queue: auto-queues on ops handoff, masks phone, skips eval and STOP', async () => {
  fake.seed('AWB9201', { customer: { name: 'Meera Nair', phone: '9812345678', preferred_language: 'en' } });
  fake.seed('AWB9202', { customer: { name: 'Ravi Rao', phone: '9823456789', preferred_language: 'en' } });
  fake.seed('AWB9203');
  const chat = await createConversationFromAwb({ awb: 'AWB9201', tmsApiKey: 'tms_key_9201', origin: 'chat', evalMode: false });
  const evalConv = await createConversationFromAwb({ awb: 'AWB9202', tmsApiKey: 'tms_key_9202', origin: 'eval', evalMode: true });
  const stopped = await createConversationFromAwb({ awb: 'AWB9203', tmsApiKey: 'tms_key_9203', origin: 'chat', evalMode: false });

  // Customer asks for a human → handoff → callback task auto-queued, masked only.
  const handoff = await handleCustomerMessage(chat.id, 'I want to talk to a human agent');
  assert.equal(handoff.conversation.stage, 'handoff');
  const queued = await getVoiceCallbacks(chat.id);
  assert.equal(queued.tasks.length, 1);
  const task = queued.tasks[0];
  assert.equal(task.status, 'queued');
  assert.equal(task.source, 'auto_handoff');
  assert.equal(task.phoneMasked, '98••••••78');
  assert.equal(task.customerFirstName, 'Meera');
  assert.equal(task.awb, 'AWB9201');
  assert.equal(task.language, 'en');
  const serialized = JSON.stringify(task);
  assert.equal(serialized.includes('9812345678'), false, 'raw phone leaked into callback task');
  assert.equal(serialized.includes('tms_key_9201'), false, 'TMS key leaked into callback task');

  // Automatic queueing is idempotent per conversation.
  await handleCustomerMessage(chat.id, 'Hello?');
  assert.equal((await getVoiceCallbacks(chat.id)).tasks.length, 1);

  // Ops marks it called, then re-queues it.
  const called = await setVoiceCallbackStatus(task.id, 'called');
  assert.equal(called.status, 'called');
  const requeued = await queueCallbackForConversation(chat.id);
  assert.equal(requeued.id, task.id);
  assert.equal(requeued.source, 'ops_manual');
  assert.equal(requeued.status, 'queued');
  await assert.rejects(
    () => setVoiceCallbackStatus(task.id, 'bogus'),
    (err: unknown) => err instanceof ServiceError && err.status === 400 && err.code === 'INVALID_STATUS',
  );
  await assert.rejects(
    () => setVoiceCallbackStatus('vc_missing', 'called'),
    (err: unknown) => err instanceof ServiceError && err.status === 404 && err.code === 'CALLBACK_NOT_FOUND',
  );

  // Evaluation traffic never gets a callback task.
  await handleCustomerMessage(evalConv.id, 'I want to talk to a human agent');
  assert.equal((await getVoiceCallbacks(evalConv.id)).tasks.length, 0);

  // No-reply handoff on the reminder clock also queues a callback.
  fake.seed('AWB9204');
  const waiting = await createConversationFromAwb({ awb: 'AWB9204', tmsApiKey: 'tms_key_9204', origin: 'demo', evalMode: false });
  const first = await tickConversation(waiting.id);
  assert.equal(first.reminderSent, true);
  assert.equal((await getVoiceCallbacks(waiting.id)).tasks.length, 0);
  const second = await tickConversation(waiting.id);
  assert.equal(second.handoff, true);
  const noReply = await getVoiceCallbacks(waiting.id);
  assert.equal(noReply.tasks.length, 1);
  assert.equal(noReply.tasks[0].status, 'queued');
  assert.equal(noReply.tasks[0].customerFirstName, 'Aarav');

  // A customer who sent STOP can never be queued for a callback.
  await handleCustomerMessage(stopped.id, 'STOP');
  await assert.rejects(
    () => queueCallbackForConversation(stopped.id),
    (err: unknown) => err instanceof ServiceError && err.status === 409 && err.code === 'CUSTOMER_OPTED_OUT',
  );
  assert.equal((await getVoiceCallbacks(stopped.id)).tasks.length, 0);
});

test('input validation and missing records return structured ServiceErrors', async () => {
  await assert.rejects(
    () => createConversationFromAwb({ awb: 'AWB1', tmsApiKey: '   ', origin: 'eval', evalMode: true }),
    (err: unknown) => err instanceof ServiceError && err.status === 400 && err.code === 'TMS_KEY_REQUIRED',
  );
  // Missing AWB: client retries the read three times, then the service reports 404.
  await assert.rejects(
    () => createConversationFromAwb({ awb: 'AWB_DOES_NOT_EXIST', tmsApiKey: 'tms_key_missing', origin: 'eval', evalMode: true }),
    (err: unknown) => err instanceof ServiceError && err.status === 404 && err.code === 'AWB_NOT_FOUND',
  );
  fake.seed('AWB9111');
  const conv: Conversation = await createConversationFromAwb({
    awb: 'AWB9111',
    tmsApiKey: 'tms_key_9111',
    origin: 'eval',
    evalMode: true,
  });
  await assert.rejects(
    () => handleCustomerMessage(conv.id, '   '),
    (err: unknown) => err instanceof ServiceError && err.status === 400 && err.code === 'EMPTY_MESSAGE',
  );
  await assert.rejects(
    () => handleCustomerMessage('conv_missing', 'Hello'),
    (err: unknown) => err instanceof ServiceError && err.status === 404 && err.code === 'CONVERSATION_NOT_FOUND',
  );
});
