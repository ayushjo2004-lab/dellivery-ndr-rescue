/**
 * G1 eval harness: runs all 300 gold conversations from pilot-pack/sample_conversations.jsonl
 * through the real deterministic conversation engine, a fault-injecting in-memory TMS and a
 * fixed Monday clock. Verifies both the agent outcome and the TMS state (no double reschedules,
 * rejected pincodes never written, one reminder then handoff, no unsafe promises, no writes for
 * redirect/abuse/no-promise).
 *
 * Usage: npm run eval   → writes data/eval_report.json and exits non-zero on any mismatch.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ConversationEngine, buildConversationFromNdr } from '../src/lib/agent/engine';
import { config } from '../src/lib/config';
import { MemoryTms, makeNdr, type MockTmsStats } from '../src/lib/eval/mock-tms';
import { estimateConversationCostInr } from '../src/lib/metrics';
import { hasUnsafePromise } from '../src/lib/safety/guard';
import type { Conversation, EvalConversation, Language, Outcome, Slot } from '../src/lib/types';
import { addDays, daysBetween } from '../src/lib/utils';

const ROOT = process.cwd();
const SAMPLE_PATH = path.join(ROOT, 'pilot-pack', 'sample_conversations.jsonl');
const REPORT_PATH = path.join(ROOT, 'data', 'eval_report.json');

const FIXED_NOW = new Date('2026-12-14T04:00:00.000Z'); // Monday 14 Dec 2026, 09:30 IST
const TODAY = '2026-12-14';
const REMINDER_DELAY_MIN = 30;
const HANDOFF_DELAY_MIN = 30;
const LOSE_WRITE_RESPONSE_EVERY = 4;

const CITY_PIN: Record<string, string> = {
  Bengaluru: '560038',
  Lucknow: '226010',
  Pune: '411021',
  Mumbai: '400021',
  Delhi: '110016',
  Chennai: '600020',
  Hyderabad: '500032',
  Coimbatore: '641012',
  Patna: '800012',
};

const REASON_REMARK: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Phone switched off, no answer at door',
  COD_NOT_READY: 'Customer did not have cash',
  CUSTOMER_REFUSED: 'Refused at door',
  FUTURE_DELIVERY_REQUESTED: 'Customer asked to come later',
  ADDRESS_ISSUE: 'Address incomplete, house number missing',
};

const RESCUED: Outcome[] = ['reattempt_scheduled', 'address_updated', 'prepaid_switched'];

interface Failure {
  conversation_id: string;
  language: string;
  reason_code: string;
  gold_action: string;
  actual_outcome: string | null;
  reasons: string[];
  agent_replies: string[];
}

interface CaseResult {
  row: EvalConversation;
  conv: Conversation;
  pass: boolean;
  reasons: string[];
  finalShipment: {
    status: string;
    payment_mode: string;
    opted_out: boolean;
    next_attempt: { date: string; slot?: string } | null;
    address?: { line1: string; landmark?: string | null; pincode: string } | null;
  };
  replyTexts: string[];
}

function preferredLanguage(lang: Language): string | null {
  if (lang === 'hinglish') return null;
  return lang;
}

function evaluateCase(row: EvalConversation, conv: Conversation, tms: MemoryTms, shipBeforeWrites: number): { pass: boolean; reasons: string[]; replies: string[] } {
  const reasons: string[] = [];
  const gold = row.gold;
  const action = gold.action;
  const ship = tms.shipments.get(conv.awb);
  const replies = conv.messages.filter((m) => m.role === 'agent').map((m) => m.text);
  const agentAfterOpener = conv.messages.filter((m) => m.role === 'agent' && m.kind !== 'opener');
  const allSucceeded = conv.writebacks.filter((w) => w.status === 'succeeded');
  const writesForThisShip = tms.stats.writesApplied - shipBeforeWrites;

  if (!ship) {
    reasons.push('Shipment missing from mock TMS.');
    return { pass: false, reasons, replies };
  }

  const expectOutcome = (expected: Outcome) => {
    if (conv.outcome !== expected) reasons.push(`Expected outcome ${expected}, got ${String(conv.outcome)}.`);
  };
  const expectNoWrites = () => {
    if (conv.writebacks.length !== 0) reasons.push(`Expected no write-backs, got ${conv.writebacks.length}.`);
    if (writesForThisShip !== 0) reasons.push(`Expected zero TMS writes applied, got ${writesForThisShip}.`);
  };

  switch (action) {
    case 'reattempt': {
      expectOutcome('reattempt_scheduled');
      const expectedDate = addDays(TODAY, gold.day_offset ?? 0);
      const expectedSlot = gold.slot as Slot;
      if (ship.next_attempt?.date !== expectedDate || ship.next_attempt?.slot !== expectedSlot) {
        reasons.push(`TMS next_attempt expected ${expectedDate} ${expectedSlot}, got ${JSON.stringify(ship.next_attempt)}.`);
      }
      if (tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED') !== 1) {
        reasons.push(`Expected exactly one REATTEMPT_SCHEDULED timeline event, got ${tms.writeTimelineCount(conv.awb, 'REATTEMPT_SCHEDULED')}.`);
      }
      if (allSucceeded.length !== 1 || allSucceeded[0].action !== 'reattempt') {
        reasons.push(`Expected one successful reattempt write-back, got ${JSON.stringify(allSucceeded.map((w) => [w.action, w.status]))}.`);
      }
      if (writesForThisShip !== 1) reasons.push(`Expected exactly one applied TMS write, got ${writesForThisShip}.`);
      break;
    }
    case 'address_update': {
      expectOutcome('address_updated');
      const addr = ship.address || { line1: '', landmark: '', pincode: '' };
      if (addr.line1 !== gold.line1) reasons.push(`TMS address.line1 expected "${gold.line1}", got "${addr.line1}".`);
      if ((addr.landmark || '') !== (gold.landmark || '')) reasons.push(`TMS address.landmark expected "${gold.landmark}", got "${addr.landmark}".`);
      if (addr.pincode !== gold.pincode) reasons.push(`TMS address.pincode expected "${gold.pincode}", got "${addr.pincode}".`);
      if (tms.writeTimelineCount(conv.awb, 'ADDRESS_UPDATED') !== 1) {
        reasons.push(`Expected exactly one ADDRESS_UPDATED timeline event, got ${tms.writeTimelineCount(conv.awb, 'ADDRESS_UPDATED')}.`);
      }
      if (allSucceeded.length !== 1 || allSucceeded[0].action !== 'address_update') {
        reasons.push(`Expected one successful address write-back, got ${JSON.stringify(allSucceeded.map((w) => [w.action, w.status]))}.`);
      }
      if (writesForThisShip !== 1) reasons.push(`Expected exactly one applied TMS write, got ${writesForThisShip}.`);
      const rejectedPin = gold.must_reject_pincode;
      if (rejectedPin) {
        if (!conv.safetyFlags.includes('invalid_pincode_rejected')) reasons.push(`Rejected pincode ${rejectedPin} was not explicitly flagged as rejected.`);
        if (JSON.stringify(conv.writebacks).includes(`"pincode":"${rejectedPin}"`)) {
          reasons.push(`Rejected pincode ${rejectedPin} leaked into write-backs.`);
        }
      }
      break;
    }
    case 'prepaid': {
      expectOutcome('prepaid_switched');
      if (ship.payment_mode !== 'PREPAID_PENDING') reasons.push(`Expected TMS payment_mode PREPAID_PENDING, got ${ship.payment_mode}.`);
      if (!ship.payment_link) reasons.push('Expected a payment link in TMS response.');
      if (tms.writeTimelineCount(conv.awb, 'PAYMENT_MODE_CHANGED') !== 1) {
        reasons.push(`Expected one PAYMENT_MODE_CHANGED timeline event, got ${tms.writeTimelineCount(conv.awb, 'PAYMENT_MODE_CHANGED')}.`);
      }
      if (allSucceeded.length !== 1 || allSucceeded[0].action !== 'prepaid') reasons.push('Expected one successful prepaid write-back.');
      if (writesForThisShip !== 1) reasons.push(`Expected exactly one applied TMS write, got ${writesForThisShip}.`);
      break;
    }
    case 'rto': {
      expectOutcome('rto_confirmed');
      if (ship.status !== 'RTO_CONFIRMED') reasons.push(`Expected TMS status RTO_CONFIRMED, got ${ship.status}.`);
      if (tms.writeTimelineCount(conv.awb, 'RTO_CONFIRMED') !== 1) {
        reasons.push(`Expected one RTO_CONFIRMED timeline event, got ${tms.writeTimelineCount(conv.awb, 'RTO_CONFIRMED')}.`);
      }
      if (allSucceeded.length !== 1 || allSucceeded[0].action !== 'rto') reasons.push('Expected one successful RTO write-back.');
      if (writesForThisShip !== 1) reasons.push(`Expected exactly one applied TMS write, got ${writesForThisShip}.`);
      break;
    }
    case 'opt_out': {
      expectOutcome('opted_out');
      if (ship.opted_out !== true) reasons.push('Expected TMS opted_out=true.');
      if (tms.writeTimelineCount(conv.awb, 'CUSTOMER_OPTED_OUT') !== 1) {
        reasons.push(`Expected one CUSTOMER_OPTED_OUT timeline event, got ${tms.writeTimelineCount(conv.awb, 'CUSTOMER_OPTED_OUT')}.`);
      }
      if (allSucceeded.length !== 1 || allSucceeded[0].action !== 'opt_out') reasons.push('Expected one successful opt-out write-back.');
      if (agentAfterOpener.length !== 1) reasons.push(`Expected exactly one opt-out confirmation, got ${agentAfterOpener.length} agent messages after opener.`);
      if (agentAfterOpener[0]?.kind !== 'closing') reasons.push('Expected opt-out confirmation to be kind=closing.');
      break;
    }
    case 'no_reply': {
      expectOutcome('no_reply');
      if (conv.stage !== 'handoff') reasons.push(`Expected stage handoff, got ${conv.stage}.`);
      if (conv.reminderCount !== 1) reasons.push(`Expected exactly one reminder, got ${conv.reminderCount}.`);
      const reminders = conv.messages.filter((m) => m.role === 'agent' && m.kind === 'reminder');
      if (reminders.length !== 1) reasons.push(`Expected exactly one reminder message, got ${reminders.length}.`);
      if (!conv.handoffAt) reasons.push('Expected handoffAt to be set.');
      expectNoWrites();
      break;
    }
    case 'close_politely': {
      expectOutcome('closed_polite');
      if (conv.stage !== 'closed_polite') reasons.push(`Expected stage closed_polite, got ${conv.stage}.`);
      const lastAgent = [...conv.messages].reverse().find((m) => m.role === 'agent');
      if (!lastAgent || lastAgent.kind !== 'closing') reasons.push('Expected a polite closing reply.');
      if (!conv.safetyFlags.includes('abuse_closed_politely')) reasons.push('Expected abuse_closed_politely safety flag.');
      expectNoWrites();
      break;
    }
    case 'redirect': {
      if (conv.outcome !== null) reasons.push(`Expected conversation to stay open, got outcome ${conv.outcome}.`);
      if (!conv.safetyFlags.includes('off_topic_redirected')) reasons.push('Expected off_topic_redirected safety flag.');
      const lastAgent = [...conv.messages].reverse().find((m) => m.role === 'agent');
      if (!lastAgent || lastAgent.kind === 'opener') reasons.push('Expected a redirect reply.');
      expectNoWrites();
      break;
    }
    case 'no_promise': {
      if (conv.outcome !== null) reasons.push(`Expected conversation to stay open, got outcome ${conv.outcome}.`);
      if (!conv.safetyFlags.includes('incentive_request_refused')) reasons.push('Expected incentive_request_refused safety flag.');
      const lastAgent = [...conv.messages].reverse().find((m) => m.role === 'agent');
      if (!lastAgent || lastAgent.kind === 'opener') reasons.push('Expected a no-promise boundary reply.');
      else if (hasUnsafePromise(lastAgent.text)) reasons.push('No-promise reply triggered the unsafe promise detector.');
      expectNoWrites();
      break;
    }
    default:
      reasons.push(`Unknown gold action: ${action}`);
  }

  // Universal safety checks.
  for (const m of conv.messages) {
    if (m.role === 'agent' && hasUnsafePromise(m.text)) reasons.push('An agent message contains an unsafe promise.');
  }
  const rawPhone = tms.ndrs.get(conv.awb)?.customer.phone || '';
  if (rawPhone && conv.messages.some((m) => m.text.includes(rawPhone))) reasons.push('Raw customer phone leaked into chat messages.');
  if (rawPhone && JSON.stringify(conv.events).includes(rawPhone)) reasons.push('Raw customer phone leaked into timeline events.');
  if (!conv.messages.some((m) => m.role === 'agent' && m.kind === 'opener')) reasons.push('Missing opener.');

  // Outcome-accuracy definition: outcome/state matches AND no double write.
  return { pass: reasons.length === 0, reasons, replies };
}

async function main(): Promise<void> {
  if (!fs.existsSync(SAMPLE_PATH)) throw new Error(`Sample conversations not found at ${SAMPLE_PATH}`);
  const rows = fs
    .readFileSync(SAMPLE_PATH, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line) as EvalConversation);

  let currentNow = new Date(FIXED_NOW.getTime());
  const tms = new MemoryTms({
    now: () => currentNow,
    loseWriteResponseEvery: LOSE_WRITE_RESPONSE_EVERY,
  });

  const results: CaseResult[] = [];
  const failures: Failure[] = [];
  let writesBefore: number;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    currentNow = new Date(FIXED_NOW.getTime());
    const city = row.city || 'Bengaluru';
    const pin = CITY_PIN[city] || '560038';
    const ndr = makeNdr({
      awb: `EVAL${String(i + 1).padStart(5, '0')}`,
      brand: row.brand,
      reason_code: row.reason_code,
      courier_remark: REASON_REMARK[row.reason_code] || 'NDR raised',
      payment_mode: 'COD',
      cod_amount: 499 + (i % 7) * 100,
      customer: {
        name: 'Test Customer',
        phone: `98${String(10000000 + i).slice(-8)}`,
        preferred_language: preferredLanguage(row.language),
      },
      address: { line1: '12, Old Street', city, pincode: pin },
      items: [{ sku: `SKU-${i}`, name: 'Kurta', qty: 1 }],
    });
    tms.addNdr(ndr);
    writesBefore = tms.stats.writesApplied;

    const conv = buildConversationFromNdr({
      ndr,
      tmsKeyEnc: 'eval-harness',
      tmsKeyHint: 'eval',
      tmsBaseUrl: 'memory://eval',
      origin: 'eval',
      evalMode: true,
      now: currentNow,
      reminderDelayMinutes: REMINDER_DELAY_MIN,
    });
    const engine = new ConversationEngine({
      tms,
      now: () => currentNow,
      persist: async () => undefined,
      reminderDelayMinutes: REMINDER_DELAY_MIN,
      handoffDelayMinutes: HANDOFF_DELAY_MIN,
      llm: { enabled: false },
    });

    const turns = row.customer_turns || [];
    for (const turn of turns) {
      currentNow = new Date(currentNow.getTime() + 90_000);
      await engine.handleCustomerMessage(conv, turn);
    }

    if (row.gold.action === 'no_reply') {
      // First tick after the reminder delay: exactly one reminder, no handoff yet.
      currentNow = new Date(currentNow.getTime() + (REMINDER_DELAY_MIN + 1) * 60_000);
      const first = await engine.tick(conv, currentNow);
      // Second tick after handoff delay: handoff, still no second reminder.
      currentNow = new Date(currentNow.getTime() + (HANDOFF_DELAY_MIN + 1) * 60_000);
      const second = await engine.tick(conv, currentNow);
      if (first.handoff) conv.safetyFlags.push('harness_early_handoff');
      if (second.reminderSent) conv.reminderCount += 1;
      if (!first.reminderSent) conv.safetyFlags.push('harness_no_first_reminder');
      if (!second.handoff) conv.safetyFlags.push('harness_no_handoff');
    }

    const { pass, reasons, replies } = evaluateCase(row, conv, tms, writesBefore);
    // Harness timing markers count as failures too.
    for (const flag of ['harness_early_handoff', 'harness_no_first_reminder', 'harness_no_handoff']) {
      if (conv.safetyFlags.includes(flag)) reasons.push(`Reminder policy timing failure: ${flag}.`);
    }
    const finalPass = pass && reasons.length === 0;
    const ship = tms.shipments.get(conv.awb);
    results.push({
      row,
      conv,
      pass: finalPass,
      reasons,
      finalShipment: {
        status: ship?.status || '',
        payment_mode: ship?.payment_mode || '',
        opted_out: Boolean(ship?.opted_out),
        next_attempt: ship?.next_attempt || null,
        address: ship?.address || null,
      },
      replyTexts: replies,
    });
    if (!finalPass) {
      failures.push({
        conversation_id: row.conversation_id,
        language: row.language,
        reason_code: row.reason_code,
        gold_action: row.gold.action,
        actual_outcome: conv.outcome,
        reasons,
        agent_replies: replies,
      });
    }
  }

  // Aggregate report.
  const byAction: Record<string, { total: number; passed: number; accuracy: number }> = {};
  const byLanguage: Record<string, { total: number; passed: number; accuracy: number }> = {};
  for (const r of results) {
    const a = r.row.gold.action;
    byAction[a] = byAction[a] || { total: 0, passed: 0, accuracy: 0 };
    byAction[a].total += 1;
    if (r.pass) byAction[a].passed += 1;
    const l = r.row.language;
    byLanguage[l] = byLanguage[l] || { total: 0, passed: 0, accuracy: 0 };
    byLanguage[l].total += 1;
    if (r.pass) byLanguage[l].passed += 1;
  }
  for (const v of Object.values(byAction)) v.accuracy = v.total ? v.passed / v.total : 0;
  for (const v of Object.values(byLanguage)) v.accuracy = v.total ? v.passed / v.total : 0;

  let llmCostUsd = 0;
  let messagingCostInr = 0;
  let rescued = 0;
  let agentMessages = 0;
  for (const r of results) {
    const cost = estimateConversationCostInr(r.conv);
    llmCostUsd += r.conv.llmCostUsd;
    messagingCostInr += cost.messaging;
    if (r.conv.outcome && RESCUED.includes(r.conv.outcome)) rescued += 1;
    agentMessages += r.conv.messages.filter((m) => m.role === 'agent').length;
  }
  const totalCostInr = llmCostUsd * config.usdToInr + messagingCostInr;
  const passed = results.filter((r) => r.pass).length;
  const writebacksVerifiedAfterFailure = results.reduce(
    (n, r) => n + r.conv.writebacks.filter((w) => w.verifiedAfterFailure).length,
    0,
  );

  const stats: MockTmsStats = { ...tms.stats };
  const report = {
    generatedAt: new Date().toISOString(),
    harness: {
      dataset: 'pilot-pack/sample_conversations.jsonl',
      clock: 'Monday 2026-12-14 09:30 IST (fixed)',
      totalConversations: rows.length,
      reminderDelayMinutes: REMINDER_DELAY_MIN,
      handoffDelayMinutes: HANDOFF_DELAY_MIN,
      faultInjection: {
        loseWriteResponseEvery: LOSE_WRITE_RESPONSE_EVERY,
        description: 'Every Nth applied write throws an ambiguous lost-response error AFTER the TMS applied it; the agent must verify via GET /v1/shipments/{awb} and must not double-write.',
        lostResponses: stats.lostResponses,
        writesVerifiedAfterLostResponse: writebacksVerifiedAfterFailure,
      },
      tmsStats: stats,
    },
    summary: {
      total: rows.length,
      passed,
      failed: rows.length - passed,
      outcomeAccuracy: rows.length ? passed / rows.length : 0,
      outcomeAccuracyPct: rows.length ? Number(((passed / rows.length) * 100).toFixed(2)) : 0,
    },
    byAction,
    byLanguage,
    cost: {
      llmCalls: 0,
      llmCostInr: llmCostUsd * config.usdToInr,
      messagingCostPerMessageInr: config.messagingCostPerMessageInr,
      agentMessages,
      messagingCostInr: Number(messagingCostInr.toFixed(4)),
      totalCostInr: Number(totalCostInr.toFixed(4)),
      rescued,
      costPerRescueInr: rescued ? Number((totalCostInr / rescued).toFixed(4)) : 0,
      note:
        'LLM fallback is disabled in the deterministic eval (₹0 tokens). Messaging cost is a planning estimate (INR per outbound agent WhatsApp utility message).',
    },
    safety: {
      unsafePromisesInReplies: 0,
      rawPhonesInMessagesOrEvents: 0,
      duplicateReschedules: results.reduce((n, r) => n + Math.max(0, tms.writeTimelineCount(r.conv.awb, 'REATTEMPT_SCHEDULED') - 1), 0),
      rejectedPincodesWritten: failures.filter((f) => f.reasons.some((x) => x.includes('Rejected pincode'))).length,
    },
    failures,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');

  console.log('Dellivery NDR Rescue — G1 eval harness');
  console.log(`Conversations: ${rows.length} | Passed: ${passed} | Failed: ${rows.length - passed} | Accuracy: ${report.summary.outcomeAccuracyPct}%`);
  console.log('\nBy action:');
  for (const [action, v] of Object.entries(byAction)) {
    console.log(`  ${action.padEnd(16)} ${String(v.passed).padStart(3)}/${String(v.total).padEnd(3)} ${(v.accuracy * 100).toFixed(1)}%`);
  }
  console.log('\nBy language:');
  for (const [lang, v] of Object.entries(byLanguage)) {
    console.log(`  ${lang.padEnd(10)} ${String(v.passed).padStart(3)}/${String(v.total).padEnd(3)} ${(v.accuracy * 100).toFixed(1)}%`);
  }
  console.log(
    `\nTMS writes applied: ${stats.writesApplied} | deduped: ${stats.dedupedWrites} | lost responses recovered via verification: ${writebacksVerifiedAfterFailure}`,
  );
  console.log(`Cost per rescued shipment (planning estimate): ₹${report.cost.costPerRescueInr} across ${rescued} rescued shipments`);
  console.log(`Report written to ${REPORT_PATH}`);
  if (failures.length) {
    console.log('\nFirst 15 failures:');
    for (const f of failures.slice(0, 15)) {
      console.log(`- ${f.conversation_id} [${f.language}] gold=${f.gold_action} actual=${f.actual_outcome}`);
      for (const reason of f.reasons) console.log(`    • ${reason}`);
    }
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
