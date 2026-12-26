'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { ClientConversation, OpsListPayload } from '@/lib/client-types';
import { EvalReport } from './ops/EvalReport';
import { LiveDesk, type DeskFilters } from './ops/LiveDesk';
import { PilotBrief } from './ops/PilotBrief';
import { Sidebar, type OpsTab } from './ops/Sidebar';

const TAB_LABEL: Record<OpsTab, string> = {
  desk: 'Live Desk',
  eval: 'Eval Report',
  brief: 'Pilot Brief',
};

const DEFAULT_FILTERS: DeskFilters = { filter: 'all', reason: 'all', language: 'all', q: '' };

interface Notice {
  kind: 'success' | 'error';
  text: string;
}

export default function OpsConsole() {
  const router = useRouter();
  const [tab, setTab] = useState<OpsTab>('desk');
  const [data, setData] = useState<OpsListPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<DeskFilters>(DEFAULT_FILTERS);
  const [debouncedQ, setDebouncedQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ClientConversation | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [clock, setClock] = useState('');

  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;
  const requestSeq = useRef(0);

  const notify = useCallback((kind: Notice['kind'], text: string) => {
    setNotice({ kind, text });
  }, []);

  // Deep links: /?tab=eval or /?tab=brief opens that workspace tab directly.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (requested === 'eval' || requested === 'brief' || requested === 'desk') setTab(requested);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const tick = () => {
      setClock(
        new Intl.DateTimeFormat('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata',
        }).format(new Date()),
      );
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(filters.q.trim()), 300);
    return () => clearTimeout(t);
  }, [filters.q]);

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    if (filters.filter !== 'all') sp.set('filter', filters.filter);
    if (filters.reason !== 'all') sp.set('reason', filters.reason);
    if (filters.language !== 'all') sp.set('language', filters.language);
    if (debouncedQ) sp.set('q', debouncedQ);
    return sp.toString();
  }, [filters.filter, filters.reason, filters.language, debouncedQ]);

  const loadList = useCallback(
    async (silent = false) => {
      const seq = ++requestSeq.current;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/ops/conversations${queryString ? `?${queryString}` : ''}`, {
          cache: 'no-store',
        });
        const json = (await res.json()) as Partial<OpsListPayload> & { error?: { message?: string } };
        if (seq !== requestSeq.current) return;
        if (!res.ok) throw new Error(json.error?.message || `Request failed (${res.status})`);
        const payload: OpsListPayload = {
          conversations: json.conversations || [],
          metrics: json.metrics as OpsListPayload['metrics'],
          total: json.total || 0,
          generatedAt: json.generatedAt || new Date().toISOString(),
        };
        setData(payload);
        setError(null);
        const list = payload.conversations;
        if (list.length > 0) {
          if (!selectedRef.current || !list.some((c) => c.id === selectedRef.current)) {
            setSelectedId(list[0].id);
          }
        } else if (!selectedRef.current) {
          setDetail(null);
        }
      } catch (err) {
        if (seq !== requestSeq.current) return;
        const message = err instanceof Error ? err.message : 'Could not load conversations.';
        if (!silent) setError(message);
      } finally {
        if (!silent && seq === requestSeq.current) setLoading(false);
      }
    },
    [queryString],
  );

  const loadDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const res = await fetch(`/api/ops/conversations/${encodeURIComponent(id)}`, { cache: 'no-store' });
      const json = (await res.json()) as { conversation?: ClientConversation; error?: { message?: string } };
      if (!res.ok || !json.conversation) throw new Error(json.error?.message || `Request failed (${res.status})`);
      if (selectedRef.current === id) {
        setDetail(json.conversation);
      }
    } catch (err) {
      if (!silent) {
        setDetail(null);
        notify('error', err instanceof Error ? err.message : 'Could not load the conversation.');
      }
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, [notify]);

  // Initial + filter-driven list fetch (always once on mount).
  useEffect(() => {
    void loadList(false);
  }, [loadList]);

  // Detail fetch when selection changes.
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setDetail(null);
    void loadDetail(selectedId, false);
  }, [selectedId, loadDetail]);

  // Live polling: list + selected conversation, silently.
  useEffect(() => {
    if (tab !== 'desk') return;
    const id = setInterval(() => {
      void loadList(true);
      if (selectedRef.current) void loadDetail(selectedRef.current, true);
    }, 8000);
    return () => clearInterval(id);
  }, [tab, loadList, loadDetail]);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadList(true);
      if (selectedRef.current) await loadDetail(selectedRef.current, true);
    } finally {
      setRefreshing(false);
    }
  }, [loadList, loadDetail]);

  const handleFilters = useCallback((patch: Partial<DeskFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleImport = useCallback(async () => {
    if (importing) return;
    setImporting(true);
    try {
      const res = await fetch('/api/ops/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 10 }),
      });
      const json = (await res.json()) as {
        created?: number;
        conversationIds?: string[];
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message || `Import failed (${res.status})`);
      const created = json.created ?? 0;
      if (created > 0) {
        notify('success', `${created} new NDR conversation${created === 1 ? '' : 's'} opened from the sandbox TMS feed.`);
        const firstNew = json.conversationIds?.[0];
        setFilters(DEFAULT_FILTERS);
        setDebouncedQ('');
        await loadList(true);
        if (firstNew) setSelectedId(firstNew);
      } else {
        notify('success', 'Every open NDR in the current feed already has a conversation. Start a fresh one from the demo.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }, [importing, loadList, notify]);

  const handleTakeover = useCallback(
    async (id: string, enabled: boolean) => {
      if (actionBusy) return;
      setActionBusy(true);
      try {
        const res = await fetch(`/api/ops/conversations/${encodeURIComponent(id)}/takeover`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled }),
        });
        const json = (await res.json()) as { conversation?: ClientConversation; error?: { message?: string } };
        if (!res.ok || !json.conversation) throw new Error(json.error?.message || `Request failed (${res.status})`);
        setDetail(json.conversation);
        notify('success', enabled ? 'You are in control. Autopilot and reminders are paused.' : 'Conversation released back to autopilot.');
        void loadList(true);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Could not update takeover.');
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, loadList, notify],
  );

  const handleSendHuman = useCallback(
    async (id: string, text: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/ops/conversations/${encodeURIComponent(id)}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        const json = (await res.json()) as { conversation?: ClientConversation; error?: { message?: string } };
        if (!res.ok || !json.conversation) throw new Error(json.error?.message || `Request failed (${res.status})`);
        setDetail(json.conversation);
        void loadList(true);
        return true;
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Could not send the reply.');
        return false;
      }
    },
    [loadList, notify],
  );

  const handleRetry = useCallback(
    async (id: string) => {
      if (actionBusy) return;
      setActionBusy(true);
      try {
        const res = await fetch(`/api/ops/conversations/${encodeURIComponent(id)}/retry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        const json = (await res.json()) as {
          ok?: boolean;
          conversation?: ClientConversation;
          error?: { message?: string };
        };
        if (!res.ok || !json.conversation) throw new Error(json.error?.message || `Request failed (${res.status})`);
        setDetail(json.conversation);
        notify(
          json.ok ? 'success' : 'error',
          json.ok
            ? 'Write-back retried with the same Idempotency-Key and confirmed by TMS.'
            : 'Retry did not confirm — the pending action is kept so it can be retried safely.',
        );
        void loadList(true);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Retry failed.');
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, loadList, notify],
  );

  const goDemo = useCallback(() => router.push('/demo'), [router]);

  return (
    <div className="app-shell">
      <Sidebar tab={tab} onTab={setTab} metrics={data?.metrics || null} onDemo={goDemo} />

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-crumb">Dellivery NDR Rescue</span>
            <span className="topbar-sep">/</span>
            <span className="topbar-current">{TAB_LABEL[tab]}</span>
          </div>
          <div className="topbar-right">
            <span className="topbar-chip topbar-chip-live">
              <span className="pulse-dot pulse-lime" /> Sandbox TMS connected
            </span>
            <span className="topbar-date">{clock || 'IST'} IST</span>
            <span className="topbar-avatar" title="Pilot operator">
              AJ
            </span>
          </div>
        </header>

        <main className="main-content">
          {tab === 'desk' && (
            <LiveDesk
              data={data}
              loading={loading}
              error={error}
              filters={filters}
              onFilters={handleFilters}
              selectedId={selectedId}
              detail={detail}
              detailLoading={detailLoading}
              onSelect={setSelectedId}
              onRefresh={() => void refreshAll()}
              refreshing={refreshing}
              onImport={() => void handleImport()}
              importing={importing}
              onTakeover={handleTakeover}
              onSendHuman={handleSendHuman}
              onRetry={handleRetry}
              actionBusy={actionBusy}
              onGoDemo={goDemo}
              onTab={setTab}
            />
          )}
          {tab === 'eval' && <EvalReport onTab={setTab} />}
          {tab === 'brief' && <PilotBrief onTab={setTab} onDemo={goDemo} />}
        </main>
      </div>

      {notice && (
        <div className={`toast ${notice.kind === 'success' ? 'toast-success' : 'toast-error'}`} role="status">
          {notice.kind === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
