/** Client-safe display helpers (no Node imports). */

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const delta = Date.now() - new Date(iso).getTime();
  const abs = Math.abs(delta);
  if (abs < 45_000) return 'just now';
  if (abs < 3_600_000) return `${Math.max(1, Math.round(abs / 60_000))}m ago`;
  if (abs < 86_400_000) return `${Math.max(1, Math.round(abs / 3_600_000))}h ago`;
  return `${Math.max(1, Math.round(abs / 86_400_000))}d ago`;
}

export function clockTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(d);
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.round((ms % 3_600_000) / 60_000);
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function inr(value: number, decimals = 2): string {
  return `₹${(Number(value) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function pct(value: number, decimals = 0): string {
  return `${((Number(value) || 0) * 100).toFixed(decimals)}%`;
}

export function titleCase(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function initials(name: string): string {
  const parts = (name || 'Customer').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function languageLabel(lang: string): string {
  switch (lang) {
    case 'hi':
      return 'हिंदी';
    case 'ta':
      return 'தமிழ்';
    case 'hinglish':
      return 'Hinglish';
    default:
      return 'English';
  }
}

export function languageShort(lang: string): string {
  switch (lang) {
    case 'hi':
      return 'HI';
    case 'ta':
      return 'TA';
    case 'hinglish':
      return 'HI-EN';
    default:
      return 'EN';
  }
}

export function reasonLabel(code: string): string {
  switch (code) {
    case 'CUSTOMER_NOT_REACHABLE':
      return 'Not reachable';
    case 'COD_NOT_READY':
      return 'COD not ready';
    case 'CUSTOMER_REFUSED':
      return 'Refused at door';
    case 'FUTURE_DELIVERY_REQUESTED':
      return 'Asked for later';
    case 'ADDRESS_ISSUE':
      return 'Address issue';
    default:
      return titleCase(code);
  }
}

export function reasonTone(code: string): string {
  switch (code) {
    case 'CUSTOMER_NOT_REACHABLE':
      return 'blue';
    case 'COD_NOT_READY':
      return 'amber';
    case 'CUSTOMER_REFUSED':
      return 'coral';
    case 'FUTURE_DELIVERY_REQUESTED':
      return 'violet';
    case 'ADDRESS_ISSUE':
      return 'teal';
    default:
      return 'slate';
  }
}

export function outcomeLabel(outcome: string | null | undefined): string {
  switch (outcome) {
    case 'reattempt_scheduled':
      return 'Re-attempt booked';
    case 'address_updated':
      return 'Address fixed';
    case 'prepaid_switched':
      return 'Switched to prepaid';
    case 'rto_confirmed':
      return 'Return confirmed';
    case 'opted_out':
      return 'Opted out';
    case 'no_reply':
      return 'No reply · ops';
    case 'closed_polite':
      return 'Closed politely';
    case 'handed_to_ops':
      return 'Needs ops';
    default:
      return 'In progress';
  }
}

export function outcomeTone(outcome: string | null | undefined): string {
  switch (outcome) {
    case 'reattempt_scheduled':
    case 'address_updated':
    case 'prepaid_switched':
      return 'green';
    case 'rto_confirmed':
      return 'slate';
    case 'opted_out':
      return 'muted';
    case 'no_reply':
    case 'handed_to_ops':
      return 'amber';
    case 'closed_polite':
      return 'violet';
    default:
      return 'blue';
  }
}

export function stageLabel(stage: string): string {
  switch (stage) {
    case 'awaiting_reply':
      return 'Awaiting reply';
    case 'awaiting_confirmation':
      return 'Awaiting confirmation';
    case 'awaiting_pincode':
      return 'Awaiting pincode';
    case 'awaiting_address':
      return 'Awaiting address';
    case 'awaiting_schedule':
      return 'Awaiting slot';
    case 'resolved':
      return 'Resolved';
    case 'handoff':
      return 'With ops';
    case 'opted_out':
      return 'Opted out';
    case 'closed_polite':
      return 'Closed politely';
    default:
      return titleCase(stage);
  }
}
