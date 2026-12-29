'use client';

import {
  ArrowRight,
  Ban,
  BookOpen,
  Bot,
  CalendarClock,
  Clock,
  Database,
  FlaskConical,
  Headset,
  IndianRupee,
  Languages,
  Lock,
  MapPin,
  MessageSquareText,
  PhoneCall,
  RefreshCw,
  Route,
  ShieldCheck,
  Sparkles,
  Truck,
  Undo2,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import { cx } from '@/lib/format';

const REASON_PLAYBOOK = [
  {
    code: 'CUSTOMER_NOT_REACHABLE',
    count: 757,
    title: 'Not reachable',
    opener: 'Acknowledge the missed call, offer to rebook.',
    outcome: 'Re-attempt booked for a confirmed day + slot.',
    icon: PhoneCall,
    tone: 'blue',
  },
  {
    code: 'ADDRESS_ISSUE',
    count: 462,
    title: 'Address issue',
    opener: 'Ask for the full address, landmark and 6-digit pincode.',
    outcome: 'Pincode checked for serviceability before a corrected address is written.',
    icon: MapPin,
    tone: 'teal',
  },
  {
    code: 'COD_NOT_READY',
    count: 245,
    title: 'COD not ready',
    opener: 'Offer a prepaid switch with a payment link instead of cash.',
    outcome: 'COD converted to prepaid pending with a link; order stays alive.',
    icon: IndianRupee,
    tone: 'amber',
  },
  {
    code: 'FUTURE_DELIVERY_REQUESTED',
    count: 270,
    title: 'Asked for later',
    opener: 'Lock the day and slot the customer actually wants.',
    outcome: 'Re-attempt booked inside today → today + 3 days, never on Sunday.',
    icon: CalendarClock,
    tone: 'violet',
  },
  {
    code: 'CUSTOMER_REFUSED',
    count: 266,
    title: 'Refused at door',
    opener: 'Listen first, then offer a re-attempt or a return.',
    outcome: 'Either a rescue or a clean return-to-origin confirmation.',
    icon: Undo2,
    tone: 'coral',
  },
] as const;

const ENDPOINTS = [
  {
    method: 'POST',
    path: '/api/eval/conversations',
    body: '{ "awb", "tms_api_key" }',
    result: '{ conversation_id, messages: [{ text }] } — reads the NDR from TMS and returns the reason-specific opener.',
  },
  {
    method: 'POST',
    path: '/api/eval/conversations/{id}/messages',
    body: '{ "text" }',
    result: '{ messages: [{ text }] } — runs the agent, including any confirmed TMS write-back.',
  },
  {
    method: 'POST',
    path: '/api/eval/conversations/{id}/reminder',
    body: '{} or { "advance_seconds": n }',
    result:
      'Call 1 → one reminder; call 2 → ops handoff ({ reminder_sent, handed_to_ops, messages, stage, outcome }). /tick is an alias.',
  },
  {
    method: 'POST',
    path: '/api/eval/tick',
    body: '{} or { "advance_seconds": n }',
    result: 'Global reminder clock across all open eval conversations; call twice for reminder then handoff.',
  },
  {
    method: 'GET',
    path: '/api/eval/conversations/{id}',
    body: '—',
    result: 'Safe conversation state for assertions (no TMS key, masked phone only).',
  },
  {
    method: 'GET',
    path: '/api/ops/conversations',
    body: '?filter=&reason=&language=&q=',
    result: 'Ops list + live metrics. Companion endpoints: /api/ops/metrics, /api/ops/eval, /api/ops/import.',
  },
  {
    method: 'POST',
    path: '/api/ops/conversations/{id}/takeover | messages | retry',
    body: '{ enabled } · { text } · {}',
    result: 'Human takeover toggle, manual reply through the safety guard, safe retry of the pending write-back with the same key.',
  },
  {
    method: 'POST',
    path: '/api/demo/start · /api/demo/{id}/messages',
    body: '{ reason_code?, language? } · { text }',
    result: 'Mints a fresh sandbox NDR and powers the WhatsApp-style customer demo at /demo.',
  },
] as const;

const ROLLOUT = [
  {
    phase: 'Week 0',
    title: 'Shadow on one brand',
    points: [
      'Import open NDRs for 1 brand; agent drafts, ops sends after approval.',
      'Baseline: reason mix, contactability, existing re-attempt rate, RTO rate.',
    ],
  },
  {
    phase: 'Week 1',
    title: '10% pilot, 5 languages of context',
    points: [
      'Auto-send on CUSTOMER_NOT_REACHABLE + FUTURE_DELIVERY, 10% of volume.',
      'Daily review of write-backs, handoffs, safety flags and cost per rescue.',
    ],
  },
  {
    phase: 'Week 2–3',
    title: 'Expand reasons, tighten the net',
    points: [
      'Turn on ADDRESS_ISSUE and COD_NOT_READY after 7 clean days.',
      'Wire cron tick to a real scheduler and alert on failed write-backs.',
    ],
  },
  {
    phase: 'Week 4',
    title: 'Go / no-go review',
    points: [
      'Gate: re-attempt success uplift, zero double writes, zero safety breaches.',
      'Scale brand-by-brand via config; attach the actual voice-call provider.',
    ],
  },
];

export function PilotBrief({ onTab, onDemo }: { onTab: (tab: 'desk' | 'eval' | 'brief') => void; onDemo: () => void }) {
  return (
    <div className="brief-page">
      <section className="brief-hero">
        <div className="brief-hero-copy">
          <div className="eyebrow">
            <BookOpen size={14} /> Dellivery NDR Rescue · pilot handbook
          </div>
          <h1>
            A rescue desk for every
            <br />
            failed <em>cash-on-delivery</em> delivery.
          </h1>
          <p>
            One missed call should not become a lost order and a reverse-logistics cost. Dellivery NDR Rescue opens a
            WhatsApp-style conversation in the customer&apos;s language, finds a structured way to save the delivery,
            confirms it, and writes the outcome back to the TMS — safely.
          </p>
          <div className="brief-hero-actions">
            <button type="button" className="btn btn-lime" onClick={onDemo}>
              <Sparkles size={15} /> Try the customer chat
            </button>
            <button type="button" className="btn btn-outline-light" onClick={() => onTab('eval')}>
              <FlaskConical size={15} /> See the 300-conversation eval
            </button>
            <button type="button" className="btn btn-outline-light" onClick={() => onTab('desk')}>
              <Headset size={15} /> Open Live Desk
            </button>
          </div>
        </div>
        <div className="brief-stat-cluster" aria-label="Pilot pack facts">
          <div className="brief-stat-card main">
            <span>Pilot dataset</span>
            <strong>2,000</strong>
            <small>NDR events · 10 brands · all COD</small>
          </div>
          <div className="brief-stat-row">
            <div className="brief-stat-card">
              <span>Gold conversations</span>
              <strong>300</strong>
              <small>4 languages · 9 outcomes</small>
            </div>
            <div className="brief-stat-card lime">
              <span>Harness score</span>
              <strong>300/300</strong>
              <small>0 double writes</small>
            </div>
          </div>
          <div className="brief-reason-strip">
            {[
              ['Not reachable', '757'],
              ['Address issue', '462'],
              ['Asked later', '270'],
              ['Refused', '266'],
              ['COD not ready', '245'],
            ].map(([label, n]) => (
              <span key={label}>
                {label} <b>{n}</b>
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="brief-section">
        <div className="brief-section-head">
          <div>
            <div className="eyebrow">01 · The intervention</div>
            <h2>Five reasons a COD order fails. Five specific rescue paths.</h2>
          </div>
          <p>
            The first message is never generic. It names the actual reason from the NDR, in the customer&apos;s
            preferred language, and steers toward one structured outcome.
          </p>
        </div>
        <div className="playbook-grid">
          {REASON_PLAYBOOK.map((r) => {
            const Icon = r.icon;
            return (
              <article key={r.code} className={cx('playbook-card', `play-${r.tone}`)}>
                <div className="playbook-top">
                  <span className="playbook-icon">
                    <Icon size={18} />
                  </span>
                  <span className="playbook-count">{r.count.toLocaleString('en-IN')} events</span>
                </div>
                <h3>{r.title}</h3>
                <code>{r.code}</code>
                <p>
                  <strong>Opener:</strong> {r.opener}
                </p>
                <p>
                  <strong>Lands on:</strong> {r.outcome}
                </p>
              </article>
            );
          })}
        </div>
        <div className="brief-callout">
          <Languages size={18} />
          <p>
            <strong>Four languages, one flow.</strong> Opener, confirmation, reminder and closing templates exist in
            English, Hinglish, Hindi (Devanagari) and Tamil script. When the customer switches language mid-chat, the
            agent mirrors them. Only the customer&apos;s first name is used — never the full address or raw phone in a
            prompt or log.
          </p>
        </div>
      </section>

      <section className="brief-section">
        <div className="brief-section-head">
          <div>
            <div className="eyebrow">02 · Architecture</div>
            <h2>Deterministic where it matters. LLM-optional everywhere else.</h2>
          </div>
          <p>
            The conversation engine owns replies and writes. An optional Groq fallback only classifies sanitized
            free-form messages when no deterministic intent matches — it never authors customer copy and never sees
            addresses.
          </p>
        </div>

        <div className="arch-board">
          <div className="arch-lane">
            <span className="arch-lane-label">Channels</span>
            <div className="arch-nodes">
              <div className="arch-node">
                <MessageSquareText size={16} /> <strong>WhatsApp / Demo</strong>
                <small>/demo → sandbox NDR</small>
              </div>
              <div className="arch-node">
                <FlaskConical size={16} /> <strong>Eval hooks</strong>
                <small>POST /api/eval/*</small>
              </div>
              <div className="arch-node">
                <WifiOff size={16} /> <strong>TMS webhook + cron</strong>
                <small>optional accelerators</small>
              </div>
            </div>
          </div>
          <div className="arch-arrow" aria-hidden="true">
            ↓
          </div>
          <div className="arch-lane arch-lane-core">
            <span className="arch-lane-label">Core</span>
            <div className="arch-nodes">
              <div className="arch-node arch-node-dark">
                <Bot size={16} /> <strong>Conversation engine</strong>
                <small>reason opener · stage machine · confirmation gate</small>
              </div>
              <div className="arch-node">
                <Zap size={16} /> <strong>Deterministic NLU</strong>
                <small>en · Hinglish · hi · ta · address · schedule</small>
              </div>
              <div className="arch-node">
                <Sparkles size={16} /> <strong>Sanitized LLM fallback</strong>
                <small>Groq JSON · optional · cost tracked</small>
              </div>
              <div className="arch-node">
                <ShieldCheck size={16} /> <strong>Safety guard</strong>
                <small>PII redaction · no unsafe promises</small>
              </div>
            </div>
          </div>
          <div className="arch-arrow" aria-hidden="true">
            ↓
          </div>
          <div className="arch-two-col">
            <div className="arch-lane">
              <span className="arch-lane-label">Write-back</span>
              <div className="arch-nodes">
                <div className="arch-node arch-node-green">
                  <Lock size={16} /> <strong>Persist pending first</strong>
                  <small>then network call</small>
                </div>
                <div className="arch-node">
                  <Route size={16} /> <strong>Idempotency keys</strong>
                  <small>ndr:&#123;awb&#125;:&#123;action&#125;:&#123;hash&#125;</small>
                </div>
                <div className="arch-node">
                  <RefreshCw size={16} /> <strong>Verify after lost response</strong>
                  <small>GET shipment before retry</small>
                </div>
              </div>
            </div>
            <div className="arch-lane">
              <span className="arch-lane-label">Systems of record</span>
              <div className="arch-nodes">
                <div className="arch-node">
                  <Truck size={16} /> <strong>TMS sandbox</strong>
                  <small>29 req/min · backoff + jitter</small>
                </div>
                <div className="arch-node">
                  <Database size={16} /> <strong>Neon Postgres store</strong>
                  <small>conv history · encrypted TMS key</small>
                </div>
                <div className="arch-node">
                  <Headset size={16} /> <strong>Ops console</strong>
                  <small>live desk · takeover · retry</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="brief-section brief-two-col">
        <div className="brief-panel">
          <div className="eyebrow">
            <ShieldCheck size={14} /> 03 · Safety rails
          </div>
          <h2>Trust is a set of hard stops.</h2>
          <ul className="rail-list">
            <li>
              <span className="rail-icon rail-green">
                <Ban size={16} />
              </span>
              <div>
                <strong>No unsafe promises.</strong>
                <p>Refunds, discounts, free delivery and cash compensation are refused in templates, the LLM fallback and even manual ops replies via the reply guard.</p>
              </div>
            </li>
            <li>
              <span className="rail-icon rail-amber">
                <Lock size={16} />
              </span>
              <div>
                <strong>PII stays server-side.</strong>
                <p>Raw phones are masked everywhere; LLM prompts and logs are scrubbed. TMS keys are encrypted per conversation with AES-256-GCM and never returned to the browser.</p>
              </div>
            </li>
            <li>
              <span className="rail-icon rail-blue">
                <WifiOff size={16} />
              </span>
              <div>
                <strong>STOP means silence.</strong>
                <p>One confirmation, a write to TMS opted_out, and no further automated or manual message — even if the TMS write fails, local opt-out is honoured.</p>
              </div>
            </li>
            <li>
              <span className="rail-icon rail-coral">
                <Users size={16} />
              </span>
              <div>
                <strong>One reminder, then a human.</strong>
                <p>No reply → exactly one reminder after 30 minutes. Still silent 30 minutes later → handed to ops, autopilot closed, zero TMS writes.</p>
              </div>
            </li>
          </ul>
        </div>

        <div className="brief-panel">
          <div className="eyebrow">
            <Route size={14} /> 04 · Rollout plan
          </div>
          <h2>From shadow to scaled, in four steps.</h2>
          <ol className="rollout-list">
            {ROLLOUT.map((step, i) => (
              <li key={step.phase}>
                <span className="rollout-index">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <div className="rollout-head">
                    <span>{step.phase}</span>
                    <strong>{step.title}</strong>
                  </div>
                  <ul>
                    {step.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="brief-section">
        <div className="brief-section-head">
          <div>
            <div className="eyebrow">05 · API surface</div>
            <h2>Hooks, endpoints and exact behaviour.</h2>
          </div>
          <p>
            Eval hooks are gated by <code>EVAL_HOOKS_ENABLED=true</code>. Every response is JSON; IDs are stable across
            warm and cold serverless invocations with the durable Neon Postgres store attached.
          </p>
        </div>
        <div className="endpoint-table-wrap">
          <table className="endpoint-table">
            <thead>
              <tr>
                <th>Method</th>
                <th>Path</th>
                <th>Body</th>
                <th>Returns / notes</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((e) => (
                <tr key={e.path}>
                  <td>
                    <span className={cx('method-pill', `method-${e.method.toLowerCase()}`)}>{e.method}</span>
                  </td>
                  <td>
                    <code>{e.path}</code>
                  </td>
                  <td>
                    <code className="code-muted">{e.body}</code>
                  </td>
                  <td>{e.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="brief-section">
        <div className="brief-final-cta">
          <Clock size={18} />
          <div>
            <strong>The 60-second tour</strong>
            <p>Open the demo in Tamil or Hinglish, decline a re-attempt, then take over in the Live Desk.</p>
          </div>
          <button type="button" className="btn btn-lime" onClick={onDemo}>
            Open demo <ArrowRight size={15} />
          </button>
        </div>
      </section>
    </div>
  );
}
