/** Cover, contents and executive summary for the handbook. */

export const LIVE_URL = 'https://dellivery-ndr-rescue-six-zeta.vercel.app';
export const GITHUB_URL = 'https://github.com/ayushjo2004-lab/dellivery-ndr-rescue';
export const PRINT_DATE = '26 December 2026';

export const TOC = [
  { id: 'exec', kicker: 'Summary', title: 'Executive summary', desc: 'The brief, what shipped and the numbers at a glance' },
  { id: 'part-discovery', kicker: 'Part I', title: 'Discovery', desc: 'What the desk needs, the rules the TMS enforces, scope and risks' },
  { id: 'part-architecture', kicker: 'Part II', title: 'Architecture', desc: 'System context, engine, write-back safety, privacy and trade-offs' },
  { id: 'part-tour', kicker: 'Part III', title: 'Product tour', desc: 'Ops cockpit, verified write-back, evaluation tab, customer demo, brief' },
  { id: 'part-results', kicker: 'Part IV', title: 'Evaluation results', desc: 'The 300-conversation harness: accuracy, fault injection, safety, cost' },
  { id: 'part-checklist', kicker: 'Part V', title: 'Evaluation checklist', desc: 'Every mandatory, good-to-have and bonus item traced to evidence' },
  { id: 'part-walkthrough', kicker: 'Part VI', title: 'Walkthrough answers', desc: 'Trust with a wrong reschedule, scoping trade-offs, week-1 rollout' },
  { id: 'part-deployment', kicker: 'Part VII', title: 'Deployment & operations', desc: 'Local setup, Vercel, Blob storage, cron, seeding and outage runbook' },
  { id: 'appendix-api', kicker: 'Appendix A', title: 'API reference', desc: 'Eval hooks, ops, demo, health, cron and webhook routes' },
  { id: 'appendix-repo', kicker: 'Appendix B', title: 'Repository & commands', desc: 'Quick start, npm scripts and the repository layout' },
  { id: 'appendix-verify', kicker: 'Appendix C', title: 'Verification log & limitations', desc: 'Checks run, results observed and honest known gaps' },
];

function lockupSvg() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7h11v9.5h-11z"/><path d="M13.5 10.2h4.1l3.4 3.3v3h-7.5z"/><circle cx="6.6" cy="18.4" r="1.9"/><circle cx="17" cy="18.4" r="1.9"/></svg>';
}

export function renderCover() {
  return `
<section class="cover" id="cover">
  <div class="cover-top">
    <div class="lockup">
      <div class="lockup-mark">${lockupSvg()}</div>
      <div>
        <div class="lockup-name">Dellivery</div>
        <div class="lockup-sub">NDR RESCUE</div>
      </div>
    </div>
    <div class="cover-chip">FDE Handbook · 5-day build</div>
  </div>

  <div class="cover-kicker"><span class="dot"></span> Forward Deployed Engineer Handbook · Round 2</div>
  <h1 class="cover-title">Every failed delivery, <em>one conversation away from saved.</em></h1>
  <p class="cover-lede">How Dellivery NDR Rescue reaches every NDR customer in their language, fixes what can be fixed, writes the outcome back to the TMS without ever double-booking a courier, and hands the rest to an ops desk that can see everything.</p>

  <ul class="cover-points">
    <li><span class="tick">✓</span><span>All five NDR reason codes handled in English, Hindi, Hinglish and Tamil</span></li>
    <li><span class="tick">✓</span><span>Confirm-before-write TMS write-backs with deterministic idempotency keys</span></li>
    <li><span class="tick">✓</span><span>One reminder, then a human handoff the desk can see and take over</span></li>
    <li><span class="tick">✓</span><span>300-conversation fault-injecting harness at 100% outcome accuracy</span></li>
  </ul>

  <div class="cover-spacer"></div>

  <div class="cover-stats">
    <div class="cover-stat"><div class="num">300 / 300</div><div class="lbl">Outcome accuracy · G1 harness</div></div>
    <div class="cover-stat"><div class="num">56 / 56</div><div class="lbl">Lost responses verified via GET</div></div>
    <div class="cover-stat"><div class="num">0</div><div class="lbl">Duplicate reschedules in 224 writes</div></div>
    <div class="cover-stat"><div class="num">₹0.54</div><div class="lbl">Cost per rescued shipment</div></div>
  </div>

  <div class="cover-foot">
    <div><strong>Prepared by Ayush Joshi</strong><br>5-day FDE placement · ${PRINT_DATE} · v1.0</div>
    <div style="text-align:right">Live: <a href="${LIVE_URL}">dellivery-ndr-rescue-six-zeta.vercel.app</a><br>Code: <a href="${GITHUB_URL}">github.com/ayushjo2004-lab/dellivery-ndr-rescue</a></div>
  </div>
</section>`;
}

export function renderToc(tocPages = {}) {
  const rows = TOC.map((t) => {
    const page = tocPages[t.id] ? String(tocPages[t.id]) : '·';
    return `
  <a class="toc-row" href="#${t.id}">
    <span class="toc-kicker">${t.kicker}</span>
    <span class="toc-main"><span class="toc-title">${t.title}</span><span class="toc-desc">${t.desc}</span></span>
    <span class="toc-dots"></span>
    <span class="toc-page">${page}</span>
  </a>`;
  }).join('');

  return `
<section class="toc" id="toc">
  <span class="pdf-marker">@@toc@@</span>
  <div class="eyebrow">Dellivery NDR Rescue · Handbook</div>
  <h1>Contents</h1>
  <p class="toc-intro">One document to understand, evaluate, operate and audit the build: the discovery, the architecture, what the product looks like, the evidence, the answers the review panel will ask for, and the runbook.</p>
  <nav class="toc-list">${rows}
  </nav>
  <div class="toc-foot">
    <div class="callout">
      <div class="callout-title">How to read this handbook</div>
      <p style="margin-bottom:2pt"><strong>Short on time?</strong> Read the Executive summary, the Walkthrough answers (Part VI) and the Evaluation results (Part IV). Open the live app alongside the Product tour (Part III).</p>
      <p style="margin-bottom:0"><strong>Evaluating?</strong> Part V maps every requirement to code, tests, endpoints or evidence; Appendices A–C cover the API, commands and verification log. All links are clickable in the PDF.</p>
    </div>
    <div class="callout dark">
      <div class="callout-title">Live &amp; source</div>
      <p style="margin-bottom:2pt"><strong>Live app</strong><br><a href="${LIVE_URL}">${LIVE_URL.replace('https://', '')}</a></p>
      <p style="margin-bottom:0"><strong>Public repository</strong><br><a href="${GITHUB_URL}">${GITHUB_URL.replace('https://', '')}</a></p>
    </div>
  </div>
</section>`;
}

export function renderExec(report) {
  const s = report.summary;
  const c = report.cost;
  const safe = report.safety;
  return `
<section class="part" id="exec">
  <span class="pdf-marker">@@exec@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">Executive summary</span><span class="part-badge">Dellivery NDR Rescue · FDE placement, Round 2</span></div>
    <h1 class="part-title">Every failed delivery,<br><em>one conversation away from saved.</em></h1>
    <p class="part-sub">Dellivery NDR Rescue is a multilingual chat agent and an operations cockpit for the non-delivery report (NDR) desk. It opens a reason-specific conversation within minutes of a failed COD delivery, resolves what it can in the customer’s language, confirms every TMS write before sending it, and hands everything else to a human with full context and a safe retry. Built in five days as a Next.js 16 application, deployed on Vercel.</p>
  </header>

  <div class="stat-grid">
    <div class="stat dark"><div class="lbl">Outcome accuracy</div><div class="num">${s.passed} / ${s.total}</div><div class="sub">Gold conversations in the G1 harness — ${s.outcomeAccuracyPct}% across 9 outcome categories and 4 languages.</div></div>
    <div class="stat"><div class="lbl">Lost responses verified</div><div class="num">${report.harness.faultInjection.writesVerifiedAfterLostResponse} / ${report.harness.faultInjection.lostResponses}</div><div class="sub">Ambiguous writes confirmed by <code>GET /v1/shipments/{awb}</code>; never a blind second POST.</div></div>
    <div class="stat dark"><div class="lbl">Duplicate reschedules</div><div class="num">${safe.duplicateReschedules}</div><div class="sub">Across ${report.harness.tmsStats.writesApplied} applied TMS writes; ${safe.rejectedPincodesWritten} rejected pincodes written.</div></div>
    <div class="stat"><div class="lbl">Cost per rescued shipment</div><div class="num">₹${c.costPerRescueInr.toFixed(2)}</div><div class="sub">₹${c.messagingCostInr.toFixed(2)} messaging ÷ ${c.rescued} rescued; ₹${c.llmCostInr.toFixed(0)} LLM (deterministic run). Planning estimate.</div></div>
    <div class="stat"><div class="lbl">Automated tests</div><div class="num">47 / 47</div><div class="sub">Parsers, safety, TMS client, conversation engine and service layer — <code>npm run test</code>.</div></div>
    <div class="stat"><div class="lbl">Surface delivered</div><div class="num">4 · 5 · 5</div><div class="sub">4 languages · 5 NDR reason codes · 5 TMS write-backs · 22 API routes · 47 tests.</div></div>
  </div>

  <div class="cols-2 wide-left">
    <div>
      <h2>The brief, in one paragraph</h2>
      <p>About <strong>18% of cash-on-delivery shipments fail on the first attempt</strong> (an NDR). Dellivery’s 40-person NDR desk calls customers from a spreadsheet, reaches only <strong>~35%</strong> of them, and often calls after the courier has already marked the parcel for return. Every RTO costs the brand <strong>₹150–200</strong> in two-way freight, and brands are leaving Dellivery over RTO rates. The pilot asks for four things: reach every NDR customer <strong>within 30 minutes on chat, in their language</strong>; fix what can be fixed (<strong>a new delivery slot, a corrected address, paying online instead of cash</strong>); write the outcome into the TMS so the courier app shows it on the next run; and let the desk <strong>see everything and take over any conversation</strong>.</p>
      <div class="callout">
        <div class="callout-title">4-week success criteria</div>
        <div class="cols-2" style="gap:8pt">
          <div><strong style="font-size:14pt">31% → &lt;24%</strong><br><span class="small">RTO rate on pilot brands</span></div>
          <div><strong style="font-size:14pt">&gt; 70%</strong> <span class="small">re-attempt success</span><br><strong style="font-size:14pt">&lt; 2 h</strong> <span class="small">median time to resolve</span></div>
        </div>
      </div>
    </div>
    <div>
      <h2>What was delivered</h2>
      <ul style="font-size:9.1pt">
        <li><strong>Conversation agent</strong> — reason-specific openers for all five NDR codes; English, Hindi (Devanagari), Hinglish and Tamil; confirm-before-write and confirm-after-write; one reminder then ops handoff; STOP absolute opt-out; abuse closed politely; no refund, discount or free-delivery promises.</li>
        <li><strong>Safe TMS client</strong> — 30 req/min per-key limiter, retries with backoff and jitter, pagination, deterministic idempotency keys, GET verification after lost responses, same-key ops retry.</li>
        <li><strong>Ops cockpit</strong> — live queue, filters, full timeline, write-back records, takeover, manual replies, safe retry, voice-callback queue (bonus), cost-per-rescue metrics, Evaluation and Brief tabs.</li>
        <li><strong>Safety &amp; privacy</strong> — AES-256-GCM encrypted TMS keys at rest, masked phones, redacted prompts, templates (never the LLM) author replies; the LLM only classifies ambiguous text.</li>
        <li><strong>Evidence &amp; operations</strong> — 300-conversation fault-injecting harness, 47 tests, eval hooks, live smoke, seed script, docs, handbook, Vercel deployment.</li>
      </ul>
    </div>
  </div>

  <div class="keep">
  <h2>The three questions the panel will ask — and where to find the full answer</h2>
  <table>
    <thead><tr><th style="width:23%">Question</th><th>Short answer</th><th style="width:21%">Proof</th></tr></thead>
    <tbody>
      <tr><td><strong>“Why should I trust it with a wrong reschedule?”</strong></td><td>The agent reads the exact slot back and writes only after an explicit yes. Each intent is stored <em>pending</em> with a deterministic idempotency key before the call; a lost response is verified by GET, never retried blindly; a failed write hands to ops, whose retry replays the <em>same</em> key. <a href="#part-walkthrough">Part VI §1 →</a></td><td><strong>56/56</strong> lost responses verified · <strong>0</strong> duplicate reschedules · <strong>${safe.unsafePromisesInReplies}</strong> unsafe promises</td></tr>
      <tr><td><strong>“What did you deliberately not build — and why?”</strong></td><td>LLM-authored replies, WhatsApp BSP onboarding, real telephony/payments, refunds/discounts, SSO, sub-daily cron on Hobby. Each is either prohibited, owned by the TMS, or safely behind a clean boundary; none blocks the rescue loop. <a href="#part-walkthrough">Part VI §2 →</a></td><td>Deterministic engine needs no LLM for 300/300 · provider-agnostic message and voice boundaries</td></tr>
      <tr><td><strong>“What would you measure in week 1?”</strong></td><td>% NDRs reached within 30 minutes, reply and rescue rates vs a randomised holdout, handoff rate, median time to resolve, and zero-tolerance counters (duplicate reschedules, messages after STOP, unsafe promises, raw PII, rejected pincodes) — plus cost per rescue. <a href="#part-walkthrough">Part VI §3 →</a></td><td><code>GET /api/ops/metrics</code> + TMS feed + 50-chat daily manual audit</td></tr>
    </tbody>
  </table>
  </div>

  <div class="cols-2">
    <div>
      <h2>Fifteen-minute evaluation path</h2>
      <ol style="font-size:9.1pt">
        <li><strong>Ops cockpit</strong> — open <a href="${LIVE_URL}/">the live app</a>: live queue, KPI cards, filters, conversation pane, timeline, write-backs and voice-callback box. Try <em>Take over</em> on a conversation.</li>
        <li><strong>Evaluation tab</strong> — <code>/?tab=eval</code> or <code>GET /api/ops/eval</code>: 300/300, 56/56 recovered, ₹0.54 per rescue, safety zeros.</li>
        <li><strong>Customer demo</strong> — <code>/demo</code>: choose a reason and language; schedule a re-attempt, correct an address, ask for a discount, send abuse or STOP.</li>
        <li><strong>Eval hooks</strong> — <code>POST /api/eval/conversations</code> with an open AWB and your TMS key; reply; call <code>/reminder</code> twice to see one reminder then ops handoff. Contract in Part V §2.</li>
        <li><strong>Locally</strong> — <code>npm install &amp;&amp; npm run test &amp;&amp; npm run typecheck &amp;&amp; npm run eval &amp;&amp; npm run build</code>.</li>
      </ol>
    </div>
    <div>
      <h2>Status at a glance</h2>
      <dl class="kv">
        <dt>Live deployment</dt><dd><a href="${LIVE_URL}">${LIVE_URL.replace('https://', '')}</a> · Vercel project <code>aj-team15/dellivery-ndr-rescue</code></dd>
        <dt>Repository</dt><dd><a href="${GITHUB_URL}">${GITHUB_URL.replace('https://', '')}</a> · public · <code>main</code></dd>
        <dt>Store on Vercel</dt><dd>Durable <code>blob</code> driver on a private Vercel Blob store (<code>dellivery-ndr-kv</code>, iad1); Upstash Redis is an optional alternative.</dd>
        <dt>Reminder clock</dt><dd>Daily Vercel Cron (Hobby limit) plus a free external 5–15 minute scheduler for production reminders; eval hooks simulate the clock deterministically.</dd>
        <dt>GitHub auto-deploy</dt><dd>Manual <code>vercel deploy --prod</code>; GitHub → Vercel needs a Login Connection on the account.</dd>
      </dl>
    </div>
  </div>
</section>`;
}
