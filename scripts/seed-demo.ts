export {};

/**
 * Seed the ops desk with a realistic mix of conversations for a demo or review.
 *
 * Works against any running instance (local `npm run dev` or the live Vercel URL):
 *   npm run seed
 *   BASE_URL=https://your-app.vercel.app npm run seed
 *   npm run seed -- --base http://localhost:3000
 *
 * Each curated conversation is created through the public demo API, which mints
 * a real sandbox NDR using the server's TMS_API_KEY. No keys are passed in the URL.
 * Set OPS_PASSCODE / CRON_SECRET if the target instance protects its ops routes.
 */
const args = process.argv.slice(2);

function argValue(name: string): string {
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  const pref = args.find((a) => a.startsWith(`${name}=`));
  return pref ? pref.slice(name.length + 1) : '';
}

const baseUrl = (argValue('--base') || process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const opsPasscode = argValue('--passcode') || process.env.OPS_PASSCODE || '';
const cronSecret = process.env.CRON_SECRET || '';

interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
}

async function api<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opsPasscode) headers['x-ops-passcode'] = opsPasscode;
  if (cronSecret) headers['x-cron-secret'] = cronSecret;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  return { ok: res.ok, status: res.status, data: data as T };
}

function errorSummary(result: ApiResult): string {
  const err = (result.data as { error?: { code?: string; message?: string } }).error;
  return `HTTP ${result.status}${err?.code ? ` ${err.code}` : ''}${err?.message ? ` — ${err.message}` : ''}`;
}

interface ConversationLite {
  id: string;
  outcome?: string | null;
  stage?: string;
  language?: string;
}

async function startDemo(reasonCode: string, language: string): Promise<ConversationLite | null> {
  const res = await api<{ conversation?: ConversationLite }>('POST', '/api/demo/start', {
    reason_code: reasonCode,
    language,
  });
  if (!res.ok || !res.data.conversation) {
    console.warn(`  ! could not start ${reasonCode}/${language}: ${errorSummary(res)}`);
    return null;
  }
  return res.data.conversation;
}

async function sendDemoMessage(id: string, text: string): Promise<ConversationLite | null> {
  const res = await api<{ conversation?: ConversationLite }>('POST', `/api/demo/${encodeURIComponent(id)}/messages`, { text });
  if (!res.ok) {
    console.warn(`  ! message failed on ${id}: ${errorSummary(res)}`);
    return null;
  }
  return res.data.conversation || null;
}

interface Scenario {
  label: string;
  reasonCode: string;
  language: string;
  run: (conv: ConversationLite) => Promise<{ conv: ConversationLite | null; note: string }>;
}

const SCENARIOS: Scenario[] = [
  {
    label: 'Re-attempt booked (English, confirm-before-write)',
    reasonCode: 'CUSTOMER_NOT_REACHABLE',
    language: 'en',
    run: async (conv) => {
      let cur = await sendDemoMessage(conv.id, 'Tomorrow evening works');
      cur = await sendDemoMessage(conv.id, 'Yes, correct');
      return { conv: cur, note: cur?.outcome ? `outcome: ${cur.outcome}` : 'check agent replies' };
    },
  },
  {
    label: 'Switched to prepaid (Hinglish, COD not ready)',
    reasonCode: 'COD_NOT_READY',
    language: 'hinglish',
    run: async (conv) => {
      let cur = await sendDemoMessage(conv.id, 'Cash nahi hai, online pay kar sakta hoon kya?');
      cur = await sendDemoMessage(conv.id, 'Haan sahi hai');
      return { conv: cur, note: cur?.outcome ? `outcome: ${cur.outcome}` : 'check agent replies' };
    },
  },
  {
    label: 'Address corrected (Hindi, serviceable pincode verified)',
    reasonCode: 'ADDRESS_ISSUE',
    language: 'hi',
    run: async (conv) => {
      let cur = await sendDemoMessage(
        conv.id,
        'पता गलत है। Flat 302, Shanti Apartments, Sector 21, SBI ATM के पास, पिनकोड 560038',
      );
      cur = await sendDemoMessage(conv.id, 'हाँ, सही है');
      return { conv: cur, note: cur?.outcome ? `outcome: ${cur.outcome}` : 'check agent replies' };
    },
  },
  {
    label: 'Return confirmed (Tamil, customer refused delivery)',
    reasonCode: 'CUSTOMER_REFUSED',
    language: 'ta',
    run: async (conv) => {
      let cur = await sendDemoMessage(conv.id, 'இனி வேண்டாம், திருப்பி அனுப்புங்கள்');
      cur = await sendDemoMessage(conv.id, 'ஆம்');
      return { conv: cur, note: cur?.outcome ? `outcome: ${cur.outcome}` : 'check agent replies' };
    },
  },
  {
    label: 'STOP opt-out (written back to TMS, no further messages)',
    reasonCode: 'FUTURE_DELIVERY_REQUESTED',
    language: 'en',
    run: async (conv) => {
      const cur = await sendDemoMessage(conv.id, 'STOP');
      return { conv: cur, note: cur?.outcome ? `outcome: ${cur.outcome}` : 'check agent replies' };
    },
  },
  {
    label: 'Waiting on confirmation (Hinglish, open for ops takeover demo)',
    reasonCode: 'FUTURE_DELIVERY_REQUESTED',
    language: 'hinglish',
    run: async (conv) => {
      const cur = await sendDemoMessage(conv.id, 'Parso shaam ko bhej do');
      return { conv: cur, note: `stage: ${cur?.stage || 'awaiting_confirmation'}` };
    },
  },
  {
    label: 'No reply yet — reminder then ops handoff (uses eval clock hooks)',
    reasonCode: 'CUSTOMER_NOT_REACHABLE',
    language: 'en',
    run: async (conv) => {
      const health = await api<{ eval_hooks_enabled?: boolean }>('GET', '/api/health');
      if (!health.data.eval_hooks_enabled) {
        return { conv, note: 'eval hooks disabled; left open for manual reminder test' };
      }
      const first = await api<{ reminder_sent?: boolean }>('POST', `/api/eval/conversations/${encodeURIComponent(conv.id)}/reminder`, {});
      if (!first.ok) return { conv, note: `reminder hook failed: ${errorSummary(first)}` };
      const second = await api<{ handed_to_ops?: boolean; conversation?: { outcome?: string | null; stage?: string } }>(
        'POST',
        `/api/eval/conversations/${encodeURIComponent(conv.id)}/reminder`,
        {},
      );
      if (!second.ok) return { conv, note: `handoff hook failed: ${errorSummary(second)}` };
      return {
        conv: { ...conv, outcome: second.data.conversation?.outcome ?? 'no_reply', stage: second.data.conversation?.stage ?? 'handoff' },
        note: `reminder_sent=${Boolean(first.data.reminder_sent)} handed_to_ops=${Boolean(second.data.handed_to_ops)}`,
      };
    },
  },
];

async function main(): Promise<void> {
  console.log(`Dellivery NDR Rescue — seeding demo conversations at ${baseUrl}`);
  const health = await api<{ ok?: boolean; store?: string; tms_base_url?: string; eval_hooks_enabled?: boolean }>('GET', '/api/health');
  if (!health.ok) {
    throw new Error(`Target is not healthy (${baseUrl}/api/health): ${errorSummary(health)}`);
  }
  console.log(`Health OK · store=${health.data.store} · eval_hooks=${health.data.eval_hooks_enabled} · tms=${health.data.tms_base_url}`);

  // 1) Pull any new open NDRs from the server TMS feed so the desk has live "awaiting reply" rows too.
  try {
    const imported = await api<{ created?: number; error?: { message?: string } }>('POST', '/api/ops/import', { limit: 6 });
    if (imported.ok) console.log(`Imported ${imported.data.created ?? 0} open NDR(s) from the TMS feed.`);
    else console.warn(`Import skipped: ${errorSummary(imported)}`);
  } catch (err) {
    console.warn(`Import skipped: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2) Curated scenarios through the real sandbox + conversation engine.
  const results: Array<{ label: string; id: string; note: string }> = [];
  for (const scenario of SCENARIOS) {
    console.log(`\n• ${scenario.label}`);
    const conv = await startDemo(scenario.reasonCode, scenario.language);
    if (!conv) continue;
    try {
      const { conv: finalConv, note } = await scenario.run(conv);
      console.log(`  ${conv.id} → ${note}`);
      results.push({ label: scenario.label, id: conv.id, note });
      void finalConv;
    } catch (err) {
      console.warn(`  ! scenario failed: ${err instanceof Error ? err.message : String(err)}`);
      results.push({ label: scenario.label, id: conv.id, note: 'failed part-way — inspect in ops console' });
    }
  }

  // 3) Summary.
  const list = await api<{ total?: number; metrics?: { rescued?: number; awaitingReply?: number } }>('GET', '/api/ops/conversations');
  console.log('\n— Seed summary —');
  for (const r of results) console.log(`  ${r.id.padEnd(28)} ${r.note}`);
  if (list.ok) {
    console.log(`Desk now has ${list.data.total ?? '?'} conversation(s), ${list.data.metrics?.rescued ?? '?'} rescued, ${list.data.metrics?.awaitingReply ?? '?'} awaiting reply.`);
  } else {
    console.log(`Ops list check: ${errorSummary(list)}`);
  }
  console.log(`Open the ops console: ${baseUrl}/`);
  console.log(`Open the customer demo: ${baseUrl}/demo`);
  if (!results.length) {
    throw new Error('No demo conversations could be seeded. Check TMS_API_KEY and network access on the server.');
  }
}

main().catch((err) => {
  console.error(`\nSeed failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
