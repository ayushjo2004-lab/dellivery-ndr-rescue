'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  Headset,
  Inbox,
  MessageSquareText,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { ClientConversation, OpsListPayload, VoiceCallbackTaskClient } from '@/lib/client-types';
import {
  clockTime,
  cx,
  dateTime,
  languageLabel,
  reasonLabel,
  relativeTime,
  stageLabel,
  titleCase,
} from '@/lib/format';
import { Avatar, KeyCode, LangTag, OutcomeBadge, ReasonChip, StatusPill, toneForBrand } from './atoms';
import { MetricsRow } from './MetricsRow';
import type { OpsTab } from './Sidebar';
import { ParallaxHeroImages } from '@/components/ui/parallax-hero-images';

const HERO_IMAGES = [
  'https://assets.aceternity.com/components/hero-section-with-mesh-gradient.webp',
  'https://assets.aceternity.com/components/3d-globe.webp',
  'https://assets.aceternity.com/components/keyboard-2.webp',
  'https://assets.aceternity.com/components/hero-1.webp',
  'https://assets.aceternity.com/components/hero-2.webp',
  'https://assets.aceternity.com/components/hero-3.webp',
];

export interface DeskFilters {
  filter: string;
  reason: string;
  language: string;
  q: string;
}

export interface LiveDeskProps {
  data: OpsListPayload | null;
  loading: boolean;
  error: string | null;
  filters: DeskFilters;
  onFilters: (patch: Partial<DeskFilters>) => void;
  selectedId: string | null;
  detail: ClientConversation | null;
  detailLoading: boolean;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onImport: () => void;
  importing: boolean;
  onTakeover: (id: string, enabled: boolean) => Promise<void>;
  onSendHuman: (id: string, text: string) => Promise<boolean>;
  onRetry: (id: string) => Promise<void>;
  actionBusy: boolean;
  onGoDemo: () => void;
  onTab: (tab: OpsTab) => void;
}

const FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'rescued', label: 'Rescued' },
  { id: 'handoff', label: 'Handoff' },
  { id: 'human', label: 'Human' },
  { id: 'opt_out', label: 'STOP' },
];

const REASONS = [
  'CUSTOMER_NOT_REACHABLE',
  'COD_NOT_READY',
  'CUSTOMER_REFUSED',
  'FUTURE_DELIVERY_REQUESTED',
  'ADDRESS_ISSUE',
];

const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hi', label: 'हिंदी' },
  { id: 'ta', label: 'தமிழ்' },
];

export function LiveDesk(props: LiveDeskProps) {
  const {
    data,
    loading,
    error,
    filters,
    onFilters,
    selectedId,
    detail,
    detailLoading,
    onSelect,
    onRefresh,
    refreshing,
    onImport,
    importing,
    onTakeover,
    onSendHuman,
    onRetry,
    actionBusy,
    onGoDemo,
    onTab,
  } = props;

  const metrics = data?.metrics || null;
  const conversations = data?.conversations || [];
  const hasAny = (data?.total || 0) > 0;
  const filtersActive =
    filters.filter !== 'all' || filters.reason !== 'all' || filters.language !== 'all' || Boolean(filters.q.trim());

  return (
    <div className="live-desk">
      <section className="relative flex min-h-[660px] w-full items-center justify-center overflow-hidden rounded-[28px] border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950 md:min-h-[700px]">
        <ParallaxHeroImages images={HERO_IMAGES} className="desk-hero-parallax" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[9] bg-[radial-gradient(ellipse_55%_42%_at_50%_50%,rgba(250,250,250,0.96)_0%,rgba(250,250,250,0.96)_46%,rgba(250,250,250,0.8)_58%,rgba(250,250,250,0.4)_70%,rgba(250,250,250,0)_82%)] dark:bg-[radial-gradient(ellipse_55%_42%_at_50%_50%,rgba(10,10,10,0.96)_0%,rgba(10,10,10,0.96)_46%,rgba(10,10,10,0.8)_58%,rgba(10,10,10,0.4)_70%,rgba(10,10,10,0)_82%)]"
        />
        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center gap-4 px-4 py-16 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-neutral-200/80 bg-white/70 px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-neutral-600 shadow-sm backdrop-blur dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300">
            <span className="pulse-dot" /> Operations cockpit · Week 1 pilot
          </span>
          <h1 className="text-4xl font-bold tracking-tight text-neutral-800 drop-shadow-[0_0_20px_rgba(255,255,255,0.8)] lg:text-5xl xl:text-6xl dark:text-neutral-100 dark:drop-shadow-[0_0_20px_rgba(0,0,0,0.8)]">
            Every failed delivery, one conversation away from{' '}
            <span className="text-neutral-500 dark:text-neutral-400">saved.</span>
          </h1>
          <p className="max-w-xl text-neutral-600 drop-shadow-[0_0_10px_rgba(255,255,255,0.6)] dark:text-neutral-400 dark:drop-shadow-[0_0_10px_rgba(0,0,0,0.6)]">
            Watch the agent chase NDRs in the customer&apos;s own language, confirm before every TMS write, and hand
            exceptions to your team with the full trail.
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-neutral-300/80 bg-white/75 px-4 text-[12.5px] font-bold text-neutral-800 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:bg-white disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-100 dark:hover:bg-neutral-900"
              onClick={onRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
              Refresh
            </button>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-neutral-300/80 bg-white/75 px-4 text-[12.5px] font-bold text-neutral-800 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:bg-white disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-100 dark:hover:bg-neutral-900"
              onClick={onImport}
              disabled={importing}
            >
              {importing ? <RefreshCw size={15} className="spin" /> : <Inbox size={15} />}
              {importing ? 'Pulling NDRs…' : 'Import open NDRs'}
            </button>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-neutral-900 px-4 text-[12.5px] font-bold text-neutral-50 shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-neutral-800 disabled:opacity-60 dark:bg-neutral-50 dark:text-neutral-950 dark:hover:bg-neutral-200"
              onClick={onGoDemo}
            >
              <Sparkles size={15} />
              Live customer demo
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="alert alert-coral" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" className="alert-link" onClick={onRefresh}>
            Try again
          </button>
        </div>
      )}

      {metrics && <MetricsRow metrics={metrics} />}

      {!hasAny && !loading ? (
        <EmptyDesk onImport={onImport} importing={importing} onGoDemo={onGoDemo} onTab={onTab} />
      ) : (
        <section className="desk-grid" aria-label="Recovery desk">
          {/* ---------------- Conversation list ---------------- */}
          <aside className="pane list-pane">
            <div className="pane-head">
              <div className="pane-title">
                <h2>Conversations</h2>
                <span className="count-pill">{data?.total ?? 0}</span>
              </div>
              <span className="live-tag">
                <span className="pulse-dot pulse-blue" /> Polling live
              </span>
            </div>

            <div className="search-box">
              <Search size={15} />
              <input
                type="search"
                value={filters.q}
                onChange={(e) => onFilters({ q: e.target.value })}
                placeholder="Search name, AWB, brand, city…"
                aria-label="Search conversations"
              />
            </div>

            <div className="filter-chips" role="group" aria-label="Filter conversations">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={cx('filter-chip', filters.filter === f.id && 'active')}
                  onClick={() => onFilters({ filter: f.id })}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="filter-selects">
              <label className="select-wrap">
                <span className="sr-only">Filter by NDR reason</span>
                <select value={filters.reason} onChange={(e) => onFilters({ reason: e.target.value })}>
                  <option value="all">All reasons</option>
                  {REASONS.map((r) => (
                    <option key={r} value={r}>
                      {reasonLabel(r)}
                    </option>
                  ))}
                </select>
                <ChevronDown size={13} />
              </label>
              <label className="select-wrap">
                <span className="sr-only">Filter by language</span>
                <select value={filters.language} onChange={(e) => onFilters({ language: e.target.value })}>
                  <option value="all">All languages</option>
                  {LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={13} />
              </label>
            </div>

            <div className="conv-list" role="listbox" aria-label="NDR conversations">
              {loading && !data && (
                <>
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="conv-skeleton">
                      <span className="sk-avatar" />
                      <div>
                        <span className="sk-line w60" />
                        <span className="sk-line w80" />
                        <span className="sk-line w40" />
                      </div>
                    </div>
                  ))}
                </>
              )}
              {conversations.map((c) => {
                const selected = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={cx('conv-card', selected && 'selected')}
                    onClick={() => onSelect(c.id)}
                  >
                    <Avatar name={c.customerName} tone={toneForBrand(c.brand)} size="md" />
                    <span className="conv-body">
                      <span className="conv-line">
                        <strong>{c.customerName}</strong>
                        <time>{relativeTime(c.updatedAt)}</time>
                      </span>
                      <span className="conv-sub">
                        {c.brand} · <span className="mono">{c.awb}</span>
                      </span>
                      <span className="conv-preview">{c.preview || 'No messages yet'}</span>
                      <span className="conv-tags">
                        <ReasonChip code={c.reasonCode} subtle />
                        <OutcomeBadge outcome={c.outcome} stage={c.stage} />
                        <LangTag lang={c.language} />
                        {c.humanTakeover && <span className="human-dot" title="Human takeover" />}
                      </span>
                    </span>
                  </button>
                );
              })}
              {!loading && conversations.length === 0 && (
                <div className="list-empty">
                  <div className="list-empty-icon">
                    <Search size={18} />
                  </div>
                  <strong>No conversations match</strong>
                  <span>Try a different filter or search term.</span>
                  {filtersActive && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onFilters({ filter: 'all', reason: 'all', language: 'all', q: '' })}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>

          {/* ---------------- Chat ---------------- */}
          <ChatPane
            detail={detail}
            loading={detailLoading}
            onTakeover={onTakeover}
            onSendHuman={onSendHuman}
            onRetry={onRetry}
            actionBusy={actionBusy}
          />

          {/* ---------------- Context ---------------- */}
          <ContextPane detail={detail} loading={detailLoading} />
        </section>
      )}
    </div>
  );
}

function EmptyDesk({
  onImport,
  importing,
  onGoDemo,
  onTab,
}: {
  onImport: () => void;
  importing: boolean;
  onGoDemo: () => void;
  onTab: (tab: OpsTab) => void;
}) {
  return (
    <section className="empty-desk">
      <div className="empty-desk-art" aria-hidden="true">
        <div className="empty-orb orb-one" />
        <div className="empty-orb orb-two" />
        <div className="empty-bubble bubble-left">
          <Bot size={16} /> &ldquo;Hi! Your order is nearby — can we re-attempt tomorrow?&rdquo;
        </div>
        <div className="empty-bubble bubble-right">
          Kal subah theek hai <span>✓✓</span>
        </div>
        <div className="empty-phone">
          <MessageSquareText size={28} />
          <span>NDR Rescue</span>
        </div>
      </div>
      <div className="empty-desk-copy">
        <div className="eyebrow">Fresh desk</div>
        <h2>Bring in your first NDRs</h2>
        <p>
          Import open NDRs from the sandbox TMS with the server key, or open the customer demo to mint a fresh
          sandbox NDR and watch the agent work in four languages.
        </p>
        <div className="empty-actions">
          <button type="button" className="btn btn-dark" onClick={onImport} disabled={importing}>
            {importing ? <RefreshCw size={15} className="spin" /> : <Inbox size={15} />}
            {importing ? 'Importing…' : 'Import open NDRs'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onGoDemo}>
            Open WhatsApp demo <ArrowRight size={14} />
          </button>
        </div>
        <button type="button" className="text-link" onClick={() => onTab('brief')}>
          Read the pilot brief <ArrowRight size={13} />
        </button>
      </div>
    </section>
  );
}

function ChatPane({
  detail,
  loading,
  onTakeover,
  onSendHuman,
  onRetry,
  actionBusy,
}: {
  detail: ClientConversation | null;
  loading: boolean;
  onTakeover: (id: string, enabled: boolean) => Promise<void>;
  onSendHuman: (id: string, text: string) => Promise<boolean>;
  onRetry: (id: string) => Promise<void>;
  actionBusy: boolean;
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const msgCount = detail?.messages.length || 0;

  useEffect(() => {
    setText('');
  }, [detail?.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgCount, detail?.id]);

  if (!detail) {
    return (
      <section className="pane chat-pane chat-placeholder">
        <div className="placeholder-inner">
          <div className="placeholder-icon">
            {loading ? <RefreshCw size={22} className="spin" /> : <MessageSquareText size={24} />}
          </div>
          <h3>{loading ? 'Opening conversation…' : 'Select a conversation'}</h3>
          <p>Pick an NDR from the list to read the chat, timeline and TMS write-back trail.</p>
        </div>
      </section>
    );
  }

  const optedOut = detail.optedOut;
  const hasPendingOrFailed = Boolean(detail.pending) || detail.writebacks.some((w) => w.status === 'failed');
  const canWrite = !optedOut;

  async function submit() {
    const clean = text.trim();
    if (!clean || !detail || sending || !canWrite) return;
    setSending(true);
    try {
      const ok = await onSendHuman(detail.id, clean);
      if (ok) setText('');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="pane chat-pane">
      <header className="chat-head">
        <Avatar name={detail.customerName} tone={toneForBrand(detail.brand)} size="md" />
        <div className="chat-head-copy">
          <div className="chat-head-name">
            <strong>{detail.customerName}</strong>
            <span className="masked-phone">{detail.phoneMasked}</span>
          </div>
          <div className="chat-head-meta">
            {detail.brand} · <span className="mono">{detail.awb}</span>
          </div>
        </div>
        <div className="chat-head-tags">
          <ReasonChip code={detail.reasonCode} subtle />
          <OutcomeBadge outcome={detail.outcome} stage={detail.stage} />
        </div>
        <div className="chat-head-actions">
          {hasPendingOrFailed && (
            <button
              type="button"
              className="btn btn-amber btn-sm"
              disabled={actionBusy}
              onClick={() => void onRetry(detail.id)}
              title="Retry the TMS write-back with the same idempotency key"
            >
              {actionBusy ? <RefreshCw size={14} className="spin" /> : <RotateCcw size={14} />}
              Retry write-back
            </button>
          )}
          <button
            type="button"
            className={cx('btn btn-sm', detail.humanTakeover ? 'btn-ghost' : 'btn-soft')}
            disabled={actionBusy}
            onClick={() => void onTakeover(detail.id, !detail.humanTakeover)}
          >
            {detail.humanTakeover ? <Bot size={14} /> : <Headset size={14} />}
            {detail.humanTakeover ? 'Release to autopilot' : 'Take over'}
          </button>
        </div>
      </header>

      {detail.humanTakeover && (
        <div className="takeover-banner">
          <Headset size={14} />
          <span>
            <strong>Human takeover active.</strong> Autopilot and reminders are paused — your replies are sent as an
            ops specialist.
          </span>
        </div>
      )}
      {optedOut && (
        <div className="takeover-banner takeover-stop">
          <AlertTriangle size={14} />
          <span>
            <strong>Customer sent STOP.</strong> All automated and manual messaging is disabled for this shipment.
          </span>
        </div>
      )}
      {detail.stage === 'handoff' && !optedOut && (
        <div className="takeover-banner takeover-handoff">
          <Headset size={14} />
          <span>
            <strong>Waiting with ops.</strong> No reply after one reminder or a failed write-back — jump in below.
          </span>
        </div>
      )}

      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-day">
          <span>Today · IST</span>
        </div>
        {detail.messages.map((m) => {
          if (m.role === 'system' || m.kind === 'note') {
            return (
              <div key={m.id} className="chat-note">
                <span>{m.text}</span>
              </div>
            );
          }
          const isOutbound = m.role === 'agent' || m.role === 'human';
          const label =
            m.role === 'customer'
              ? detail.customerName
              : m.role === 'human'
                ? 'You · Ops specialist'
                : 'Dellivery AI';
          return (
            <div key={m.id} className={cx('msg-row', isOutbound ? 'outbound' : 'inbound')}>
              <div className="msg-label">
                {m.role === 'agent' && <Bot size={12} />}
                {m.role === 'human' && <Headset size={12} />}
                {m.role === 'customer' && <UserRound size={12} />}
                <span>{label}</span>
                {m.kind === 'opener' && <em>reason-specific opener</em>}
                {m.kind === 'confirmation' && <em>confirmation</em>}
                {m.kind === 'reminder' && <em>single reminder</em>}
                {m.kind === 'reply' && m.role === 'agent' && <em>autopilot</em>}
              </div>
              <div className={cx('msg-bubble', `bubble-${m.role}`)}>
                <p>{m.text}</p>
                <time>{clockTime(m.at)}</time>
              </div>
            </div>
          );
        })}
      </div>

      <div className="chat-composer">
        {detail.pending && (
          <div className="pending-hint">
            <CalendarClock size={13} />
            <span>
              Waiting on customer confirmation: <strong>{detail.pending.summary}</strong>
            </span>
          </div>
        )}
        <div className="composer-row">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder={
              optedOut
                ? 'Customer opted out — messaging is disabled'
                : detail.humanTakeover
                  ? 'Reply as an ops specialist…'
                  : 'Type to take over and reply as a human…'
            }
            rows={1}
            disabled={!canWrite || sending}
            aria-label="Reply to customer as a human specialist"
          />
          <button
            type="button"
            className="send-btn"
            onClick={() => void submit()}
            disabled={!canWrite || sending || !text.trim()}
            aria-label="Send human reply"
          >
            {sending ? <RefreshCw size={16} className="spin" /> : <Send size={16} />}
          </button>
        </div>
        <div className="composer-foot">
          {detail.humanTakeover ? (
            <span>
              <Headset size={12} /> Replying as a human pauses the autopilot.
            </span>
          ) : (
            <span>
              <Bot size={12} /> Sending takes over from autopilot. Every reply passes the safety guard.
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function ContextPane({ detail, loading }: { detail: ClientConversation | null; loading: boolean }) {
  const [view, setView] = useState<'agent' | 'tms'>('agent');
  const events = useMemo(() => (detail ? [...detail.events].reverse().slice(0, 40) : []), [detail]);
  const tmsEvents = useMemo(
    () => (detail ? [...(detail.tmsTimeline || [])].reverse() : []),
    [detail],
  );

  useEffect(() => {
    setView('agent');
  }, [detail?.id]);

  if (!detail) {
    return (
      <aside className="pane context-pane context-empty">
        <div className="placeholder-inner small">
          <div className="placeholder-icon">
            {loading ? <RefreshCw size={20} className="spin" /> : <Sparkles size={20} />}
          </div>
          <h3>Shipment context</h3>
          <p>Customer, order, write-back status and the full audit trail will appear here.</p>
        </div>
      </aside>
    );
  }

  const failed = detail.writebacks.some((w) => w.status === 'failed');
  return (
    <aside className="pane context-pane">
      <div className="context-scroll">
        <div className="ctx-customer">
          <Avatar name={detail.customerName} tone={toneForBrand(detail.brand)} size="lg" />
          <div className="ctx-customer-copy">
            <strong>{detail.customerName}</strong>
            <span>
              {detail.phoneMasked} · {languageLabel(detail.language)}
            </span>
            <span>
              {detail.city} · {detail.pincode}
            </span>
          </div>
        </div>

        <div className="ctx-status-strip">
          <div>
            <span>Autopilot stage</span>
            <strong>{stageLabel(detail.stage)}</strong>
          </div>
          <div>
            <span>Reminder</span>
            <strong>
              {detail.reminderCount > 0
                ? `Sent ${relativeTime(detail.reminderSentAt)}`
                : detail.reminderDueAt
                  ? `Due ${relativeTime(detail.reminderDueAt).replace(' ago', '')}`
                  : 'Not armed'}
            </strong>
          </div>
          <div>
            <span>Handoff</span>
            <strong>
              {detail.handoffAt
                ? relativeTime(detail.handoffAt)
                : detail.handoffDueAt
                  ? `Due ${relativeTime(detail.handoffDueAt).replace(' ago', '')}`
                  : '—'}
            </strong>
          </div>
        </div>

        <div className="ctx-section">
          <h3>Shipment</h3>
          <dl className="kv-list">
            <div>
              <dt>AWB</dt>
              <dd className="mono">{detail.awb}</dd>
            </div>
            <div>
              <dt>NDR reason</dt>
              <dd>
                <ReasonChip code={detail.reasonCode} subtle />
              </dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>
                {detail.itemName} × {detail.itemQty}
              </dd>
            </div>
            <div>
              <dt>COD amount</dt>
              <dd>₹{detail.codAmount.toLocaleString('en-IN')}</dd>
            </div>
            <div>
              <dt>Payment mode</dt>
              <dd>{titleCase(detail.paymentMode)}</dd>
            </div>
            <div>
              <dt>Brand</dt>
              <dd>{detail.brand}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{titleCase(detail.origin)}</dd>
            </div>
          </dl>
          <div className="ctx-remark">
            <span>Courier remark</span>
            <p>{detail.courierRemark || '—'}</p>
          </div>
        </div>

        {detail.pending && (
          <div className={cx('pending-box', failed && 'pending-danger')}>
            <div className="pending-box-head">
              {failed ? <AlertTriangle size={14} /> : <CalendarClock size={14} />}
              <span>{failed ? 'Write-back needs a safe retry' : 'Prepared action — awaiting confirmation'}</span>
            </div>
            <strong>{detail.pending.summary}</strong>
            <span className="pending-type">{titleCase(detail.pending.type)}</span>
            <KeyCode value={detail.pending.idempotencyKey} />
          </div>
        )}

        <VoiceCallbackBox conversationId={detail.id} optedOut={detail.optedOut} />

        <div className="ctx-section">
          <div className="ctx-section-head">
            <h3>TMS write-backs</h3>
            <span className="tiny-count">{detail.writebacks.length}</span>
          </div>
          {detail.writebacks.length === 0 ? (
            <div className="wb-empty">
              No write-back yet. The agent writes only after the customer explicitly confirms.
            </div>
          ) : (
            <div className="wb-list">
              {detail.writebacks.map((w) => (
                <div key={w.id} className={cx('wb-item', `wb-${w.status}`)}>
                  <div className="wb-top">
                    <StatusPill status={w.status} />
                    <strong>{titleCase(w.action)}</strong>
                    <span className="wb-attempts">×{w.attempts}</span>
                  </div>
                  <KeyCode value={`${w.idempotencyKey.slice(0, 34)}…`} />
                  {w.verifiedAfterFailure && (
                    <div className="wb-verified">
                      <BadgeCheck size={13} />
                      Verified after a lost response — no second write sent
                    </div>
                  )}
                  {w.error && <div className="wb-error">{w.error}</div>}
                  <div className="wb-time">{dateTime(w.updatedAt)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="ctx-section">
          <div className="ctx-tabs" role="tablist" aria-label="Timeline view">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'agent'}
              className={cx('ctx-tab', view === 'agent' && 'active')}
              onClick={() => setView('agent')}
            >
              Full timeline <span>{detail.events.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'tms'}
              className={cx('ctx-tab', view === 'tms' && 'active')}
              onClick={() => setView('tms')}
            >
              TMS record <span>{detail.tmsTimeline?.length || 0}</span>
            </button>
          </div>

          {view === 'agent' ? (
            <ol className="timeline">
              {events.map((e) => (
                <li key={e.id} className={cx('tl-item', `tone-${e.tone || 'neutral'}`)}>
                  <span className="tl-dot" />
                  <div className="tl-body">
                    <div className="tl-title">{e.title}</div>
                    {e.detail && <div className="tl-detail">{e.detail}</div>}
                    <time>{clockTime(e.at)} · {relativeTime(e.at)}</time>
                  </div>
                </li>
              ))}
            </ol>
          ) : tmsEvents.length === 0 ? (
            <div className="wb-empty">No TMS shipment events captured yet.</div>
          ) : (
            <ol className="timeline">
              {tmsEvents.map((t, i) => (
                <li key={`${t.at}-${t.event}-${i}`} className="tl-item tone-success">
                  <span className="tl-dot" />
                  <div className="tl-body">
                    <div className="tl-title mono">{t.event}</div>
                    {t.detail && <div className="tl-detail">{t.detail}</div>}
                    <time>{dateTime(t.at)}</time>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </aside>
  );
}

/**
 * Bonus: voice-callback queue box. Auto-queued on ops handoff (no reply / failed
 * write-back) with masked phone only; ops can also queue or mark tasks manually.
 */
function VoiceCallbackBox({ conversationId, optedOut }: { conversationId: string; optedOut: boolean }) {
  const [task, setTask] = useState<VoiceCallbackTaskClient | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTask(null);
    fetch(`/api/ops/voice?conversation_id=${encodeURIComponent(conversationId)}`, { cache: 'no-store' })
      .then(async (res) => {
        const json = (await res.json()) as { tasks?: VoiceCallbackTaskClient[]; error?: { message?: string } };
        if (!res.ok) throw new Error(json.error?.message || `Request failed (${res.status})`);
        const mine = (json.tasks || []).find((t) => t.conversationId === conversationId) || null;
        if (!cancelled) setTask(mine);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load callback task.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  async function queue() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ops/conversations/${encodeURIComponent(conversationId)}/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const json = (await res.json()) as { task?: VoiceCallbackTaskClient; error?: { message?: string } };
      if (!res.ok || !json.task) throw new Error(json.error?.message || `Request failed (${res.status})`);
      setTask(json.task);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not queue callback.');
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: VoiceCallbackTaskClient['status']) {
    if (!task || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ops/voice/${encodeURIComponent(task.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = (await res.json()) as { task?: VoiceCallbackTaskClient; error?: { message?: string } };
      if (!res.ok || !json.task) throw new Error(json.error?.message || `Request failed (${res.status})`);
      setTask(json.task);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update callback task.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ctx-section">
      <div className="ctx-section-head">
        <h3>Voice callback</h3>
        {task && <span className={`voice-status voice-status-${task.status}`}>{task.status}</span>}
      </div>
      {loading ? (
        <div className="wb-empty">Checking callback queue…</div>
      ) : task ? (
        <div className="voice-card">
          <div className="voice-card-top">
            <PhoneCall size={13} />
            <strong>
              {task.customerFirstName} · {task.phoneMasked}
            </strong>
          </div>
          <span className="voice-meta">
            {task.source === 'auto_handoff' ? 'Auto-queued on ops handoff' : 'Queued manually by ops'} ·{' '}
            {task.dispatched ? 'sent to voice provider' : 'in-console queue (dry run)'}
          </span>
          {task.dispatchError && <span className="voice-error">Voice provider: {task.dispatchError}</span>}
          {task.note && <span className="voice-meta">Note: {task.note}</span>}
          <div className="voice-actions">
            {task.status === 'queued' ? (
              <>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={busy}
                  onClick={() => void setStatus('called')}
                >
                  <Check size={12} /> Mark called
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => void setStatus('skipped')}
                >
                  Skip
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy || optedOut}
                onClick={() => void setStatus('queued')}
              >
                <RotateCcw size={12} /> Re-queue
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="voice-empty">
          <p>
            No callback queued. Handoffs to ops (no reply or failed write-back) queue one automatically — masked
            phone only.
          </p>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy || optedOut} onClick={() => void queue()}>
            {busy ? <RefreshCw size={12} className="spin" /> : <PhoneCall size={12} />} Queue callback
          </button>
        </div>
      )}
      {error && <span className="voice-error">{error}</span>}
    </div>
  );
}
