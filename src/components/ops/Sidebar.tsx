'use client';

import {
  ArrowUpRight,
  BookOpen,
  FlaskConical,
  Headset,
  LayoutDashboard,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { OpsMetrics } from '@/lib/types';
import { formatMs, inr, pct } from '@/lib/format';

export type OpsTab = 'desk' | 'eval' | 'brief';

interface SidebarProps {
  tab: OpsTab;
  onTab: (tab: OpsTab) => void;
  metrics: OpsMetrics | null;
  onDemo: () => void;
}

const NAV: Array<{ id: OpsTab; label: string; hint: string; icon: typeof LayoutDashboard }> = [
  { id: 'desk', label: 'Live Desk', hint: 'Conversations & takeovers', icon: LayoutDashboard },
  { id: 'eval', label: 'Eval Report', hint: '300-conversation harness', icon: FlaskConical },
  { id: 'brief', label: 'Pilot Brief', hint: 'Architecture & checklist', icon: BookOpen },
];

export function Sidebar({ tab, onTab, metrics, onDemo }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <Truck size={20} strokeWidth={2.4} />
        </div>
        <div className="brand-text">
          <strong>Dellivery</strong>
          <span>NDR Rescue</span>
        </div>
      </div>

      <div className="sidebar-label">Workspace</div>
      <nav className="side-nav" aria-label="Primary">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`side-nav-item${active ? ' active' : ''}`}
              onClick={() => onTab(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <span className="side-nav-icon">
                <Icon size={18} strokeWidth={2.1} />
              </span>
              <span className="side-nav-copy">
                <span className="side-nav-title">{item.label}</span>
                <span className="side-nav-hint">{item.hint}</span>
              </span>
              {active && <span className="side-nav-dot" />}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-label side-label-second">Customer-facing</div>
      <button type="button" className="side-demo-link" onClick={onDemo}>
        <span className="side-demo-icon">
          <Headset size={17} strokeWidth={2.1} />
        </span>
        <span>
          <strong>Open WhatsApp demo</strong>
          <small>Live sandbox NDR</small>
        </span>
        <ArrowUpRight size={15} />
      </button>

      <div className="sidebar-spacer" />

      <div className="pilot-card">
        <div className="pilot-card-top">
          <span className="pilot-live">
            <span className="pulse-dot" /> Pilot live
          </span>
          <span className="pilot-week">Wk 1</span>
        </div>
        <div className="pilot-card-title">Recovery snapshot</div>
        {metrics ? (
          <>
            <div className="pilot-stats">
              <div>
                <strong>{pct(metrics.rescuedRate, 0)}</strong>
                <span>rescue rate</span>
              </div>
              <div>
                <strong>{formatMs(metrics.medianTimeToResolveMs)}</strong>
                <span>median resolve</span>
              </div>
              <div>
                <strong>{inr(metrics.costPerRescueInr)}</strong>
                <span>per rescue</span>
              </div>
            </div>
            <div className="pilot-bar" aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.max(4, metrics.rescuedRate * 100))}%` }} />
            </div>
            <p className="pilot-foot">
              {metrics.rescued} rescued of {metrics.contacted} contacted.
            </p>
          </>
        ) : (
          <p className="pilot-foot">Connecting to the rescue desk…</p>
        )}
      </div>

      <div className="sidebar-foot">
        <ShieldCheck size={14} />
        <span>PII masked · SAFE by default</span>
      </div>
    </aside>
  );
}
