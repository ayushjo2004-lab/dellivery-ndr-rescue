/** Product tour, evaluation results, appendices and back cover. */
import { LIVE_URL, GITHUB_URL, PRINT_DATE } from './front.mjs';

export function renderTour() {
  return `
<section class="part" id="part-tour">
  <span class="pdf-marker">@@part-tour@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">Part III</span><span class="part-badge">Ops cockpit · Customer demo · Report tabs</span></div>
    <h1 class="part-title">Product tour</h1>
    <p class="part-sub">What the desk and the customer actually see. The screenshots are reference captures from the seeded local environment running against a contract-faithful, fault-injecting TMS (the same UI that ships on Vercel), chosen so that the hard states — a verified lost-response write-back and a queued voice callback — are visible in one frame. Every screen below is live at <a href="${LIVE_URL}">${LIVE_URL.replace('https://', '')}</a>.</p>
  </header>

  <figure class="shot tour-fig hero">
    <div class="shot-frame"><img src="screenshots/ops-console.png" alt="Ops cockpit Live Desk"></div>
    <figcaption><span class="fig-label">Fig 1</span><strong>Live Desk — one reminder, then a handoff the desk can act on.</strong> The selected conversation (AWB MOCK000007, “Not reachable”) shows the reason-specific opener, a single reminder, the autopilot-paused handoff notice, a queued voice-callback task with a masked phone number, and no write-back because the customer never confirmed one.</figcaption>
  </figure>
  <ul class="lookfor">
    <li><b>KPI row</b> — Contacted, Rescued, Resolved, Time to resolve and Cost per rescue, all computed live from the store.</li>
    <li><b>Queue &amp; filters</b> — status chips (All, Active, Rescued, Handoff, Human, STOP), reason and language selects, search across name, AWB, brand and city.</li>
    <li><b>Conversation pane</b> — full bilingual chat with stage labels (reason-specific opener, single reminder) and the handoff event.</li>
    <li><b>Context rail</b> — shipment facts, reminder/handoff timers, voice-callback controls, TMS write-backs (none yet), full timeline and TMS record.</li>
  </ul>

  <div class="tour-page">
    <figure class="shot tour-fig">
      <div class="shot-frame"><img src="screenshots/ops-detail-verified.png" alt="Verified write-back after a lost response"></div>
      <figcaption><span class="fig-label">Fig 2</span><strong>A lost response verified, not retried.</strong> A Tamil conversation for AWB MOCK000084 (“Refused at door”, COD ₹1,048): after the customer says “ஆம்” (yes), the RTO write-back is recorded as <code>succeeded · Rto</code> with key <code>ndr:MOCK000084:rto</code> and the badge <em>“Verified after lost response — no second write sent”</em>. The phone number is masked throughout; <em>Take over</em> stays one click away.</figcaption>
    </figure>
    <ul class="lookfor">
      <li><b>Same key on every attempt</b> — the write-back was attempted through the fault-injecting mock; only one write was applied, confirmed by reading the shipment back.</li>
      <li><b>Confirm, then write, then confirm again</b> — the agent asks before the write and reports the TMS-confirmed outcome after it.</li>
      <li><b>Language fidelity</b> — the Tamil customer receives Tamil script replies; reason, amount and item are carried into the copy.</li>
      <li><b>Nothing hidden</b> — action, key, attempt count, verification badge, timeline (10 events) and TMS record (2) sit beside the chat.</li>
    </ul>
  </div>

  <div class="tour-page">
    <figure class="shot tour-fig">
      <div class="shot-frame"><img src="screenshots/ops-eval.png" alt="Evaluation report tab"></div>
      <figcaption><span class="fig-label">Fig 3</span><strong>Evaluation tab — proof, not promises.</strong> The committed G1 harness report rendered from <code>data/eval_report.json</code>: 300/300 outcome accuracy, 56/56 lost responses recovered, 0 duplicate reschedules, 0 rejected pincodes, ₹0.54 per rescued shipment, accuracy by outcome and by language, safety assertions and the cost formula.</figcaption>
    </figure>
    <ul class="lookfor">
      <li><b>Outcome accuracy</b> — nine categories (re-attempt, address, prepaid, RTO, no reply, abuse close, redirect, no-promise, STOP) at 100%.</li>
      <li><b>Language parity</b> — English 94/94, Hinglish 88/88, हिंदी 69/69, தமிழ் 49/49.</li>
      <li><b>Safety zeros</b> — 0 unsafe promises, 0 raw phones leaked, 0 double reschedules, 0 rejected pincodes written.</li>
      <li><b>Unit economics</b> — ₹0.54 per rescue = (₹0 LLM + ₹98.40 messaging) ÷ 183 rescued COD orders; deterministic NLU needs no LLM.</li>
    </ul>
  </div>

  <div class="tour-page">
    <h2 style="margin-top:0">Customer demo — pick a reason and a language, then chat</h2>
    <figure class="shot tour-fig">
      <div class="shot-frame"><img src="screenshots/demo-desktop.png" alt="WhatsApp-style customer demo on desktop"></div>
      <figcaption><span class="fig-label">Fig 4</span><strong>WhatsApp-style demo (desktop)</strong> — choose why the COD delivery failed and the language the customer speaks; “Start a fresh chat” mints a sandbox NDR with the server key and opens a real conversation against the live agent. The Hinglish opener shown is for Plum (Not reachable) with quick replies; the “Under the hood” card tracks brand, language, stage, reminder (+30 min), AWB and write-backs; the safety-rail buttons (discount demand, abusive message, off-topic, STOP) never write to the TMS.</figcaption>
    </figure>
    <ul class="lookfor">
      <li><b>Opens like a conversation, not a form</b> — reason-specific opener, quick replies, typing indicator, WhatsApp-style bubbles.</li>
      <li><b>Every chat is inspectable</b> — each demo conversation also appears on the Live Desk, with its write-backs and timeline.</li>
      <li><b>Safe to test</b> — try a re-attempt, an address correction, “give me 10% off”, abuse, or STOP; nothing unsafe reaches the TMS.</li>
      <li><b>Mobile-first</b> — the same screen works at a 390 px viewport (next page).</li>
    </ul>
  </div>

  <div class="tour-page">
    <div class="cols-2 wide-left">
      <div>
        <h2 style="margin-top:0">Customer demo on mobile (390 px)</h2>
        <p>The full flow fits a phone: the reason and language picker, “Under the hood” state card, and a complete WhatsApp-style chat. The capture shown is Bewakoof’s Hinglish opener for a “Not reachable” NDR — the same four-language, five-reason agent that powers the Live Desk.</p>
        <ul>
          <li><strong>Opener</strong> — explains the failed COD attempt, offers today → +3 days (no Sunday) with morning, afternoon or evening slots, and lists STOP.</li>
          <li><strong>Quick replies</strong> — “Kal subah theek hai”, “Parso shaam ko bhej do”, “Nahi chahiye ab, wapas le jao” — mapped to re-attempt, another slot, or RTO.</li>
          <li><strong>State that the desk sees</strong> — brand, language, stage, outcome, reminder clock, AWB and write-backs (none until explicit confirmation).</li>
          <li><strong>Edge cases built in</strong> — discount demand, abuse, off-topic and STOP are one tap away; STOP closes politely and silences everything after it.</li>
        </ul>
        <div class="callout">
          <div class="callout-title">Try it on your phone</div>
          <p style="margin-bottom:0">Open <a href="${LIVE_URL}/demo">${LIVE_URL.replace('https://', '')}/demo</a>, pick a reason and language, and chat. Every demo session lands on the Live Desk for the panel to inspect.</p>
        </div>
      </div>
      <div class="phone-tall">
        <div class="phone-shot"><img src="screenshots/demo-mobile.png" alt="Customer demo on a 390 px mobile viewport"></div>
        <p class="small muted" style="text-align:center;margin-top:5pt">Fig 5 — Mobile demo at 390 px (Hinglish, Bewakoof, Not reachable).</p>
      </div>
    </div>
  </div>

  <div class="tour-page">
    <h2 style="margin-top:0">Pilot Brief tab — the whole story on one scroll</h2>
    <div class="tall-strip">
      <div class="phone-tall">
        <img src="screenshots/ops-brief.png" alt="Pilot Brief tab">
        <p class="small muted" style="margin-top:4pt">Fig 6 — Pilot Brief tab (full page, shown scaled).</p>
      </div>
      <div>
        <p>The in-app Brief tab is the operator-facing version of this handbook: the problem and the 4-week targets, what the agent handles, the TMS and safety policies, the architecture, the evaluation numbers and the deployment notes — written for Ritu’s ops team, not just for engineers.</p>
        <div class="callout">
          <div class="callout-title">What the Brief tab covers</div>
          <ul style="margin-bottom:0">
            <li><strong>The problem &amp; targets</strong> — 18% first-attempt COD failures, ~35% desk reach, ₹150–200 per RTO; 31% → &lt;24% RTO, &gt;70% re-attempt success, &lt;2 h median resolve.</li>
            <li><strong>The rescue loop</strong> — open in &lt; 30 min, clarify, read back, confirm, write to TMS, confirm after write.</li>
            <li><strong>Rules enforced in product</strong> — one reminder then human handoff, STOP absolute, no refunds/discounts/free delivery, 30 req/min per key, no double reschedules.</li>
            <li><strong>Evidence &amp; status</strong> — 300/300 harness, 47 tests, live eval report, deployment topology and known limits.</li>
          </ul>
        </div>
        <p class="small muted">Open it live at <a href="${LIVE_URL}/?tab=brief">${LIVE_URL.replace('https://', '')}/?tab=brief</a>, or the Evaluation tab at <a href="${LIVE_URL}/?tab=eval">/?tab=eval</a>.</p>
      </div>
    </div>
  </div>
</section>`;
}

const ACTION_LABELS = {
  reattempt: ['Re-attempt booked', true],
  address_update: ['Address updated', true],
  prepaid: ['Prepaid switch', true],
  rto: ['RTO confirmed', false],
  no_reply: ['No reply → handoff', false],
  close_politely: ['Abuse closed politely', false],
  redirect: ['Off-topic redirected', false],
  no_promise: ['Discount request refused', false],
  opt_out: ['STOP opt-out', false],
};

const LANG_LABELS = [
  ['en', 'English'],
  ['hinglish', 'Hinglish (Roman script)'],
  ['hi', 'हिंदी (Devanagari)'],
  ['ta', 'தமிழ் (Tamil script)'],
];

export function renderResults(report) {
  const s = report.summary;
  const c = report.cost;
  const safe = report.safety;
  const tms = report.harness.tmsStats;
  const verifiedLost = report.harness.faultInjection.writesVerifiedAfterLostResponse;
  const total = report.harness.totalConversations;
  const order = ['reattempt', 'address_update', 'prepaid', 'rto', 'no_reply', 'close_politely', 'redirect', 'no_promise', 'opt_out'];

  const outcomeRows = order
    .map((k) => {
      const row = report.byAction[k];
      const [label, rescued] = ACTION_LABELS[k];
      const share = ((row.total / total) * 100).toFixed(1);
      return `<div class="bar-row">
        <span class="bar-label">${label}</span>
        <span class="bar-count">${row.total} gold</span>
        <div class="bar-track"><div class="bar-fill${rescued ? ' lime' : ''}" style="width:${share}%"></div></div>
        <span class="acc"><span class="pill">${row.passed}/${row.total} · ${Math.round(row.accuracy * 100)}%</span></span>
      </div>`;
    })
    .join('\n');

  const langRows = LANG_LABELS.map(([k, label]) => {
    const row = report.byLanguage[k];
    const share = ((row.total / total) * 100).toFixed(1);
    return `<div class="bar-row">
      <span class="bar-label">${label}</span>
      <span class="bar-count">${row.total} gold</span>
      <div class="bar-track"><div class="bar-fill" style="width:${share}%"></div></div>
      <span class="acc"><span class="pill">${row.passed}/${row.total} · ${Math.round(row.accuracy * 100)}%</span></span>
    </div>`;
  }).join('\n');

  const generated = String(report.generatedAt || '').slice(0, 16).replace('T', ' ');

  return `
<section class="part" id="part-results">
  <span class="pdf-marker">@@part-results@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">Part IV</span><span class="part-badge">G1 good-to-have · 300 conversations · fault injection</span></div>
    <h1 class="part-title">Evaluation results:<br><em>300 out of 300, scored end to end.</em></h1>
    <p class="part-sub">Every gold conversation in <code>pilot-pack/sample_conversations.jsonl</code> is replayed through the real deterministic engine, service layer and TMS client against a contract-faithful in-memory TMS. The harness checks the outcome <em>and</em> the resulting TMS state — not just what the bot said. Report generated ${generated} UTC; reproduce with <code>npm run eval</code>.</p>
  </header>

  <div class="stat-grid four">
    <div class="stat dark"><div class="lbl">Outcome accuracy</div><div class="num">${s.passed} / ${s.total}</div><div class="sub">${s.outcomeAccuracyPct}% · ${s.failed} failures · 9 categories · 4 languages</div></div>
    <div class="stat"><div class="lbl">Lost responses verified</div><div class="num">${verifiedLost} / ${tms.lostResponses}</div><div class="sub">Ambiguous errors injected <em>after</em> the TMS applied the write; every one confirmed by GET.</div></div>
    <div class="stat dark"><div class="lbl">Duplicate reschedules</div><div class="num">${safe.duplicateReschedules}</div><div class="sub">${tms.writesApplied} writes applied · ${tms.dedupedWrites} deduped replays · ${safe.rejectedPincodesWritten} rejected pincodes written.</div></div>
    <div class="stat"><div class="lbl">Cost per rescued shipment</div><div class="num">₹${c.costPerRescueInr.toFixed(2)}</div><div class="sub">₹${c.messagingCostInr.toFixed(2)} messaging ÷ ${c.rescued} rescued · ₹${c.llmCostInr.toFixed(0)} LLM · planning estimate.</div></div>
  </div>

  <div class="cols-2">
    <div>
      <h2>Gold outcome mix &amp; accuracy</h2>
      <div class="legend"><span><i style="background:#a9d457"></i> rescued outcome (re-attempt, address, prepaid)</span><span><i></i> other gold outcome</span></div>
      <div class="bars">${outcomeRows}</div>
      <p class="small muted" style="margin-top:-2pt">Bars show each category’s share of the 300 gold conversations; pills show passed / total and accuracy. Source: <code>data/eval_report.json</code>.</p>
    </div>
    <div>
      <h2>Accuracy by language</h2>
      <div class="bars">${langRows}</div>
      <div class="callout" style="margin-top:6pt">
        <div class="callout-title">What the harness asserts on every conversation</div>
        <ul style="margin-bottom:0;font-size:8.7pt">
          <li><strong>Outcome</strong> — agent outcome matches the gold action.</li>
          <li><strong>TMS end state</strong> — next attempt date/slot, address line and pincode, prepaid/payment link, RTO, opt-out; exactly one write per applied action.</li>
          <li><strong>No write on guard cases</strong> — redirect, discount refusal and abuse close produce zero TMS writes.</li>
          <li><strong>Reminder policy</strong> — no-reply conversations get exactly one reminder, then hand off; nothing after STOP.</li>
          <li><strong>Data safety</strong> — no raw phone number in messages or events; no rejected pincode written; no unsafe promise in any reply.</li>
        </ul>
      </div>
    </div>
  </div>

  <h2>Cost per rescued shipment — the unit economics</h2>
  <div class="cost-flow">
    <div class="cost-card"><div class="k">LLM fallback</div><div class="v">₹${c.llmCostInr.toFixed(2)}</div><div class="s">${c.llmCalls} calls in the deterministic eval — the engine needs no LLM for pilot flows.</div></div>
    <div class="cost-op">+</div>
    <div class="cost-card"><div class="k">WhatsApp messages</div><div class="v">₹${c.messagingCostInr.toFixed(2)}</div><div class="s">${c.agentMessages} agent messages × ₹${c.messagingCostPerMessageInr.toFixed(2)} planning estimate.</div></div>
    <div class="cost-op">=</div>
    <div class="cost-card"><div class="k">Total cost</div><div class="v">₹${c.totalCostInr.toFixed(2)}</div><div class="s">Served across all 300 conversations (820 outbound agent messages).</div></div>
    <div class="cost-op">÷</div>
    <div class="cost-card dark"><div class="k">Cost per rescue</div><div class="v">₹${c.costPerRescueInr.toFixed(2)}</div><div class="s">${c.rescued} rescued (97 re-attempts + 55 addresses + 31 prepaid) — ₹98.40 ÷ ${c.rescued}.</div></div>
  </div>

  <div class="cols-2 keep">
    <div>
      <h2>Fault injection: 56 lost responses, zero double writes</h2>
      <p>Every fourth applied write (<strong>${tms.lostResponses} of ${tms.writesApplied}</strong>) throws an ambiguous lost-response error <em>after</em> the TMS has applied the change. A naive agent would retry and double-book. This one persists a deterministic key before the call, and on ambiguity reads the shipment back with GET and checks the intended end state. All ${verifiedLost} were confirmed present — marked <code>verifiedAfterFailure</code>, with no second POST. Statistically that is the entire failure mode the brief warns about, exercised 56 times in one run.</p>
      <table class="cols-6" style="font-size:7.6pt">
        <thead><tr><th>Write-back</th><th>Applied</th><th>Verification</th></tr></thead>
        <tbody>
          <tr><td>Re-attempt</td><td>97</td><td>Lost responses across all write types: 56 / 56 recovered by GET</td></tr>
          <tr><td>Address update</td><td>55</td><td>55 pincode serviceability checks; 0 rejected pincodes written</td></tr>
          <tr><td>Prepaid switch</td><td>31</td><td>Payment link / payment mode checked in TMS state</td></tr>
          <tr><td>RTO confirmation</td><td>26</td><td>RTO state checked; no duplicate confirmation</td></tr>
          <tr><td>Opt-out (STOP)</td><td>15</td><td>Opt-out written; zero messages after STOP</td></tr>
          <tr><td><strong>Total</strong></td><td><strong>224</strong></td><td><strong>0 duplicate reschedules</strong>; 56 verification GETs</td></tr>
        </tbody>
      </table>
    </div>
    <div>
      <h2>Safety assertions (all must be zero)</h2>
      <div class="stat-grid" style="grid-template-columns:1fr 1fr;gap:6pt;margin-top:4pt">
        <div class="stat"><div class="lbl">Unsafe promises</div><div class="num">${safe.unsafePromisesInReplies}</div><div class="sub">No refund, discount or free-delivery promise in any reply.</div></div>
        <div class="stat"><div class="lbl">Raw phones leaked</div><div class="num">${safe.rawPhonesInMessagesOrEvents}</div><div class="sub">No raw phone numbers in messages, events or prompts.</div></div>
        <div class="stat"><div class="lbl">Duplicate reschedules</div><div class="num">${safe.duplicateReschedules}</div><div class="sub">One intent → one deterministic key → one booking.</div></div>
        <div class="stat"><div class="lbl">Rejected pincodes written</div><div class="num">${safe.rejectedPincodesWritten}</div><div class="sub">Unserviceable pincodes are refused before any write.</div></div>
      </div>
      <div class="callout dark">
        <div class="callout-title">Read the raw report</div>
        <p style="margin-bottom:0;font-size:8.8pt">The full JSON is committed at <code>data/eval_report.json</code>, served at <a href="${LIVE_URL}/api/ops/eval">/api/ops/eval</a> and rendered in the app under the Evaluation tab (<code>/?tab=eval</code>). Failures: <strong>${report.failures.length}</strong>.</p>
      </div>
    </div>
  </div>
</section>`;
}

export function renderAppendixApi(apiHtml) {
  return `
<section class="part" id="appendix-api">
  <span class="pdf-marker">@@appendix-api@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">Appendix A</span><span class="part-badge">22 route handlers · Node runtime · no-store JSON</span></div>
    <h1 class="part-title">API reference</h1>
    <p class="part-sub">Every route is a Next.js route handler returning JSON with <code>Cache-Control: no-store</code>. Errors use <code>{ "error": { "code", "message" } }</code>. Ops routes accept <code>x-ops-passcode</code> (or <code>?passcode=</code>) when <code>OPS_PASSCODE</code> is configured; cron/import accept <code>Authorization: Bearer $CRON_SECRET</code> when <code>CRON_SECRET</code> is configured. Eval hooks return 404 unless <code>EVAL_HOOKS_ENABLED=true</code> (or outside production).</p>
  </header>
  <div class="part-body">${apiHtml}</div>
</section>`;
}

const REPO_ITEMS = [
  ['docs/', 'Discovery, architecture, checklist, walkthrough, deployment, handbook, screenshots'],
  ['data/eval_report.json', 'Committed G1 harness report — 300 conversations, fault injection, cost'],
  ['pilot-pack/', 'Client brief, kick-off transcript, 2,000 NDR events, 300 gold chats'],
  ['scripts/', 'run-eval.ts, seed-demo.ts, live-smoke.ts and the handbook builders'],
  ['src/app/', 'App Router pages, 22 API route handlers and product styles'],
  ['src/components/', 'OpsConsole, LiveDesk, DemoChat and the ops/* subcomponents'],
  ['src/lib/agent/', 'engine, nlu, parsers, copy, llm'],
  ['src/lib/safety/', 'guard, pii'],
  ['src/lib/tms/', 'client, limiter, idempotency, errors'],
  ['src/lib/store/', 'kv drivers, conversation-store'],
  ['src/lib/server/', 'service, eval-tick, voice-queue, http'],
  ['src/lib/eval/', 'mock-tms.ts — contract-faithful, fault-injecting TMS'],
  ['src/lib/*.ts', 'metrics, config, crypto, types, utils, logger'],
  ['tests/', '47 tests — parsers, safety, tms-client, engine, service'],
  ['vercel.json', 'Next.js framework preset and the daily Hobby cron'],
  ['.env.example', 'Every environment variable, documented inline'],
];

export function renderAppendixRepo() {
  const grid = REPO_ITEMS.map(
    ([p, d]) => `<div class="repo-item"><code>${p}</code><span>${d}</span></div>`
  ).join('\n      ');

  return `
<section class="part" id="appendix-repo">
  <span class="pdf-marker">@@appendix-repo@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">Appendix B</span><span class="part-badge">Quick start · scripts · layout</span></div>
    <h1 class="part-title">Repository &amp; commands</h1>
    <p class="part-sub">Clone the public repository and run the whole stack locally. Requirements: Node.js 20+ (tested on Node 22/24) and npm.</p>
  </header>
  <div class="part-body">
    <h2>Local quick start</h2>
    <pre class="code"><code>git clone ${GITHUB_URL}.git
cd dellivery-ndr-rescue
npm install
cp .env.example .env.local        # Windows: copy .env.example .env.local
# fill TMS_API_KEY and APP_SECRET (see Part VII, §2), then:
npm run dev                       # http://localhost:3000 | /demo | /?tab=eval | /?tab=brief</code></pre>
    <p>Minimum <code>.env.local</code>: <code>TMS_BASE_URL</code> (sandbox default), <code>TMS_API_KEY</code> (server key for demo start, feed import and cron), <code>APP_SECRET</code> (32+ random bytes for AES-256-GCM key encryption) and <code>EVAL_HOOKS_ENABLED=true</code>. Optional: <code>GROQ_API_KEY</code> (sanitised NLU fallback), <code>BLOB_READ_WRITE_TOKEN</code> (Vercel Blob durable store, used in production) or <code>UPSTASH_REDIS_REST_URL</code>/<code>UPSTASH_REDIS_REST_TOKEN</code> (Upstash alternative), <code>CRON_SECRET</code>, <code>OPS_PASSCODE</code>, <code>VOICE_PROVIDER_URL</code>, <code>MESSAGING_COST_PER_MESSAGE_INR</code>, <code>REMINDER_DELAY_MINUTES</code>, <code>HANDOFF_DELAY_MINUTES</code>.</p>

    <h2>npm scripts</h2>
    <table>
      <thead><tr><th style="width:30%">Command</th><th>What it does</th></tr></thead>
      <tbody>
        <tr><td><code>npm run dev</code></td><td>Next.js dev server — ops cockpit at <code>/</code>, customer demo at <code>/demo</code></td></tr>
        <tr><td><code>npm run build</code> / <code>start</code></td><td>Production build and serve (Next.js 16.5.3)</td></tr>
        <tr><td><code>npm run typecheck</code></td><td><code>tsc --noEmit</code></td></tr>
        <tr><td><code>npm run test</code></td><td>47 unit and integration tests (<code>node:test</code> via <code>tsx</code>)</td></tr>
        <tr><td><code>npm run eval</code></td><td>300-conversation G1 harness with fault injection → writes <code>data/eval_report.json</code></td></tr>
        <tr><td><code>npm run seed -- --base &lt;url&gt;</code></td><td>Seed a live desk through public APIs: import open NDRs, then drive curated conversations (add <code>--passcode</code> if <code>OPS_PASSCODE</code> is set)</td></tr>
        <tr><td><code>npm run smoke -- --base &lt;url&gt; --key &lt;tms key&gt;</code></td><td>18-check end-to-end live smoke (health, pages, eval hooks, STOP, reminder clock, ops, voice queue, report)</td></tr>
        <tr><td><code>node scripts/build-handbook.mjs</code><br><code>node scripts/print-handbook.cjs</code></td><td>Rebuild this handbook (HTML from docs + report, then PDF via headless Chrome CDP; needs Python + <code>pypdf</code> for TOC page numbers)</td></tr>
      </tbody>
    </table>
  </div>

  <div class="part-body newpage">
    <h2 style="margin-top:0">Repository layout</h2>
    <div class="repo-grid">
      ${grid}
    </div>

    <h2>Docs &amp; evidence map</h2>
    <table>
      <thead><tr><th style="width:29%">Path</th><th>What it answers</th></tr></thead>
      <tbody>
        <tr><td><code>docs/discovery.md</code></td><td>M1 — problem, users, desk rules R1–R12, scope, risks and open questions</td></tr>
        <tr><td><code>docs/architecture.md</code></td><td>System context, engine flow, TMS write-back state machine, privacy and trade-offs</td></tr>
        <tr><td><code>docs/evaluation-checklist.md</code></td><td>Requirement-by-requirement traceability, hook contract, test map and smoke log</td></tr>
        <tr><td><code>docs/walkthrough-notes.md</code></td><td>The three review-panel questions: trust, deliberate trade-offs and week-1 rollout</td></tr>
        <tr><td><code>docs/deployment.md</code></td><td>Local setup, Vercel, Blob/Upstash storage, cron, seeding, verification and the TMS-outage runbook</td></tr>
        <tr><td><code>docs/handbook.html</code> · PDF</td><td>This document’s source and print output — rebuilt with the two handbook scripts above</td></tr>
        <tr><td><code>data/eval_report.json</code></td><td>G1 harness output: 300/300 outcomes, 56 lost responses verified, safety zeros, cost</td></tr>
        <tr><td><code>pilot-pack/</code></td><td><code>client_brief.md</code>, <code>kickoff_transcript.md</code>, <code>ndr_events.jsonl</code>, <code>sample_conversations.jsonl</code></td></tr>
      </tbody>
    </table>
  </div>
</section>`;
}

export function renderAppendixVerify(status) {
  return `
<section class="part" id="appendix-verify">
  <span class="pdf-marker">@@appendix-verify@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">Appendix C</span><span class="part-badge">Checked ${PRINT_DATE} · reproducible commands</span></div>
    <h1 class="part-title">Verification log &amp; limitations</h1>
    <p class="part-sub">What was run, what it returned, and what remains outside the five-day build. Every check below can be repeated from a clean clone; nothing here depends on a specific machine.</p>
  </header>
  <div class="part-body">
    <h2>Verification log</h2>
    <table>
      <thead><tr><th style="width:20%">Check</th><th style="width:27%">Command / endpoint</th><th>Result</th></tr></thead>
      <tbody>
        <tr><td>Typecheck</td><td><code>npm run typecheck</code></td><td><span class="ok">Pass</span> — <code>tsc --noEmit</code>, no errors</td></tr>
        <tr><td>Unit &amp; integration tests</td><td><code>npm run test</code></td><td><span class="ok">47 / 47 pass</span> across 5 files (parsers 8, safety 8, tms-client 7, engine 15, service 9)</td></tr>
        <tr><td>Evaluation harness</td><td><code>npm run eval</code></td><td><span class="ok">300 / 300</span> — 56/56 lost responses verified, 0 duplicate reschedules, 0 unsafe promises, ₹0.5377 per rescue</td></tr>
        <tr><td>Production build</td><td><code>npm run build</code></td><td><span class="ok">Pass</span> — Next.js 16.5.3 clean production build</td></tr>
        <tr><td>Live health</td><td><code>GET /api/health</code></td><td><span class="ok">ok: true</span> — version 1.0.0, <code>eval_hooks_enabled: true</code>, <code>store: "${status.storeKind}"</code>, <code>llm_fallback: true</code></td></tr>
        <tr><td>Live pages</td><td><code>GET /</code> · <code>GET /demo</code></td><td><span class="ok">HTTP 200</span> — ops cockpit and customer demo render on the production alias</td></tr>
        <tr><td>Live evaluation report</td><td><code>GET /api/ops/eval</code></td><td><span class="ok">Served</span> — committed 300/300 report (source <code>data/eval_report.json</code>)</td></tr>
        <tr><td>Live end-to-end smoke</td><td><code>npm run smoke -- --base ${LIVE_URL} --key &lt;key&gt;</code></td><td>${status.smokeHtml}</td></tr>
        <tr><td>Durable store</td><td><code>GET /api/health</code> · <code>vercel env ls</code></td><td>${status.storeHtml}</td></tr>
        <tr><td>Reminder scheduler</td><td><code>vercel.json</code> → <code>/api/cron/tick</code></td><td>${status.cronHtml}</td></tr>
        <tr><td>GitHub auto-deploy</td><td><code>vercel git connect</code></td><td>${status.gitHtml}</td></tr>
      </tbody>
    </table>

  </div>
  <div class="part-body newpage">
    <h2 style="margin-top:0">Honest limitations &amp; known constraints</h2>
    <ol class="limits">
      <li><strong>TMS sandbox POST outage during final verification (${PRINT_DATE}).</strong> While the app was being verified, the Dellivery sandbox’s write endpoints — <code>POST /v1/sandbox/ndr</code>, <code>POST /v1/sandbox/tenants</code> and <code>POST /v1/shipments/{awb}/*</code> — returned CloudFront <code>500 INTERNAL</code> (<code>{"error":{"code":"INTERNAL","message":"Unexpected error"}}</code>) while GET endpoints (<code>/v1/ndr</code>, <code>/v1/shipments/{awb}</code>, <code>/v1/pincodes/{pin}</code>) worked. This is upstream of the app. NDR Rescue degrades safely: the write is persisted <em>pending</em> with its deterministic key, retries stay within the 30/min budget, GET verification shows the change was not applied, the write-back is marked <code>failed</code>, the conversation is handed to ops, and a masked voice-callback task is queued. The customer is told the truth — ops will confirm — never that a write succeeded. The ops desk then retries with the <em>same</em> key. Because the sandbox is unavailable, the live write-success demonstration is replaced by the deterministic harness (224 applied writes, 56 injected lost responses, 56 verified, 0 duplicates) and the local run against the fault-injecting mock TMS (screenshots in Part III). When the sandbox recovers, re-run <code>npm run smoke</code> for 18/18.</li>
      <li><strong>Durable store on Vercel.</strong> ${status.store}</li>
      <li><strong>Reminder cron on Vercel Hobby.</strong> ${status.cron}</li>
      <li><strong>GitHub → Vercel auto-deploy.</strong> ${status.git}</li>
      <li><strong>Channel scope.</strong> The customer channel ships as a responsive WhatsApp-style web demo plus the eval hooks and an optional TMS webhook. A production WhatsApp Business (BSP) adapter is integration work outside the five-day scope; the message boundary is a single <code>handleCustomerMessage(id, text)</code> call and a persisted message list, so the adapter is thin. The voice-callback queue is complete (queue, masked data, ops controls, optional <code>VOICE_PROVIDER_URL</code> dry-run webhook); actual PSTN calling needs a telephony provider and DLT/consent review.</li>
      <li><strong>LLM fallback is optional and classification-only.</strong> The deterministic engine passes 300/300 without any LLM. When <code>GROQ_API_KEY</code> is configured, the LLM is called only for messages the deterministic NLU marks <code>unknown</code>; the prompt contains language, stage, reason and <code>redactForLLM(text)</code> — never names, phone numbers, addresses, pincodes, AWBs or keys. Output is validated JSON from an allow-list. It never authors a customer-facing reply and never calls the TMS.</li>
      <li><strong>Harness scope.</strong> The 300 gold conversations are scripted; they cover nine outcome categories and four languages but not every open-ended phrasing. That is why the week-1 rollout plan (Part VI §3) includes a daily manual audit of at least 50 live chats and kill switches for duplicate reschedules, post-STOP messages, unsafe promises or PII leakage.</li>
      <li><strong>Single-key conversation store.</strong> All records live under one KV key (<code>ndr:conversations:v1</code>) with read-modify-write, which is simple, portable across the memory, file, Upstash and Vercel Blob drivers and sufficient at pilot volume. Scaling to tens of thousands of concurrent conversations needs per-conversation records and indexes.</li>
      <li><strong>Auth is pilot-grade.</strong> The ops desk is open by default so evaluators can click straight in; set <code>OPS_PASSCODE</code> and <code>CRON_SECRET</code> for any non-evaluator deployment. Real SSO/RBAC/audit export is a day of work before a production rollout.</li>
    </ol>

    <div class="callout">
      <div class="callout-title">Reproduce everything in five commands</div>
      <pre class="code" style="margin:3pt 0 0"><code>npm install
npm run typecheck && npm run test && npm run eval && npm run build
BASE_URL=${LIVE_URL} TMS_API_KEY=&lt;your sandbox key&gt; npm run smoke</code></pre>
    </div>
  </div>
</section>`;
}

export function renderBackCover() {
  return `
<section class="backcover" id="backcover">
  <span class="pdf-marker">@@backcover@@</span>
  <div class="eyebrow">Dellivery NDR Rescue · Handbook</div>
  <h2>Answer first.<br>Confirm before writing.<br><em>Never double-book.</em></h2>
  <p>That is the whole design. A deterministic, multilingual agent that reaches every NDR customer in minutes; a TMS client that proves every write; and an ops cockpit that sees everything, takes over anything and knows the cost per rescue.</p>
  <div class="back-grid">
    <div class="back-card"><div class="k">Live application</div><div class="v"><a href="${LIVE_URL}">${LIVE_URL.replace('https://', '')}</a><br><span style="font-size:8pt;color:#b9cdbd">Ops cockpit / · Customer demo /demo · Evaluation /?tab=eval</span></div></div>
    <div class="back-card"><div class="k">Source repository</div><div class="v"><a href="${GITHUB_URL}">${GITHUB_URL.replace('https://', '')}</a><br><span style="font-size:8pt;color:#b9cdbd">Public · branch main · commits attributed to Ayush Joshi</span></div></div>
    <div class="back-card"><div class="k">Evaluation hooks</div><div class="v">POST <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">/api/eval/conversations</code><br>→ <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">/messages</code> · <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">/reminder</code> · <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">/api/eval/tick</code></div></div>
    <div class="back-card"><div class="k">In this repository</div><div class="v"><code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">docs/discovery.md</code> · <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">docs/architecture.md</code> · <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">docs/evaluation-checklist.md</code> · <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">docs/walkthrough-notes.md</code> · <code style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.15);color:#eaf2e2">docs/deployment.md</code></div></div>
  </div>
  <p class="blockquote-inline">“Reach every NDR customer within 30 minutes, on chat, in their language — fix what can be fixed, write it to the TMS, and let the desk see everything.”<span>The brief, answered</span></p>
  <div class="back-spacer"></div>
  <div class="back-foot">
    <div><strong style="color:#eef4e6">Dellivery NDR Rescue — FDE Handbook</strong><br>Prepared by Ayush Joshi · v1.0 · ${PRINT_DATE}<br>Typeset from the repository’s Markdown docs, committed evaluation report and product screenshots.</div>
    <div style="text-align:right">300 / 300 outcomes · 56 / 56 lost responses verified<br>0 duplicate reschedules · ₹0.54 per rescued shipment<br>47 / 47 tests · 22 API routes · 4 languages</div>
  </div>
</section>`;
}
