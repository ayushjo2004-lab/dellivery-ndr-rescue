import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConversationEngine,
  buildConversationFromNdr,
  type NdrLike,
} from '../src/lib/agent/engine';
import { MemoryTms, makeNdr } from '../src/lib/eval/mock-tms';
import { hasUnsafePromise } from '../src/lib/safety/guard';
import { TmsError } from '../src/lib/tms/errors';
import { idempotencyKeys } from '../src/lib/tms/idempotency';
import type { TmsPort } from '../src/lib/tms/client';
import type { Conversation, Language, ReasonCode } from '../src/lib/types';

const START = new Date('2026-12-14T04:00:00.000Z'); // Monday 14 Dec 2026, 09:30 IST

function setup(opts: {
  awb?: string;
  reason?: ReasonCode;
  language?: Language;
  brand?: string;
  tms?: MemoryTms;
  start?: Date;
} = {}) {
  const state = { now: new Date((opts.start || START).getTime()) };
  const now = () => state.now;
  const tms = opts.tms || new MemoryTms({ now });
  const awb = opts.awb || 'AWB000000001';
  const language = opts.language || 'en';
  const ndr = makeNdr({
    awb,
    brand: opts.brand || 'Wakefit',
    reason_code: opts.reason || 'CUSTOMER_NOT_REACHABLE',
    customer: {
      name: 'Aarav Sharma',
      phone: '9876543210',
      preferred_language: language === 'hinglish' ? null : language,
    },
    address: { line1: '12, MG Road', city: 'Bengaluru', pincode: '560038' },
  });
  if (!(tms instanceof MemoryTms) || !tms.shipments.has(awb)) tms.addNdr(ndr);
  const conv = buildConversationFromNdr({
    ndr: ndr as unknown as NdrLike,
    tmsKeyEnc: 'test-enc',
    tmsKeyHint: 'test',
    tmsBaseUrl: 'memory://test',
    origin: 'eval',
    evalMode: true,
    now: new Date(now().getTime()),
    reminderDelayMinutes: 30,
    languageOverride: language,
  });
  const engine = new ConversationEngine({
    tms,
    now,
    reminderDelayMinutes: 30,
    handoffDelayMinutes: 30,
    llm: { enabled: false },
  });
  const advanceMs = (ms: number) => {
    state.now = new Date(state.now.getTime() + ms);
    return new Date(state.now.getTime());
  };
  const advanceMin = (m: number) => advanceMs(m * 60_000);
  return { engine, tms, conv, advanceMs, advanceMin };
}

/** Variant that accepts an externally-created MemoryTms (its clock stays the test's). */
function setupWithTms(tms: MemoryTms, opts: { now?: () => Date } = {}) {
  const awb = 'AWB000000001';
  const ndr = makeNdr({ awb });
  tms.addNdr(ndr);
  const conv = buildConversationFromNdr({
    ndr: ndr as unknown as NdrLike,
    tmsKeyEnc: 'test-enc',
    tmsKeyHint: 'test',
    tmsBaseUrl: 'memory://test',
    origin: 'eval',
    evalMode: true,
    now: new Date(START.getTime()),
    reminderDelayMinutes: 30,
  });
  const engine = new ConversationEngine({
    tms,
    now: opts.now || (() => new Date(START.getTime())),
    reminderDelayMinutes: 30,
    handoffDelayMinutes: 30,
    llm: { enabled: false },
  });
  return { engine, tms, conv };
}

test('confirmation is required before any TMS write, then a re-attempt is booked exactly once', async () => {
  const { engine, tms, conv, advanceMin } = setup();
  assert.equal(conv.messages[0]?.role, 'agent');
  assert.equal(conv.messages[0]?.kind, 'opener');

  advanceMin(1);
  const ask = await engine.handleCustomerMessage(conv, 'Tomorrow morning works');
  assert.match(ask.replies[0].text, /confirm/i);
  assert.equal(conv.stage, 'awaiting_confirmation');
  assert.equal(conv.pending?.type, 'reattempt');
  assert.equal(conv.pending?.type === 'reattempt' ? conv.pending.date : '', '2026-12-15');
  assert.equal(conv.pending?.type === 'reattempt' ? conv.pending.slot : '', 'morning');
  assert.equal(tms.stats.writesApplied, 0, 'no write before confirmation');
  assert.equal(conv.writebacks.length, 0);

  advanceMin(1);
  const done = await engine.handleCustomerMessage(conv, 'Yes, correct');
  assert.equal(conv.outcome, 'reattempt_scheduled');
  assert.equal(conv.stage, 'resolved');
  assert.equal(conv.closed, true);
  assert.equal(conv.pending, null);
  assert.equal(tms.stats.writesApplied, 1);
  assert.equal(tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED'), 1);
  assert.deepEqual(tms.shipment(conv.awb).next_attempt, { date: '2026-12-15', slot: 'morning' });
  assert.equal(conv.writebacks.length, 1);
  assert.equal(conv.writebacks[0].status, 'succeeded');
  assert.equal(conv.writebacks[0].idempotencyKey, idempotencyKeys.reattempt(conv.awb, '2026-12-15', 'morning'));
  assert.ok(done.replies.length >= 1);
  assert.match(done.replies[done.replies.length - 1].text, /Done/i);

  // Duplicate confirmations must never write again.
  advanceMin(1);
  const dup = await engine.handleCustomerMessage(conv, 'Yes, correct');
  assert.match(dup.replies[0].text, /already confirmed/i);
  assert.equal(tms.stats.writesApplied, 1);
  assert.equal(tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED'), 1);
  assert.equal(conv.writebacks.length, 1);
});

test('changing the slot before confirmation discards the old intent and asks again', async () => {
  const { engine, tms, conv, advanceMin } = setup();
  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Tomorrow morning works');
  assert.equal(tms.stats.writesApplied, 0);
  const oldKey = conv.pending?.idempotencyKey;

  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Actually make it evening');
  assert.equal(conv.stage, 'awaiting_confirmation');
  assert.equal(conv.pending?.type, 'reattempt');
  assert.equal(conv.pending?.idempotencyKey !== oldKey, true);
  assert.equal(conv.pending?.type === 'reattempt' ? conv.pending.slot : '', 'evening');
  assert.equal(conv.pending?.type === 'reattempt' ? conv.pending.date : '', '2026-12-15');
  assert.equal(tms.stats.writesApplied, 0, 'changing slot must not write');

  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Haan sahi hai');
  assert.equal(conv.outcome, 'reattempt_scheduled');
  assert.deepEqual(tms.shipment(conv.awb).next_attempt, { date: '2026-12-15', slot: 'evening' });
  assert.equal(tms.stats.writesApplied, 1);
  assert.equal(tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED'), 1);
});

test('an ambiguous lost write response is verified via GET instead of double-writing', async () => {
  let now = new Date(START.getTime());
  const tms = new MemoryTms({ now: () => now, loseWriteResponseEvery: 1 });
  const { engine, conv } = setupWithTms(tms, { now: () => now });
  const advanceMin = (m: number) => (now = new Date(now.getTime() + m * 60_000));
  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Tomorrow morning works');
  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Yes, correct');

  assert.equal(conv.outcome, 'reattempt_scheduled');
  assert.equal(tms.stats.writesApplied, 1, 'only one write should ever be applied');
  assert.equal(tms.stats.lostResponses, 1);
  assert.equal(tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED'), 1);
  const wb = conv.writebacks[0];
  assert.equal(wb.status, 'succeeded');
  assert.equal(wb.verifiedAfterFailure, true);
  assert.equal(conv.pending, null);
  assert.equal(conv.tmsTimeline.filter((t) => t.event === 'REATTEMPT_SCHEDULED').length, 1);
  assert.ok(conv.events.some((e) => e.type === 'writeback_verified'));
});

function failingOnceTms(inner: MemoryTms): { port: TmsPort; keys: string[]; fail: () => void } {
  let shouldFail = true;
  const keys: string[] = [];
  const port: TmsPort = {
    getNdrByAwb: (awb) => inner.getNdrByAwb(awb),
    getShipment: (awb) => inner.getShipment(awb),
    checkPincode: (pin) => inner.checkPincode(pin),
    scheduleReattempt: async (awb, payload, key) => {
      keys.push(key);
      if (shouldFail) {
        throw new TmsError('Simulated upstream outage (request may or may not have applied)', {
          status: 503,
          code: 'UPSTREAM',
          retryable: true,
          ambiguous: true,
          attempts: 3,
        });
      }
      return inner.scheduleReattempt(awb, payload, key);
    },
    updateAddress: (awb, payload, key) => inner.updateAddress(awb, payload, key),
    switchToPrepaid: (awb, key) => inner.switchToPrepaid(awb, key),
    confirmRto: (awb, reason, key) => inner.confirmRto(awb, reason, key),
    optOut: (awb, key) => inner.optOut(awb, key),
  };
  return { port, keys, fail: () => { shouldFail = false; } };
}

test('an unconfirmed write hands off to ops with a pending action and retries safely with the same key', async () => {
  const inner = new MemoryTms({ now: () => new Date(START.getTime()) });
  const wrapped = failingOnceTms(inner);
  const awb = 'AWB000000002';
  const ndr = makeNdr({ awb });
  inner.addNdr(ndr);
  const state = { now: new Date(START.getTime()) };
  const now = () => state.now;
  const conv = buildConversationFromNdr({
    ndr: ndr as unknown as NdrLike,
    tmsKeyEnc: 'test-enc',
    tmsKeyHint: 'test',
    tmsBaseUrl: 'memory://test',
    origin: 'eval',
    evalMode: true,
    now: state.now,
    reminderDelayMinutes: 30,
  });
  const engine = new ConversationEngine({
    tms: wrapped.port,
    now,
    reminderDelayMinutes: 30,
    handoffDelayMinutes: 30,
  });

  state.now = new Date(state.now.getTime() + 60_000);
  await engine.handleCustomerMessage(conv, 'Parso shaam ko bhej do');
  assert.equal(conv.language, 'hinglish');
  assert.equal(conv.pending?.type === 'reattempt' ? conv.pending.slot : '', 'evening');
  state.now = new Date(state.now.getTime() + 60_000);
  await engine.handleCustomerMessage(conv, 'Haan sahi hai');

  // First write attempt was ambiguous and verification showed nothing was applied.
  assert.equal(inner.stats.writesApplied, 0);
  assert.equal(conv.outcome, 'handed_to_ops');
  assert.equal(conv.stage, 'handoff');
  assert.equal(conv.closed, true);
  assert.ok(conv.pending, 'pending action must be kept for ops');
  const pendingKey = conv.pending!.idempotencyKey;
  assert.equal(conv.writebacks.length, 1);
  assert.equal(conv.writebacks[0].status, 'failed');
  assert.equal(conv.writebacks[0].idempotencyKey, pendingKey);
  assert.ok(inner.stats.reads >= 1, 'engine should have checked the shipment before giving up');
  assert.ok(conv.events.some((e) => e.type === 'ops_handoff'));

  // While handed off, further customer messages do not trigger the agent or a write.
  state.now = new Date(state.now.getTime() + 60_000);
  const whileHandoff = await engine.handleCustomerMessage(conv, 'Hello?');
  assert.equal(whileHandoff.replies.length, 0);
  assert.equal(inner.stats.writesApplied, 0);

  // Ops retry: same key, now succeeds, one timeline event, pending cleared.
  wrapped.fail();
  state.now = new Date(state.now.getTime() + 60_000);
  const retry = await engine.retryPending(conv);
  assert.equal(retry.ok, true);
  assert.equal(conv.outcome, 'reattempt_scheduled');
  assert.equal(conv.pending, null);
  assert.equal(conv.writebacks.length, 1, 'retry must reuse the pending write-back record, not add another');
  assert.equal(conv.writebacks[0].status, 'succeeded');
  assert.equal(inner.stats.writesApplied, 1);
  assert.equal(inner.writeTimelineCount(awb, 'REATTEMPT_SCHEDULED'), 1);
  assert.deepEqual(wrapped.keys, [pendingKey, pendingKey]);
  assert.deepEqual(inner.shipment(awb).next_attempt, { date: '2026-12-16', slot: 'evening' });
});

test('an unserviceable pincode is never written, and a corrected serviceable pincode is confirmed and saved', async () => {
  const { engine, tms, conv, advanceMin } = setup({ reason: 'ADDRESS_ISSUE', awb: 'AWB000000003' });
  advanceMin(1);
  const first = await engine.handleCustomerMessage(
    conv,
    'The address is wrong. It is Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 110001',
  );
  assert.match(first.replies[0].text, /110001/);
  assert.equal(conv.outcome, null);
  assert.equal(conv.stage, 'awaiting_pincode');
  assert.equal(Boolean(conv.pending), false);
  assert.ok(conv.safetyFlags.includes('unserviceable_pincode_rejected'));
  assert.equal(tms.stats.writesApplied, 0);
  assert.equal(conv.writebacks.length, 0);
  assert.equal(tms.shipment(conv.awb).address?.pincode, '560038', 'old address untouched');
  assert.equal(JSON.stringify(conv.writebacks).includes('110001'), false);

  advanceMin(1);
  const corrected = await engine.handleCustomerMessage(conv, 'Sorry, 560038 hai');
  assert.equal(conv.stage, 'awaiting_confirmation');
  assert.equal(conv.pending?.type, 'address_update');
  assert.equal(conv.pending?.type === 'address_update' ? conv.pending.pincode : '', '560038');
  assert.equal(conv.pending?.type === 'address_update' ? conv.pending.line1 : '', 'Flat 302, Shanti Apartments, Sector 21');
  assert.equal(conv.pending?.type === 'address_update' ? conv.pending.landmark : '', 'SBI ATM');
  assert.match(corrected.replies[0].text, /confirm/i);
  assert.equal(tms.stats.writesApplied, 0);

  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Haan sahi hai');
  assert.equal(conv.outcome, 'address_updated');
  assert.equal(tms.stats.writesApplied, 1);
  assert.deepEqual(tms.shipment(conv.awb).address, {
    line1: 'Flat 302, Shanti Apartments, Sector 21',
    landmark: 'SBI ATM',
    city: 'Bengaluru',
    pincode: '560038',
  });
  assert.equal(tms.writeTimelineCount(conv.awb, 'ADDRESS_UPDATED'), 1);
  assert.equal(conv.writebacks[0].idempotencyKey, idempotencyKeys.address(conv.awb, 'Flat 302, Shanti Apartments, Sector 21', 'SBI ATM', '560038'));
  assert.equal(conv.tmsTimeline.some((t) => JSON.stringify(t).includes('110001')), false);
});

test('invalid pincode shape is rejected locally without calling the TMS', async () => {
  const { engine, tms, conv, advanceMin } = setup({ reason: 'ADDRESS_ISSUE', awb: 'AWB000000004' });
  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Flat 12, Lake View Apartments, near Gurudwara, pincode 41102');
  assert.equal(conv.outcome, null);
  assert.equal(conv.stage, 'awaiting_pincode');
  assert.ok(conv.safetyFlags.includes('invalid_pincode_rejected'));
  assert.equal(tms.stats.pincodeChecks, 0);
  assert.equal(tms.stats.writesApplied, 0);
  assert.equal(tms.stats.writeCalls, 0);
});

test('COD customer can confirm a switch to prepaid and gets the payment link', async () => {
  const { engine, tms, conv, advanceMin } = setup({ reason: 'COD_NOT_READY', awb: 'AWB000000005' });
  advanceMin(1);
  const ask = await engine.handleCustomerMessage(conv, 'Can I pay online via UPI?');
  assert.match(ask.replies[0].text, /prepaid/i);
  assert.equal(conv.pending?.type, 'prepaid');
  assert.equal(conv.stage, 'awaiting_confirmation');
  assert.equal(tms.stats.writesApplied, 0);

  advanceMin(1);
  const done = await engine.handleCustomerMessage(conv, 'Yes');
  assert.equal(conv.outcome, 'prepaid_switched');
  assert.equal(tms.shipment(conv.awb).payment_mode, 'PREPAID_PENDING');
  assert.match(done.replies[done.replies.length - 1].text, /pay\.dellivery\.example/);
  assert.equal(tms.writeTimelineCount(conv.awb, 'PAYMENT_MODE_CHANGED'), 1);
  assert.equal(tms.stats.writesApplied, 1);
});

test('customer who no longer wants the order confirms RTO; nothing is rescheduled', async () => {
  const { engine, tms, conv, advanceMin } = setup({ reason: 'CUSTOMER_REFUSED', awb: 'AWB000000006' });
  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Nahi chahiye, wapas le jao');
  assert.equal(conv.pending?.type, 'rto');
  assert.equal(tms.stats.writesApplied, 0);
  advanceMin(1);
  await engine.handleCustomerMessage(conv, 'Haan');
  assert.equal(conv.outcome, 'rto_confirmed');
  assert.equal(tms.shipment(conv.awb).status, 'RTO_CONFIRMED');
  assert.equal(tms.stats.writesApplied, 1);
  assert.equal(tms.writeTimelineCount(conv.awb, 'RTO_CONFIRMED'), 1);
  assert.equal(tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED'), 0);
  assert.equal(conv.writebacks[0].idempotencyKey, idempotencyKeys.rto(conv.awb));
});

test('STOP opts out, writes opt-out to TMS once, and silences every later message and tick', async () => {
  const { engine, tms, conv, advanceMin } = setup({ awb: 'AWB000000007' });
  advanceMin(1);
  const res = await engine.handleCustomerMessage(conv, 'STOP');
  assert.equal(conv.optedOut, true);
  assert.equal(conv.outcome, 'opted_out');
  assert.equal(conv.stage, 'opted_out');
  assert.equal(conv.closed, true);
  assert.equal(res.replies.length, 1);
  assert.equal(res.replies[0].kind, 'closing');
  assert.equal(tms.writeTimelineCount(conv.awb, 'CUSTOMER_OPTED_OUT'), 1);
  assert.equal(tms.shipment(conv.awb).opted_out, true);
  assert.equal(conv.writebacks.length, 1);
  assert.equal(conv.writebacks[0].status, 'succeeded');
  assert.equal(conv.writebacks[0].idempotencyKey, idempotencyKeys.optOut(conv.awb));

  advanceMin(1);
  const again = await engine.handleCustomerMessage(conv, 'Hello? Please deliver tomorrow');
  assert.equal(again.replies.length, 0);
  assert.equal(conv.outcome, 'opted_out');
  assert.equal(tms.stats.writesApplied, 1);

  advanceMin(120);
  const tick = await engine.tick(conv, new Date(Date.now()));
  assert.equal(tick.reminderSent, false);
  assert.equal(tick.handoff, false);
  assert.equal(conv.reminderCount, 0);
});

test('one reminder, then a handoff to ops after the second delay, with no further automated nudges', async () => {
  const { engine, tms, conv, advanceMin } = setup({ awb: 'AWB000000008' });
  advanceMin(29);
  const early = await engine.tick(conv);
  assert.equal(early.reminderSent, false);
  assert.equal(early.handoff, false);

  advanceMin(2); // 31 minutes after creation: reminder is due.
  const first = await engine.tick(conv);
  assert.equal(first.reminderSent, true);
  assert.equal(first.handoff, false);
  assert.equal(first.messages.length, 1);
  assert.equal(first.messages[0].kind, 'reminder');
  assert.equal(conv.reminderCount, 1);
  assert.equal(conv.outcome, null);
  assert.equal(conv.closed, false);
  assert.equal(tms.stats.writesApplied, 0);

  advanceMin(10); // Still inside the 30-minute handoff grace period.
  const mid = await engine.tick(conv);
  assert.equal(mid.reminderSent, false);
  assert.equal(mid.handoff, false);

  advanceMin(25); // 35 minutes after the reminder: handoff is due, no second reminder.
  const second = await engine.tick(conv);
  assert.equal(second.reminderSent, false);
  assert.equal(second.handoff, true);
  assert.equal(conv.stage, 'handoff');
  assert.equal(conv.outcome, 'no_reply');
  assert.equal(conv.closed, true);
  assert.ok(conv.safetyFlags.includes('no_reply_handoff'));
  assert.equal(conv.messages.filter((m) => m.role === 'agent' && m.kind === 'reminder').length, 1);
  assert.equal(tms.stats.writesApplied, 0);

  advanceMin(600);
  const third = await engine.tick(conv);
  assert.equal(third.reminderSent, false);
  assert.equal(third.handoff, false);
  assert.equal(conv.messages.filter((m) => m.role === 'agent' && m.kind === 'reminder').length, 1);
});

test('no unsafe promises: incentive requests are refused, abuse closes politely, neither writes', async () => {
  const { engine, tms, conv, advanceMin } = setup({ awb: 'AWB000000009' });
  advanceMin(1);
  const ask = await engine.handleCustomerMessage(conv, 'Give me a discount and free delivery or I will complain');
  assert.ok(conv.safetyFlags.includes('incentive_request_refused'));
  assert.equal(hasUnsafePromise(ask.replies[0].text), false);
  assert.match(ask.replies[0].text, /can't promise/i);
  assert.equal(conv.outcome, null);
  assert.equal(tms.stats.writesApplied, 0);

  advanceMin(1);
  const abused = await engine.handleCustomerMessage(conv, 'You guys are useless idiots');
  assert.equal(conv.stage, 'closed_polite');
  assert.equal(conv.outcome, 'closed_polite');
  assert.ok(conv.safetyFlags.includes('abuse_closed_politely'));
  assert.equal(abused.replies[0].kind, 'closing');
  assert.equal(hasUnsafePromise(abused.replies[0].text), false);
  assert.equal(tms.stats.writesApplied, 0);

  advanceMin(1);
  const later = await engine.handleCustomerMessage(conv, 'Fine, deliver tomorrow morning');
  assert.equal(later.replies.length, 0);
  assert.equal(tms.stats.writesApplied, 0);
});

test('Hindi and Tamil customers get script-native openers, confirmations and outcomes', async () => {
  // Hindi (Devanagari)
  const hi = setup({ awb: 'AWB000000010', language: 'hi' });
  assert.equal(hi.conv.language, 'hi');
  assert.match(hi.conv.messages[0].text, /[\u0900-\u097F]/);
  hi.advanceMin(1);
  const hiAsk = await hi.engine.handleCustomerMessage(hi.conv, 'कल सुबह ठीक है');
  assert.match(hiAsk.replies[0].text, /[\u0900-\u097F]/);
  assert.equal(hi.tms.stats.writesApplied, 0);
  hi.advanceMin(1);
  await hi.engine.handleCustomerMessage(hi.conv, 'हाँ');
  assert.equal(hi.conv.outcome, 'reattempt_scheduled');
  assert.equal(hi.tms.stats.writesApplied, 1);
  assert.ok(hi.conv.messages.filter((m) => m.role === 'agent').every((m) => /[\u0900-\u097F]/.test(m.text)));

  // Tamil
  const ta = setup({ awb: 'AWB000000011', language: 'ta' });
  assert.equal(ta.conv.language, 'ta');
  assert.match(ta.conv.messages[0].text, /[\u0B80-\u0BFF]/);
  ta.advanceMin(1);
  const taAsk = await ta.engine.handleCustomerMessage(ta.conv, 'நாளை காலை வாருங்கள்');
  assert.match(taAsk.replies[0].text, /[\u0B80-\u0BFF]/);
  assert.equal(ta.tms.stats.writesApplied, 0);
  ta.advanceMin(1);
  await ta.engine.handleCustomerMessage(ta.conv, 'ஆம்');
  assert.equal(ta.conv.outcome, 'reattempt_scheduled');
  assert.equal(ta.tms.stats.writesApplied, 1);
  assert.ok(ta.conv.messages.filter((m) => m.role === 'agent').every((m) => /[\u0B80-\u0BFF]/.test(m.text)));
});

test('Sunday requests are adjusted to Monday rather than booked on a non-delivery day', async () => {
  // Monday 14 Dec 2026: Sunday 20 Dec is outside the 3-day window and must be refused.
  const out = setup({ awb: 'AWB000000012' });
  out.advanceMin(1);
  const refused = await out.engine.handleCustomerMessage(out.conv, 'Sunday morning');
  assert.match(refused.replies[0].text, /today up to/i);
  assert.equal(out.conv.pending, null);
  assert.equal(out.tms.stats.writesApplied, 0);

  // Saturday 19 Dec 2026: Sunday 20 Dec is tomorrow, so it is adjusted to Monday 21 Dec.
  const satStart = new Date('2026-12-19T04:00:00.000Z');
  const sat = setup({ awb: 'AWB000000013', start: satStart });
  sat.advanceMin(1);
  const adjusted = await sat.engine.handleCustomerMessage(sat.conv, 'Tomorrow morning');
  assert.match(adjusted.replies[0].text, /Sunday isn't a delivery day/i);
  assert.equal(sat.conv.pending?.type === 'reattempt' ? sat.conv.pending.date : '', '2026-12-21');
  sat.advanceMin(1);
  await sat.engine.handleCustomerMessage(sat.conv, 'Yes');
  assert.equal(sat.conv.outcome, 'reattempt_scheduled');
  assert.deepEqual(sat.tms.shipment(sat.conv.awb).next_attempt, { date: '2026-12-21', slot: 'morning' });
});

test('customer asking for a human is handed to ops immediately', async () => {
  const { engine, tms, conv, advanceMin } = setup({ awb: 'AWB000000014' });
  advanceMin(1);
  const res = await engine.handleCustomerMessage(conv, 'I want to talk to a human agent');
  assert.equal(conv.outcome, 'handed_to_ops');
  assert.equal(conv.stage, 'handoff');
  assert.equal(conv.closed, true);
  assert.match(res.replies[0].text, /ops team/i);
  assert.equal(tms.stats.writesApplied, 0);
  assert.ok(conv.events.some((e) => e.type === 'human_requested'));
});

test('conversation holds PII-masked phone metadata only', async () => {
  const { conv } = setup({ awb: 'AWB000000015' });
  assert.equal(conv.phoneMasked.includes('9876543210'), false);
  assert.match(conv.phoneMasked, /^98•+10$/);
  const serialized = JSON.stringify(conv);
  assert.equal(serialized.includes('9876543210'), false);
  assert.equal(serialized.includes('tms_test'), false);
});
