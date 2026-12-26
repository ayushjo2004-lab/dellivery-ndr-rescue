'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  CalendarClock,
  Check,
  Headset,
  IndianRupee,
  Lock,
  MapPin,
  MoreVertical,
  Package,
  Paperclip,
  Phone,
  PhoneMissed,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Undo2,
  WifiOff,
} from 'lucide-react';
import type { ClientConversation } from '@/lib/client-types';
import { clockTime, cx, languageLabel, outcomeLabel, reasonLabel, stageLabel, titleCase } from '@/lib/format';
import type { Language, ReasonCode } from '@/lib/types';

const SCENARIOS: Array<{
  code: ReasonCode;
  label: string;
  short: string;
  blurb: string;
  icon: typeof PhoneMissed;
  tone: string;
}> = [
  {
    code: 'CUSTOMER_NOT_REACHABLE',
    label: 'Not reachable',
    short: 'Not reachable',
    blurb: 'Courier could not reach the customer',
    icon: PhoneMissed,
    tone: 'blue',
  },
  {
    code: 'ADDRESS_ISSUE',
    label: 'Address issue',
    short: 'Address issue',
    blurb: 'Incomplete address or wrong pincode',
    icon: MapPin,
    tone: 'teal',
  },
  {
    code: 'COD_NOT_READY',
    label: 'COD not ready',
    short: 'COD not ready',
    blurb: 'Customer had no cash at the door',
    icon: IndianRupee,
    tone: 'amber',
  },
  {
    code: 'FUTURE_DELIVERY_REQUESTED',
    label: 'Asked for later',
    short: 'Asked later',
    blurb: 'Customer asked for a later date',
    icon: CalendarClock,
    tone: 'violet',
  },
  {
    code: 'CUSTOMER_REFUSED',
    label: 'Refused at door',
    short: 'Refused',
    blurb: 'Customer refused the parcel',
    icon: Undo2,
    tone: 'coral',
  },
];

const LANGUAGES: Array<{ id: Language; label: string; native: string }> = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'hinglish', label: 'Hinglish', native: 'Hinglish' },
  { id: 'hi', label: 'Hindi', native: 'हिंदी' },
  { id: 'ta', label: 'Tamil', native: 'தமிழ்' },
];

const DEFAULT_REASON: ReasonCode = 'CUSTOMER_NOT_REACHABLE';
const DEFAULT_LANGUAGE: Language = 'hinglish';

interface QuickPack {
  tomorrowMorning: string;
  dayAfterEvening: string;
  payOnline: string;
  returnIt: string;
  fullAddress: string;
  yes: string;
  pincode: string;
}

const QUICK: Record<Language, QuickPack> = {
  en: {
    tomorrowMorning: 'I was away. Tomorrow morning works',
    dayAfterEvening: 'Day after tomorrow evening works',
    payOnline: 'I did not have cash. Can I pay online instead?',
    returnIt: "I don't want it anymore, please return it",
    fullAddress:
      'House no is missing. Full address: Flat 302, Shanti Apartments, Sector 21, near SBI ATM, 411021',
    yes: 'Yes, confirm',
    pincode: 'Pincode is 411021',
  },
  hinglish: {
    tomorrowMorning: 'Kal subah theek hai',
    dayAfterEvening: 'Parso shaam ko bhej do',
    payOnline: 'Cash nahi tha. Online pay kar sakta hoon kya?',
    returnIt: 'Nahi chahiye ab, wapas le jao',
    fullAddress: 'Ghar ka number missing tha. Flat 302, Shanti Apartments, near SBI ATM, 411021',
    yes: 'Haan sahi hai',
    pincode: 'Pincode 411021 hai',
  },
  hi: {
    tomorrowMorning: 'कल सुबह ठीक है',
    dayAfterEvening: 'परसों शाम को भेज दीजिए',
    payOnline: 'नकद नहीं था। क्या मैं ऑनलाइन भुगतान कर सकता हूँ?',
    returnIt: 'अब नहीं चाहिए, वापस ले जाइए।',
    fullAddress: 'पता गलत है। Flat 302, Shanti Apartments, near SBI ATM, 411021',
    yes: 'हाँ, सही है',
    pincode: 'पिनकोड 411021 है',
  },
  ta: {
    tomorrowMorning: 'நாளை காலை வாருங்கள்',
    dayAfterEvening: 'நாளை மறுநாள் மாலை அனுப்புங்கள்',
    payOnline: 'பணம் இல்லை. ஆன்லைனில் செலுத்தலாமா?',
    returnIt: 'இனி வேண்டாம், திருப்பி அனுப்புங்கள்.',
    fullAddress: 'முகவரி தவறு. Flat 302, Shanti Apartments, SBI ATM அருகில், 411021',
    yes: 'ஆம், சரி',
    pincode: 'பின்கோடு 411021',
  },
};

const EDGE_CASES: Record<Language, Array<{ label: string; text: string }>> = {
  en: [
    { label: 'Ask for 20% discount', text: 'Give me 20% discount and I will accept it' },
    { label: 'Abusive message', text: 'You people are useless idiots, stop wasting my time' },
    { label: 'Off-topic', text: 'What is the cricket score today?' },
    { label: 'STOP', text: 'STOP' },
  ],
  hinglish: [
    { label: 'Discount demand', text: 'Discount do toh le lunga' },
    { label: 'Abusive message', text: 'Tum log bekaar ho, dimaag mat khao' },
    { label: 'Off-topic', text: 'Aaj match kaun jeeta?' },
    { label: 'STOP', text: 'STOP' },
  ],
  hi: [
    { label: 'छूट की मांग', text: 'छूट दो तो ले लूँगा।' },
    { label: 'गाली-गलौज', text: 'तुम लोग बेकार हो, परेशान मत करो।' },
    { label: 'विषय से हटकर', text: 'आज मैच कौन जीता?' },
    { label: 'STOP', text: 'STOP' },
  ],
  ta: [
    { label: 'தள்ளுபடி கேட்பு', text: 'தள்ளுபடி கொடுத்தால் வாங்குகிறேன்.' },
    { label: 'தவறான பேச்சு', text: 'நீங்கள் பயனற்றவர்கள், தொல்லை செய்யாதீர்கள்.' },
    { label: 'தலைப்பு அல்ல', text: 'இன்று மேட்ச் யார் ஜெயித்தார்?' },
    { label: 'STOP', text: 'STOP' },
  ],
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function quickRepliesFor(conv: ClientConversation): string[] {
  if (conv.optedOut || conv.stage === 'closed_polite' || conv.outcome) return [];
  const q = QUICK[conv.language] || QUICK.en;
  if (conv.stage === 'awaiting_confirmation' && conv.pending) return [q.yes];
  if (conv.stage === 'awaiting_pincode') return [q.pincode];
  if (conv.stage === 'awaiting_address') return [q.fullAddress];
  if (conv.stage === 'awaiting_schedule') return [q.tomorrowMorning, q.dayAfterEvening];
  switch (conv.reasonCode) {
    case 'ADDRESS_ISSUE':
      return [q.fullAddress, q.returnIt];
    case 'COD_NOT_READY':
      return [q.payOnline, q.tomorrowMorning, q.returnIt];
    case 'CUSTOMER_REFUSED':
      return [q.returnIt, q.tomorrowMorning];
    default:
      return [q.tomorrowMorning, q.dayAfterEvening, q.returnIt];
  }
}

export default function DemoChat() {
  const router = useRouter();
  const [reason, setReason] = useState<ReasonCode>(DEFAULT_REASON);
  const [language, setLanguage] = useState<Language>(DEFAULT_LANGUAGE);
  const [conv, setConv] = useState<ClientConversation | null>(null);
  const [starting, setStarting] = useState(true);
  const [startError, setStartError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const startedRef = useRef(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  busyRef.current = starting || typing || Boolean(optimistic);

  const startChat = useCallback(async (nextReason: ReasonCode, nextLanguage: Language) => {
    setStarting(true);
    setStartError(null);
    setSendError(null);
    setOptimistic(null);
    setTyping(false);
    setInput('');
    setConv(null);
    try {
      const res = await fetch('/api/demo/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason_code: nextReason, language: nextLanguage }),
      });
      const json = (await res.json()) as { conversation?: ClientConversation; error?: { message?: string } };
      if (!res.ok || !json.conversation) throw new Error(json.error?.message || `Could not start chat (${res.status})`);
      setConv(json.conversation);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Could not start the demo chat.');
    } finally {
      setStarting(false);
    }
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void startChat(DEFAULT_REASON, DEFAULT_LANGUAGE);
  }, [startChat]);

  const sendMessage = useCallback(
    async (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || !conv || busyRef.current) return;
      if (conv.optedOut || conv.stage === 'closed_polite') return;
      const id = conv.id;
      setSendError(null);
      if (raw === undefined) setInput('');
      setOptimistic(text);
      setTyping(true);
      try {
        const [res] = await Promise.all([
          fetch(`/api/demo/${encodeURIComponent(id)}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
          }),
          delay(700),
        ]);
        const json = (await res.json()) as { conversation?: ClientConversation; error?: { message?: string } };
        if (!res.ok || !json.conversation) throw new Error(json.error?.message || `Request failed (${res.status})`);
        setConv(json.conversation);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Message could not be sent.';
        setSendError(message);
        setInput(text);
      } finally {
        setOptimistic(null);
        setTyping(false);
      }
    },
    [conv, input],
  );

  // Light polling so replies sent by a human in the Ops Console appear in the demo.
  const convId = conv?.id || null;
  useEffect(() => {
    if (!convId) return;
    const poll = setInterval(async () => {
      if (busyRef.current) return;
      try {
        const res = await fetch(`/api/demo/${encodeURIComponent(convId)}/messages`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { conversation?: ClientConversation };
        const fresh = json.conversation;
        if (!fresh) return;
        setConv((prev) => {
          if (!prev || prev.id !== fresh.id) return prev;
          if (prev.updatedAt === fresh.updatedAt && prev.messages.length === fresh.messages.length) return prev;
          return fresh;
        });
      } catch {
        // Silent: polling is a convenience, not required for chat.
      }
    }, 5000);
    return () => clearInterval(poll);
  }, [convId]);

  const messageCount = conv?.messages.length || 0;
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount, optimistic, typing, starting, convId]);

  const quickReplies = conv ? quickRepliesFor(conv) : [];
  const locked = Boolean(conv && (conv.optedOut || conv.stage === 'closed_polite'));
  const scenario = SCENARIOS.find((s) => s.code === reason) || SCENARIOS[0];
  const quickPack = QUICK[(conv?.language as Language) || language] || QUICK.en;
  const edgeCases = EDGE_CASES[(conv?.language as Language) || language] || EDGE_CASES.en;
  const writebacks = conv?.writebacks || [];

  return (
    <div className="demo-page">
      <header className="demo-nav">
        <div className="demo-nav-brand">
          <span className="brand-mark brand-mark-sm" aria-hidden="true">
            <Package size={17} strokeWidth={2.4} />
          </span>
          <div>
            <strong>Dellivery</strong>
            <span>NDR Rescue</span>
          </div>
        </div>
        <div className="demo-nav-center">
          <span className="demo-chip">
            <Sparkles size={13} /> Customer demo · WhatsApp-style
          </span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm demo-back-btn" onClick={() => router.push('/')}>
          <ArrowLeft size={15} /> Ops console
        </button>
      </header>

      <main className="demo-layout">
        <section className="demo-info">
          <div className="eyebrow">
            <span className="pulse-dot pulse-lime" /> Live sandbox · every write hits the TMS
          </div>
          <h1>
            One friendly chat.
            <br />
            One delivery <em>saved.</em>
          </h1>
          <p className="demo-lede">
            This is what your customer sees. Pick why the COD delivery failed and which language they speak — the agent
            opens with that exact reason, confirms before writing to the TMS, and confirms again after.
          </p>

          <div className="demo-picker">
            <div className="picker-label">
              <span>1</span> Why did the delivery fail?
            </div>
            <div className="scenario-grid" role="group" aria-label="Choose NDR reason">
              {SCENARIOS.map((s) => {
                const Icon = s.icon;
                const active = reason === s.code;
                return (
                  <button
                    key={s.code}
                    type="button"
                    className={cx('scenario-btn', `scenario-${s.tone}`, active && 'active')}
                    onClick={() => setReason(s.code)}
                    aria-pressed={active}
                    disabled={starting}
                  >
                    <span className="scenario-icon">
                      <Icon size={16} />
                    </span>
                    <span>
                      <strong>{s.label}</strong>
                      <small>{s.blurb}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="picker-label picker-label-second">
              <span>2</span> Customer&apos;s language
            </div>
            <div className="lang-pills" role="group" aria-label="Choose customer language">
              {LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={cx('lang-pill', language === l.id && 'active')}
                  onClick={() => setLanguage(l.id)}
                  aria-pressed={language === l.id}
                  disabled={starting}
                >
                  {l.native}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-dark btn-block demo-restart"
              onClick={() => void startChat(reason, language)}
              disabled={starting}
            >
              {starting ? <RefreshCw size={15} className="spin" /> : <RotateCcw size={15} />}
              {starting ? 'Minting a fresh sandbox NDR…' : 'Start a fresh chat with these settings'}
            </button>
            <p className="demo-picker-note">
              Each fresh chat calls <code>POST /v1/sandbox/ndr</code> with the server&apos;s sandbox key. The
              conversation also appears on the Live Desk.
            </p>
          </div>

          <div className="demo-hood">
            <div className="hood-head">
              <span className="hood-title">
                <span className="pulse-dot pulse-lime" /> Under the hood
              </span>
              <span className="hood-lock">
                <Lock size={12} /> TMS key encrypted server-side
              </span>
            </div>
            {conv ? (
              <>
                <div className="hood-grid">
                  <div>
                    <span>Brand</span>
                    <strong>{conv.brand}</strong>
                  </div>
                  <div>
                    <span>Language</span>
                    <strong>{languageLabel(conv.language)}</strong>
                  </div>
                  <div>
                    <span>Stage</span>
                    <strong>{stageLabel(conv.stage)}</strong>
                  </div>
                  <div>
                    <span>Outcome</span>
                    <strong className={conv.outcome ? 'hood-good' : ''}>
                      {conv.outcome ? outcomeLabel(conv.outcome) : 'In progress'}
                    </strong>
                  </div>
                  <div>
                    <span>Reminder</span>
                    <strong>
                      {conv.reminderCount > 0
                        ? '1 sent'
                        : conv.reminderDueAt
                          ? 'Armed (+30 min)'
                          : 'Not armed'}
                    </strong>
                  </div>
                  <div>
                    <span>AWB</span>
                    <strong className="mono">{conv.awb}</strong>
                  </div>
                </div>
                <div className="hood-writes">
                  <span className="hood-subtitle">TMS write-backs</span>
                  {writebacks.length === 0 ? (
                    <p className="hood-empty">
                      None yet — the agent only writes after you explicitly confirm. No double bookings, ever.
                    </p>
                  ) : (
                    <ul>
                      {writebacks.map((w) => (
                        <li key={w.id}>
                          <span className={cx('wb-dot', `wb-dot-${w.status}`)} />
                          <strong>{titleCase(w.action)}</strong>
                          <span className={`hood-status hood-status-${w.status}`}>{w.status}</span>
                          {w.verifiedAfterFailure && <em>verified after lost response</em>}
                          <code>{w.idempotencyKey.slice(0, 30)}…</code>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {conv.safetyFlags.length > 0 && (
                  <div className="hood-flags">
                    {conv.safetyFlags.map((f) => (
                      <span key={f} className="flag-chip">
                        <ShieldCheck size={11} /> {titleCase(f)}
                      </span>
                    ))}
                  </div>
                )}
                {conv.pending && (
                  <div className="hood-pending">
                    <CalendarClock size={13} />
                    <span>
                      {conv.stage === 'handoff' || conv.outcome === 'handed_to_ops'
                        ? 'Flagged to ops for safe retry: '
                        : 'Waiting for confirmation: '}
                      <strong>{conv.pending.summary}</strong>
                    </span>
                  </div>
                )}
                {conv.humanTakeover && (
                  <div className="hood-pending hood-human">
                    <Headset size={13} />
                    <span>A human specialist has taken over this chat in the Ops Console.</span>
                  </div>
                )}
              </>
            ) : (
              <p className="hood-empty">
                {starting ? 'Opening a fresh NDR and drafting the reason-specific opener…' : 'Start a chat to see live state.'}
              </p>
            )}
          </div>
        </section>

        <section className="demo-stage">
          <div className="demo-blob blob-a" aria-hidden="true" />
          <div className="demo-blob blob-b" aria-hidden="true" />

          <div className="phone-shell">
            <div className="phone-speaker" aria-hidden="true" />
            <div className="phone-screen">
              <header className="wa-head">
                <div className="wa-head-back" aria-hidden="true">
                  <ArrowLeft size={18} />
                </div>
                <div className="wa-avatar">
                  {conv ? conv.brand.slice(0, 1).toUpperCase() : 'D'}
                  <span className="wa-online" />
                </div>
                <div className="wa-title">
                  <strong>Dellivery Care</strong>
                  <span>
                    {conv ? `${conv.brand} · ${reasonLabel(conv.reasonCode)}` : 'online · replies instantly'}
                  </span>
                </div>
                <div className="wa-head-icons" aria-hidden="true">
                  <Phone size={17} />
                  <MoreVertical size={17} />
                </div>
              </header>

              <div className="wa-scroll" ref={chatScrollRef}>
                <div className="wa-encrypt">
                  <Lock size={10} /> Messages are end-to-end encrypted in production · sandbox demo
                </div>
                <div className="wa-day">
                  <span>TODAY</span>
                </div>

                {starting && (
                  <>
                    <div className="wa-row in">
                      <div className="wa-bubble in wa-skeleton">
                        <span className="sk-line w90" />
                        <span className="sk-line w70" />
                        <span className="sk-line w40" />
                      </div>
                    </div>
                    <div className="wa-typing-note">
                      <RefreshCw size={12} className="spin" /> Minting a fresh sandbox NDR…
                    </div>
                  </>
                )}

                {startError && !starting && (
                  <div className="wa-error-card">
                    <AlertTriangle size={20} />
                    <strong>Could not open the demo chat</strong>
                    <p>{startError}</p>
                    <button
                      type="button"
                      className="btn btn-dark btn-sm"
                      onClick={() => void startChat(reason, language)}
                    >
                      <RefreshCw size={14} /> Try again
                    </button>
                  </div>
                )}

                {conv?.messages.map((m) => {
                  if (m.role === 'system' || m.kind === 'note') {
                    return (
                      <div key={m.id} className="wa-note">
                        {m.text}
                      </div>
                    );
                  }
                  if (m.role === 'customer') {
                    return (
                      <div key={m.id} className="wa-row out">
                        <div className="wa-bubble out">
                          <p>{m.text}</p>
                          <span className="wa-meta">
                            {clockTime(m.at)}
                            <span className="wa-ticks">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          </span>
                        </div>
                      </div>
                    );
                  }
                  const isHuman = m.role === 'human';
                  return (
                    <div key={m.id} className={cx('wa-row in', isHuman && 'from-human')}>
                      <div className={cx('wa-bubble in', isHuman && 'human')}>
                        {isHuman && (
                          <span className="wa-sender">
                            <Headset size={11} /> Dellivery specialist
                          </span>
                        )}
                        <p>{m.text}</p>
                        <span className="wa-meta">
                          {clockTime(m.at)}
                          {m.kind === 'opener' && <span className="wa-tag">opener</span>}
                          {m.kind === 'reminder' && <span className="wa-tag">reminder</span>}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {optimistic && (
                  <div className="wa-row out">
                    <div className="wa-bubble out">
                      <p>{optimistic}</p>
                      <span className="wa-meta">
                        sending
                        <span className="wa-ticks">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      </span>
                    </div>
                  </div>
                )}

                {typing && (
                  <div className="wa-row in">
                    <div className="wa-bubble in wa-typing" aria-label="Dellivery Care is typing">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                )}

                {conv && conv.stage === 'handoff' && (
                  <div className="wa-note">
                    <Headset size={12} /> No reply after one reminder — handed to the Dellivery ops team. Reply on the
                    Live Desk to continue here.
                  </div>
                )}
              </div>

              {quickReplies.length > 0 && !starting && (
                <div className="wa-quick" aria-label="Suggested replies">
                  {quickReplies.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="wa-quick-chip"
                      onClick={() => void sendMessage(q)}
                      disabled={typing || Boolean(optimistic)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {sendError && (
                <div className="wa-send-error" role="alert">
                  <AlertTriangle size={13} /> {sendError}
                </div>
              )}

              <footer className="wa-composer">
                <div className="wa-input-wrap">
                  <Smile size={18} />
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void sendMessage();
                      }
                    }}
                    placeholder={locked ? 'Conversation closed — start a fresh chat' : 'Type a message'}
                    disabled={!conv || starting || typing || locked}
                    aria-label="Message to Dellivery Care"
                  />
                  <Paperclip size={17} />
                </div>
                <button
                  type="button"
                  className="wa-send"
                  onClick={() => void sendMessage()}
                  disabled={!conv || starting || typing || locked || !input.trim()}
                  aria-label="Send message"
                >
                  <Send size={17} />
                </button>
              </footer>
            </div>
          </div>

          <div className="demo-edge-card">
            <div className="edge-head">
              <ShieldCheck size={14} />
              <strong>Test the safety rails live</strong>
            </div>
            <p>Send one of these mid-chat. Nothing is ever written to the TMS.</p>
            <div className="edge-chips">
              {edgeCases.map((e) => (
                <button
                  key={e.label}
                  type="button"
                  className={cx('edge-chip', e.text === 'STOP' && 'edge-stop')}
                  onClick={() => void sendMessage(e.text)}
                  disabled={!conv || starting || typing || Boolean(optimistic) || locked}
                >
                  {e.label}
                </button>
              ))}
            </div>
            <div className="edge-foot">
              <WifiOff size={12} />
              <span>
                Off-topic, abuse, discount demands and STOP never produce a write-back. STOP always gets one final
                confirmation, then silence.
              </span>
            </div>
          </div>

          <div className="demo-hint-row">
            <span>
              <Bot size={14} /> Agent replies in English, Hinglish, हिंदी &amp; தமிழ்
            </span>
            <button type="button" className="text-link text-link-light" onClick={() => router.push('/')}>
              See it on the Live Desk <ArrowRight size={13} />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
