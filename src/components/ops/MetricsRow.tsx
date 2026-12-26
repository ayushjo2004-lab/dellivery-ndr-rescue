'use client';

import {
  CheckCircle2,
  Headset,
  IndianRupee,
  MessageSquareText,
  PackageCheck,
  Timer,
} from 'lucide-react';
import type { OpsMetrics } from '@/lib/types';
import { formatMs, inr, pct } from '@/lib/format';

export function MetricsRow({ metrics }: { metrics: OpsMetrics }) {
  const opsQueue =
    (metrics.byOutcome.no_reply || 0) +
    (metrics.byOutcome.handed_to_ops || 0) +
    metrics.humanTakeovers;
  const reachRate = metrics.contacted ? metrics.reached / metrics.contacted : 0;

  return (
    <section className="metrics-grid" aria-label="Live recovery metrics">
      <article className="metric-card">
        <div className="metric-top">
          <span className="metric-icon metric-icon-blue">
            <MessageSquareText size={17} strokeWidth={2.1} />
          </span>
          <span className="metric-label">Contacted</span>
        </div>
        <div className="metric-value">{metrics.contacted}</div>
        <div className="metric-foot">
          <strong>{metrics.reached}</strong> replied · {pct(reachRate, 0)} reach
        </div>
        <div className="metric-track" aria-hidden="true">
          <span className="metric-fill fill-blue" style={{ width: `${Math.max(3, reachRate * 100)}%` }} />
        </div>
      </article>

      <article className="metric-card metric-feature">
        <div className="metric-glow" aria-hidden="true" />
        <div className="metric-top">
          <span className="metric-icon metric-icon-lime">
            <PackageCheck size={17} strokeWidth={2.2} />
          </span>
          <span className="metric-label">Rescued</span>
          <span className="metric-rate-pill">{pct(metrics.rescuedRate, 0)} rate</span>
        </div>
        <div className="metric-value metric-value-light">{metrics.rescued}</div>
        <div className="metric-foot metric-foot-light">
          Re-attempts, address fixes &amp; prepaid switches
        </div>
        <div className="metric-track metric-track-dark" aria-hidden="true">
          <span className="metric-fill fill-lime" style={{ width: `${Math.max(3, metrics.rescuedRate * 100)}%` }} />
        </div>
      </article>

      <article className="metric-card">
        <div className="metric-top">
          <span className="metric-icon metric-icon-green">
            <CheckCircle2 size={17} strokeWidth={2.1} />
          </span>
          <span className="metric-label">Resolved</span>
        </div>
        <div className="metric-value">{metrics.resolved}</div>
        <div className="metric-foot">
          {pct(metrics.resolutionRate, 0)} of contacted · incl. RTO, STOP &amp; polite closes
        </div>
        <div className="metric-track" aria-hidden="true">
          <span className="metric-fill fill-green" style={{ width: `${Math.max(3, metrics.resolutionRate * 100)}%` }} />
        </div>
      </article>

      <article className="metric-card">
        <div className="metric-top">
          <span className="metric-icon metric-icon-amber">
            <Timer size={17} strokeWidth={2.1} />
          </span>
          <span className="metric-label">Time to resolve</span>
        </div>
        <div className="metric-value">{formatMs(metrics.medianTimeToResolveMs)}</div>
        <div className="metric-foot">
          median · p90 {formatMs(metrics.p90TimeToResolveMs)} · {metrics.awaitingReply} awaiting reply
        </div>
        <div className="metric-inline-meta">
          <Headset size={13} />
          <span>
            {opsQueue} ops touchpoint{opsQueue === 1 ? '' : 's'} · {metrics.optOuts} STOP
          </span>
        </div>
      </article>

      <article className="metric-card">
        <div className="metric-top">
          <span className="metric-icon metric-icon-violet">
            <IndianRupee size={17} strokeWidth={2.1} />
          </span>
          <span className="metric-label">Cost per rescue</span>
        </div>
        <div className="metric-value">{inr(metrics.costPerRescueInr)}</div>
        <div className="metric-foot">
          {inr(metrics.totalCostInr)} total · LLM {inr(metrics.llmCostInr)} + WhatsApp {inr(metrics.messagingCostInr)}
        </div>
        <div className="metric-inline-meta">
          <span className="mini-spark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>{metrics.llmCalls} LLM fallback call{metrics.llmCalls === 1 ? '' : 's'}</span>
        </div>
      </article>
    </section>
  );
}
