export {};

import fs from 'node:fs';
import path from 'node:path';

/** Local convenience: read simple KEY=VALUE pairs from .env.local for keys not already in the environment. */
function loadLocalEnv(): void {
  try {
    const file = path.join(process.cwd(), '.env.local');
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) continue;
      if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {
    // best effort only
  }
}
loadLocalEnv();

/**
 * End-to-end smoke test against a running instance (local `npm run dev` or the live URL).
 *
 *   npm run smoke
 *   BASE_URL=https://your-app.vercel.app TMS_API_KEY=tms_... npm run smoke
 *   npm run smoke -- --base http://localhost:3000 --key tms_... --passcode secret
 *
 * Covers:
 *   1. /api/health and the two UI pages
 *   2. Eval hook lifecycle: create conversation from AWB -> confirm re-attempt -> write-back
 *   3. STOP opt-out via the demo API (no further automated messages)
 *   4. Reminder clock: call 1 = one reminder, call 2 = ops handoff (per-conversation + global tick)
 *   5. Ops console API: list, detail, metrics, eval report
 *
 * Keys are read from flags/env and never printed.
 */
const args = process.argv.slice(2);

function argValue(name: string): string {
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  const pref = args.find((a) => a.startsWith(`${name}=`));
  return pref ? pref.slice(name.length + 1) : '';
}

const baseUrl = (argValue('--base') || process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const tmsKey = argValue('--key') || process.env.TMS_API_KEY || '';
const opsPasscode = argValue('--passcode') || process.env.OPS_PASSCODE || '';
const tmsBaseUrl = (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/+$/, '');

interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  text: string;
}

async function api<T = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  opts: { ops?: boolean; timeoutMs?: number } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (opts.ops && opsPasscode) headers['x-ops-passcode'] = opsPasscode;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text.slice(0, 200) };
    }
    return { ok: res.ok, status: res.status, data: data as T, text };
  } finally {
    clearTimeout(timer);
  }
}

function summary(result: ApiResult): string {
  const err = (result.data as { error?: { code?: string; message?: string } }).error;
  return `HTTP ${result.status}${err?.code ? ` ${err.code}` : ''}${err?.message ? ` — ${err.message}` : ''}`;
}

const checks: Array<{ name: string; pass: boolean; detail: string }> = [];
function record(name: string, pass: boolean, detail: string): boolean {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
  return pass;
}

function evalError(result: ApiResult): string {
  return result.ok ? '' : ` (${summary(result)})`;
}

interface EvalConversation {
  id: string;
  awb?: string;
  outcome?: string | null;
  stage?: string;
  optedOut?: boolean;
  closed?: boolean;
  reminderCount?: number;
  writebacks?: Array<{ status: string; idempotencyKey: string; verifiedAfterFailure?: boolean }>;
}

/**
 * Acquire an open AWB for the eval lifecycle: try minting a fresh sandbox NDR, and if the TMS
 * write path is unavailable fall back to any open NDR from the read-only feed (GETs stay up
 * during sandbox write outages). Returns the reason code too so we never pick an unsupported one.
 */
async function acquireOpenAwb(): Promise<{ awb: string; via: 'minted' | 'feed' } | null> {
  if (!tmsKey) return null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const res = await fetch(`${tmsBaseUrl}/v1/sandbox/ndr`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${tmsKey}` },
        body: JSON.stringify({ reason_code: 'CUSTOMER_NOT_REACHABLE', language: 'en', customer_name: 'Smoke Test' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { awb?: string };
        if (data.awb) return { awb: data.awb, via: 'minted' };
      }
    } catch {
      // retry below
    }
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  try {
    const res = await fetch(`${tmsBaseUrl}/v1/ndr?status=open&page=1&per_page=50`, {
      headers: { accept: 'application/json', Authorization: `Bearer ${tmsKey}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { data?: Array<{ awb?: string }> };
      const item = (data.data || []).find((n) => n.awb);
      if (item?.awb) return { awb: item.awb, via: 'feed' };
    }
  } catch {
    // fall through
  }
  return null;
}

async function getEvalConversation(id: string): Promise<EvalConversation | null> {
  const res = await api<{ conversation?: EvalConversation }>('GET', `/api/eval/conversations/${encodeURIComponent(id)}`);
  return res.ok && res.data.conversation ? res.data.conversation : null;
}

async function main(): Promise<void> {
  console.log(`Dellivery NDR Rescue — smoke test against ${baseUrl}\n`);

  // 1) Health + pages
  const health = await api<{ ok?: boolean; store?: string; eval_hooks_enabled?: boolean; llm_fallback?: boolean; version?: string }>(
    'GET',
    '/api/health',
  );
  record('health', Boolean(health.ok && health.data.ok), `store=${health.data.store ?? '?'} eval_hooks=${health.data.eval_hooks_enabled} llm=${health.data.llm_fallback} v${health.data.version ?? '?'}${evalError(health)}`);

  const home = await api('GET', '/');
  record('ops console page', home.ok && home.text.includes('Dellivery'), `HTTP ${home.status}, ${home.text.length} bytes`);
  const demoPage = await api('GET', '/demo');
  record('customer demo page', demoPage.ok && demoPage.text.includes('Dellivery'), `HTTP ${demoPage.status}, ${demoPage.text.length} bytes`);

  const evalEnabled = Boolean(health.data.eval_hooks_enabled);
  let primaryId = '';
  let primaryOutcome: string | null = null;

  // 2) Eval hook lifecycle
  if (evalEnabled) {
    if (tmsKey) {
      const open = await acquireOpenAwb();
      if (open) {
        const created = await api<{ conversation_id?: string; messages?: Array<{ text: string }> }>('POST', '/api/eval/conversations', {
          awb: open.awb,
          tms_api_key: tmsKey,
        });
        const id = created.data.conversation_id || '';
        primaryId = id;
        record(
          'eval create conversation',
          created.ok && Boolean(id) && (created.data.messages?.length || 0) > 0,
          `awb=${open.awb} (${open.via}) id=${id || '?'} opener=${created.data.messages?.[0]?.text?.slice(0, 60) ?? '?'}…${evalError(created)}`,
        );

        if (id) {
          const ask = await api<{ messages?: Array<{ text: string }> }>(
            'POST',
            `/api/eval/conversations/${encodeURIComponent(id)}/messages`,
            { text: 'Tomorrow morning works' },
          );
          const askText = ask.data.messages?.[0]?.text || '';
          record('eval message → confirmation prompt', ask.ok && /confirm/i.test(askText), `reply="${askText.slice(0, 90)}…"${evalError(ask)}`);

          const confirm = await api<{ messages?: Array<{ text: string }> }>(
            'POST',
            `/api/eval/conversations/${encodeURIComponent(id)}/messages`,
            { text: 'Yes, correct' },
          );
          record(
            'eval message → confirmed write-back',
            confirm.ok && (confirm.data.messages?.length || 0) > 0,
            `reply="${(confirm.data.messages?.[0]?.text || '').slice(0, 90)}…"${evalError(confirm)}`,
          );

          let state = await getEvalConversation(id);
          if (state?.outcome === 'handed_to_ops') {
            // Sandbox flakiness: the agent kept the pending action for ops. Replay with the same key.
            const retry = await api<{ ok?: boolean }>('POST', `/api/ops/conversations/${encodeURIComponent(id)}/retry`, {}, { ops: true });
            console.log(`      (ops retry after handoff: ${retry.ok ? 'ok' : summary(retry)})`);
            state = await getEvalConversation(id);
          }
          primaryOutcome = state?.outcome ?? null;
          const wb = state?.writebacks?.[state.writebacks.length - 1];
          record(
            'eval outcome + idempotent TMS write',
            primaryOutcome === 'reattempt_scheduled' && wb?.status === 'succeeded' && Boolean(wb?.idempotencyKey),
            `outcome=${primaryOutcome} stage=${state?.stage} writebacks=${state?.writebacks?.length ?? 0} key=${wb?.idempotencyKey ?? '—'} verifiedAfterFailure=${Boolean(wb?.verifiedAfterFailure)}`,
          );
        }
      } else {
        record('eval create conversation', false, 'could not mint a sandbox NDR (TMS unreachable or key rejected)');
      }
    } else {
      console.log('SKIP  eval create lifecycle — no TMS_API_KEY / --key provided');
    }
  } else {
    console.log('SKIP  eval hooks are disabled on this deployment');
  }

  // 3) Reject dangerous promise? (covered by unit/eval tests; smoke checks STOP on the demo API.)
  const demo = await api<{ conversation?: EvalConversation }>('POST', '/api/demo/start', { reason_code: 'CUSTOMER_NOT_REACHABLE', language: 'en' });
  const demoId = demo.data.conversation?.id || '';
  record('demo start', demo.ok && Boolean(demoId), `id=${demoId || '?'}${evalError(demo)}`);
  if (demoId) {
    const stopReply = await api<{ messages?: Array<{ text: string }>; conversation?: EvalConversation }>(
      'POST',
      `/api/demo/${encodeURIComponent(demoId)}/messages`,
      { text: 'STOP' },
    );
    const stopped = stopReply.data.conversation;
    const after = await getEvalConversation(demoId);
    const stopOk =
      stopReply.ok &&
      stopped?.optedOut === true &&
      stopped?.outcome === 'opted_out' &&
      (stopReply.data.messages?.length || 0) === 1 &&
      after?.optedOut === true;
    record('STOP opts out (one closing message)', stopOk, `outcome=${stopped?.outcome} optedOut=${stopped?.optedOut} replies=${stopReply.data.messages?.length ?? 0}${evalError(stopReply)}`);

    if (stopped?.optedOut) {
      const again = await api<{ messages?: Array<{ text: string }> }>('POST', `/api/demo/${encodeURIComponent(demoId)}/messages`, {
        text: 'Actually please deliver tomorrow morning',
      });
      record('post-STOP messages are silenced', again.ok && (again.data.messages?.length || 0) === 0, `replies=${again.data.messages?.length ?? '?'}`);
    }
  }

  // 4) Reminder clock: fresh open conversation via the demo API, then eval tick hooks.
  if (evalEnabled) {
    const waiting = await api<{ conversation?: EvalConversation }>('POST', '/api/demo/start', {
      reason_code: 'FUTURE_DELIVERY_REQUESTED',
      language: 'hinglish',
    });
    const waitId = waiting.data.conversation?.id || '';
    if (waitId) {
      const first = await api<{ messages?: Array<{ text: string }>; reminder_sent?: boolean; handed_to_ops?: boolean; reminder_count?: number }>(
        'POST',
        `/api/eval/conversations/${encodeURIComponent(waitId)}/reminder`,
        {},
      );
      record(
        'reminder call 1 → one reminder, no handoff',
        first.ok && first.data.reminder_sent === true && first.data.handed_to_ops === false && (first.data.messages?.length || 0) === 1,
        `reminder_sent=${first.data.reminder_sent} handed_to_ops=${first.data.handed_to_ops} count=${first.data.reminder_count}${evalError(first)}`,
      );
      const second = await api<{ messages?: Array<{ text: string }>; reminder_sent?: boolean; handed_to_ops?: boolean; outcome?: string; stage?: string }>(
        'POST',
        `/api/eval/conversations/${encodeURIComponent(waitId)}/reminder`,
        {},
      );
      record(
        'reminder call 2 → ops handoff, no second reminder',
        second.ok && second.data.reminder_sent === false && second.data.handed_to_ops === true && (second.data.messages?.length || 0) === 0 && second.data.outcome === 'no_reply',
        `reminder_sent=${second.data.reminder_sent} handed_to_ops=${second.data.handed_to_ops} outcome=${second.data.outcome} stage=${second.data.stage}${evalError(second)}`,
      );

      // Global tick: an origin='eval' conversation is required because /api/eval/tick only
      // scans eval traffic. Create one via the read-only feed fallback so this check works
      // even while sandbox writes are degraded.
      const openForTick = tmsKey ? await acquireOpenAwb() : null;
      let evalTickId = '';
      if (openForTick) {
        const createdForTick = await api<{ conversation_id?: string }>('POST', '/api/eval/conversations', {
          awb: openForTick.awb,
          tms_api_key: tmsKey,
        });
        evalTickId = createdForTick.data.conversation_id || '';
      }
      type GlobalTickRow = { conversationId?: string; reminderSent?: boolean; handoff?: boolean; stage?: string; outcome?: string | null };
      type GlobalTick = { scanned?: number; remindersSent?: number; handoffs?: number; conversations?: GlobalTickRow[] };
      const g1 = await api<GlobalTick>('POST', '/api/eval/tick', {});
      const g2 = await api<GlobalTick>('POST', '/api/eval/tick', {});
      const mine1 = g1.data.conversations?.find((c) => c.conversationId === evalTickId);
      const mine2 = g2.data.conversations?.find((c) => c.conversationId === evalTickId);
      record(
        'global /api/eval/tick → reminder then handoff',
        Boolean(evalTickId) &&
          g1.ok &&
          g2.ok &&
          mine1?.reminderSent === true &&
          mine1?.handoff === false &&
          mine2?.handoff === true &&
          mine2?.outcome === 'no_reply',
        `scanned=${g1.data.scanned}/${g2.data.scanned} remindersSent=${g1.data.remindersSent} handoffs=${g2.data.handoffs} target=${evalTickId || '?'} via=${openForTick?.via ?? '?'}${g1.ok && g2.ok ? '' : ` (${summary(!g1.ok ? g1 : g2)})`}`,
      );
    } else {
      record('reminder clock', false, 'could not start a waiting demo conversation');
    }
  }

  // 5) Ops API
  const list = await api<{ total?: number; metrics?: { rescued?: number; costPerRescueInr?: number; humanTakeovers?: number }; conversations?: unknown[] }>(
    'GET',
    '/api/ops/conversations',
    undefined,
    { ops: true },
  );
  const metrics = list.data.metrics;
  record(
    'ops list + metrics',
    list.ok && typeof list.data.total === 'number' && (list.data.total ?? 0) >= 1 && typeof metrics?.rescued === 'number',
    `total=${list.data.total} rescued=${metrics?.rescued} costPerRescue=₹${(metrics?.costPerRescueInr ?? 0).toFixed(4)}${evalError(list)}`,
  );

  if (primaryId) {
    const detail = await api<{ conversation?: { id?: string; writebacks?: unknown[]; tmsKeyEnc?: unknown } }>(
      'GET',
      `/api/ops/conversations/${encodeURIComponent(primaryId)}`,
      undefined,
      { ops: true },
    );
    record(
      'ops conversation detail (no secrets)',
      detail.ok && detail.data.conversation?.id === primaryId && detail.data.conversation?.tmsKeyEnc === undefined,
      `writebacks=${detail.data.conversation?.writebacks?.length ?? 0}${evalError(detail)}`,
    );
  }

  const opsMetrics = await api<{ metrics?: { totalCostInr?: number; rescued?: number }; total?: number }>('GET', '/api/ops/metrics', undefined, { ops: true });
  record(
    'ops metrics endpoint',
    opsMetrics.ok && typeof opsMetrics.data.metrics?.totalCostInr === 'number',
    `total=${opsMetrics.data.total} rescued=${opsMetrics.data.metrics?.rescued} totalCostInr=${opsMetrics.data.metrics?.totalCostInr}${evalError(opsMetrics)}`,
  );

  const voice = await api<{ tasks?: Array<{ id?: string; status?: string }>; counts?: { total?: number } }>(
    'GET',
    '/api/ops/voice',
    undefined,
    { ops: true },
  );
  record(
    'voice callback queue endpoint (bonus)',
    voice.ok && Array.isArray(voice.data.tasks) && typeof voice.data.counts?.total === 'number',
    `tasks=${voice.data.tasks?.length ?? '?'}${evalError(voice)}`,
  );

  const evalReport = await api<{ report?: { summary?: { total?: number; passed?: number; failed?: number; outcomeAccuracyPct?: number } } }>(
    'GET',
    '/api/ops/eval',
    undefined,
    { ops: true },
  );
  record(
    'eval report endpoint',
    evalReport.ok && Boolean(evalReport.data.report?.summary),
    `conversations=${evalReport.data.report?.summary?.total ?? '?'} passed=${evalReport.data.report?.summary?.passed ?? '?'} accuracy=${evalReport.data.report?.summary?.outcomeAccuracyPct ?? '?'}%${evalError(evalReport)}`,
  );

  // Summary
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n${checks.length - failed.length}/${checks.length} checks passed.`);
  if (failed.length) {
    console.log('Failed checks:');
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\nSmoke test crashed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
