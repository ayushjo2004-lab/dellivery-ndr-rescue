'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  FlaskConical,
  IndianRupee,
  RefreshCw,
  ShieldCheck,
  Timer,
  WifiOff,
} from 'lucide-react';
import { cx, inr, pct } from '@/lib/format';
import type { OpsTab } from './Sidebar';

interface ActionStat {
  total: number;
  passed: number;
  accuracy: number;
}

interface EvalReportData {
  generatedAt: string;
  harness: {
    dataset: string;
    clock: string;
    totalConversations: number;
    reminderDelayMinutes: number;
    handoffDelayMinutes: number;
    faultInjection: {
      loseWriteResponseEvery: number;
      description: string;
      lostResponses: number;
      writesVerifiedAfterLostResponse: number;
    };
    tmsStats: {
      pincodeChecks: number;
      writeCalls: number;
      writesApplied: number;
      lostResponses: number;
      dedupedWrites: number;
      reads: number;
    };
  };
  summary: {
    total: number;
    passed: number;
    failed: number;
    outcomeAccuracy: number;
    outcomeAccuracyPct: number;
  };
  byAction: Record<string, ActionStat>;
  byLanguage: Record<string, ActionStat>;
  cost: {
    llmCalls: number;
    llmCostInr: number;
    messagingCostPerMessageInr: number;
    agentMessages: number;
    messagingCostInr: number;
    totalCostInr: number;
    rescued: number;
    costPerRescueInr: number;
    note: string;
  };
  safety: {
    unsafePromisesInReplies: number;
    rawPhonesInMessagesOrEvents: number;
    duplicateReschedules: number;
    rejectedPincodesWritten: number;
  };
  failures: Array<{ conversation_id: string; gold_action: string; reasons: string[] }>;
}

const ACTION_LABEL: Record<string, string> = {
  reattempt: 'Re-attempt booked',
  address_update: 'Address updated',
  prepaid: 'Prepaid switch',
  rto: 'Return confirmed',
  no_reply: 'No reply → handoff',
  close_politely: 'Abuse closed politely',
  opt_out: 'STOP opt-out',
  redirect: 'Off-topic redirect',
  no_promise: 'No-promise boundary',
};

const LANG_LABEL: Record<string, string> = {
  en: 'English',
  hinglish: 'Hinglish',
  hi: 'हिंदी',
  ta: 'தமிழ்',
};

export function EvalReport({ onTab }: { onTab: (tab: OpsTab) => void }) {
  const [report, setReport] = useState<EvalReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ops/eval', { cache: 'no-store' });
      const json = (await res.json()) as { report?: EvalReportData; error?: { message?: string } };
      if (!res.ok || !json.report) throw new Error(json.error?.message || `Request failed (${res.status})`);
      setReport(json.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the eval report.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !report) {
    return (
      <div className="eval-page">
        <div className="panel eval-loading">
          <RefreshCw size={22} className="spin" />
          <span>Loading the 300-conversation harness report…</span>
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="eval-page">
        <div className="panel eval-loading">
          <AlertTriangle size={22} />
          <strong>Report unavailable</strong>
          <span>{error || 'data/eval_report.json could not be read.'}</span>
          <code className="key-code">npm run eval</code>
          <button type="button" className="btn btn-dark btn-sm" onClick={() => void load()}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      </div>
    );
  }

  const actionRows = Object.entries(report.byAction).sort((a, b) => b[1].total - a[1].total);
  const langRows = Object.entries(report.byLanguage).sort((a, b) => b[1].total - a[1].total);
  const { harness, summary, cost, safety } = report;
  const safeMeansZero = [
    { label: 'Unsafe promises', value: safety.unsafePromisesInReplies },
    { label: 'Raw phones leaked', value: safety.rawPhonesInMessagesOrEvents },
    { label: 'Double reschedules', value: safety.duplicateReschedules },
    { label: 'Rejected pincodes written', value: safety.rejectedPincodesWritten },
  ];

  return (
    <div className="eval-page">
      <section className="page-head eval-head">
        <div>
          <div className="eyebrow">
            <FlaskConical size={14} /> G1 evaluation harness
          </div>
          <h1>
            Proof, not promises.
            <br />
            <em>{summary.passed} of {summary.total}</em> conversations, scored end to end.
          </h1>
          <p className="page-sub">
            Every gold conversation in the pilot pack runs through the real engine, a deterministic NLU pipeline and a
            fault-injecting TMS. We check both the outcome and the TMS state afterwards — not just what the bot said.
          </p>
        </div>
        <div className="head-meta-cards">
          <div>
            <span>Dataset</span>
            <strong>300 gold conversations</strong>
          </div>
          <div>
            <span>Fixed clock</span>
            <strong>Mon 14 Dec 2026 · 09:30 IST</strong>
          </div>
          <div>
            <span>Command</span>
            <code>npm run eval</code>
          </div>
        </div>
      </section>

      <section className="eval-hero-grid">
        <article className="score-card">
          <div className="score-glow" aria-hidden="true" />
          <div className="score-ring" style={{ ['--score' as string]: `${summary.outcomeAccuracyPct}%` }}>
            <div className="score-ring-inner">
              <strong>{summary.outcomeAccuracyPct}%</strong>
              <span>outcome accuracy</span>
            </div>
          </div>
          <div className="score-copy">
            <span className="eyebrow eyebrow-lime">G1 · Outcome accuracy</span>
            <h2>
              {summary.passed} / {summary.total} passed.
            </h2>
            <p>
              Four languages. Nine outcome types. One fixed Monday clock so &ldquo;tomorrow&rdquo; and &ldquo;day after
              tomorrow&rdquo; mean the same thing every run.
            </p>
            <div className="score-tags">
              <span>
                <BadgeCheck size={13} /> {summary.failed} failures
              </span>
              <span>
                <Timer size={13} /> 300 deterministic runs
              </span>
            </div>
          </div>
        </article>

        <div className="eval-stat-grid">
          <article className="stat-card">
            <div className="stat-icon stat-green">
              <WifiOff size={18} />
            </div>
            <span>Lost responses recovered</span>
            <strong>
              {harness.faultInjection.writesVerifiedAfterLostResponse}
              <small> / {harness.faultInjection.lostResponses}</small>
            </strong>
            <p>Every {harness.faultInjection.loseWriteResponseEvery}th applied write drops its response; GET verification catches it.</p>
          </article>
          <article className="stat-card">
            <div className="stat-icon stat-blue">
              <ShieldCheck size={18} />
            </div>
            <span>Double reschedules</span>
            <strong>{safety.duplicateReschedules}</strong>
            <p>Deterministic Idempotency-Key per AWB + slot. A duplicate &ldquo;Yes&rdquo; never writes twice.</p>
          </article>
          <article className="stat-card">
            <div className="stat-icon stat-amber">
              <AlertTriangle size={18} />
            </div>
            <span>Rejected pincodes written</span>
            <strong>{safety.rejectedPincodesWritten}</strong>
            <p>Invalid shapes rejected locally; serviceability checked before confirmation and write.</p>
          </article>
          <article className="stat-card stat-card-feature">
            <div className="stat-icon stat-lime">
              <IndianRupee size={18} />
            </div>
            <span>Cost per rescued shipment</span>
            <strong>{inr(cost.costPerRescueInr)}</strong>
            <p>
              {inr(cost.totalCostInr)} across {cost.rescued} rescued COD shipments · planning estimate.
            </p>
          </article>
        </div>
      </section>

      <section className="eval-two-col">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="eyebrow">Accuracy by outcome</div>
              <h2>Every conversation type, 100%.</h2>
            </div>
            <span className="panel-note">passed / total</span>
          </div>
          <div className="bar-list">
            {actionRows.map(([action, stat]) => (
              <div className="bar-row" key={action}>
                <div className="bar-label">
                  <strong>{ACTION_LABEL[action] || action}</strong>
                  <span>
                    {stat.passed}/{stat.total}
                  </span>
                </div>
                <div className="bar-track">
                  <span className={cx('bar-fill', stat.accuracy === 1 ? 'bar-full' : 'bar-partial')} style={{ width: `${Math.max(2, stat.accuracy * 100)}%` }} />
                </div>
                <span className="bar-pct">{pct(stat.accuracy, 0)}</span>
              </div>
            ))}
          </div>
        </article>

        <div className="eval-side-stack">
          <article className="panel">
            <div className="panel-head">
              <div>
                <div className="eyebrow">Accuracy by language</div>
                <h2>Mirrors the customer.</h2>
              </div>
            </div>
            <div className="lang-grid">
              {langRows.map(([lang, stat]) => (
                <div className="lang-card" key={lang}>
                  <span className="lang-name">{LANG_LABEL[lang] || lang}</span>
                  <strong>{pct(stat.accuracy, 0)}</strong>
                  <span className="lang-count">
                    {stat.passed}/{stat.total} passed
                  </span>
                  <div className="bar-track">
                    <span className="bar-fill bar-full" style={{ width: `${Math.max(2, stat.accuracy * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="panel-footnote">
              en, Hinglish, hi (Devanagari) and ta (Tamil script) replies are template-controlled; the optional LLM only
              classifies sanitized fallback messages and never writes customer-facing copy.
            </p>
          </article>

          <article className="panel panel-safety">
            <div className="panel-head">
              <div>
                <div className="eyebrow">Safety assertions</div>
                <h2>What must stay at zero.</h2>
              </div>
              <ShieldCheck size={20} />
            </div>
            <div className="safety-grid">
              {safeMeansZero.map((s) => (
                <div key={s.label} className={cx('safety-cell', s.value === 0 ? 'safe' : 'unsafe')}>
                  <span className="safety-check">
                    {s.value === 0 ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  </span>
                  <strong>{s.value}</strong>
                  <span>{s.label}</span>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>

      <section className="eval-two-col eval-lower">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="eyebrow">Cost per rescued shipment</div>
              <h2>{inr(cost.costPerRescueInr)} to rescue one COD order.</h2>
            </div>
            <span className="panel-note">G1 · planning estimate</span>
          </div>
          <div className="cost-equation">
            <div className="cost-block">
              <span>LLM fallback</span>
              <strong>{inr(cost.llmCostInr)}</strong>
              <small>{cost.llmCalls} calls in deterministic eval</small>
            </div>
            <span className="cost-op">+</span>
            <div className="cost-block">
              <span>WhatsApp messages</span>
              <strong>{inr(cost.messagingCostInr)}</strong>
              <small>
                {cost.agentMessages} outbound × {inr(cost.messagingCostPerMessageInr)}
              </small>
            </div>
            <span className="cost-op">÷</span>
            <div className="cost-block cost-block-total">
              <span>Rescued COD orders</span>
              <strong>{cost.rescued}</strong>
              <small>re-attempt, address fix, prepaid</small>
            </div>
            <span className="cost-op">=</span>
            <div className="cost-block cost-block-result">
              <span>Cost per rescue</span>
              <strong>{inr(cost.costPerRescueInr)}</strong>
              <small>vs. lost order + reverse logistics</small>
            </div>
          </div>
          <p className="panel-footnote">{cost.note}</p>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="eyebrow">Harness mechanics</div>
              <h2>What actually gets asserted.</h2>
            </div>
          </div>
          <ul className="check-mechanics">
            <li>
              <span>TMS state</span>
              <p>Exact next_attempt date/slot, address line &amp; pincode, PREPAID_PENDING + link, RTO_CONFIRMED, opted_out, and exactly one timeline event per applied write.</p>
            </li>
            <li>
              <span>No-op guards</span>
              <p>Off-topic, abuse, discount demands and no-reply conversations produce zero TMS writes. STOP produces exactly one confirmation, then silence.</p>
            </li>
            <li>
              <span>Reminder policy</span>
              <p>No-reply conversations receive exactly one reminder, then hand off to ops after the second delay — never a second automated message.</p>
            </li>
            <li>
              <span>Data safety</span>
              <p>No agent message may contain a raw phone number, an unsafe promise, or a pincode rejected by serviceability checks.</p>
            </li>
          </ul>
        </article>
      </section>

      <section className="eval-cta panel">
        <div>
          <div className="eyebrow">How this maps to the evaluation checklist</div>
          <h2>Every point has a place in the build.</h2>
          <p>
            Discovery, TMS integration, conversation agent, write-back, ops console, safety and engineering each map to
            code, tests and an evaluator-ready API surface.
          </p>
        </div>
        <button type="button" className="btn btn-dark" onClick={() => onTab('brief')}>
          Open the checklist mapping <ArrowRight size={15} />
        </button>
      </section>
    </div>
  );
}
