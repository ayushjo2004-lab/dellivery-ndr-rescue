'use client';

import { ArrowUpRight, BookOpen, FlaskConical, LayoutDashboard, Truck } from 'lucide-react';

export type OpsTab = 'desk' | 'eval' | 'brief';

interface SidebarProps {
  tab: OpsTab;
  onTab: (tab: OpsTab) => void;
  onDemo: () => void;
  clock: string;
}

const NAV: Array<{ id: OpsTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'desk', label: 'Live Desk', icon: LayoutDashboard },
  { id: 'eval', label: 'Eval Report', icon: FlaskConical },
  { id: 'brief', label: 'Pilot Brief', icon: BookOpen },
];

export function Sidebar({ tab, onTab, onDemo, clock }: SidebarProps) {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <button type="button" className="site-brand" onClick={() => onTab('desk')} aria-label="Dellivery NDR Rescue home">
          <span className="site-brand-mark" aria-hidden="true">
            <Truck size={18} strokeWidth={2.3} />
          </span>
          <span className="site-brand-copy">
            <strong>Dellivery</strong>
            <span>NDR Rescue</span>
          </span>
        </button>

        <nav className="site-nav" aria-label="Primary">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`site-nav-item${active ? ' active' : ''}`}
                onClick={() => onTab(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={15} strokeWidth={2.1} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="site-actions">
          <span className="site-status">
            <span className="pulse-dot" />
            <span>Sandbox TMS connected</span>
          </span>
          <span className="site-clock">{clock || 'IST'}</span>
          <button type="button" className="site-demo-btn" onClick={onDemo}>
            Customer demo
            <ArrowUpRight size={14} />
          </button>
          <span className="site-avatar" title="Pilot operator">
            AJ
          </span>
        </div>
      </div>
    </header>
  );
}
