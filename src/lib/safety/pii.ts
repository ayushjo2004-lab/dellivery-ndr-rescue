/**
 * PII helpers. Raw phone numbers are never stored, logged or sent to an LLM.
 * Address text is redacted before any third-party call and before logging.
 */

export function digitsOnly(value: string): string {
  return (value || '').replace(/\D/g, '');
}

/** Display-safe phone mask: 9876543210 -> 98••••••10 */
export function maskPhone(phone: string | null | undefined): string {
  const d = digitsOnly(phone || '');
  if (!d) return '••••••••••';
  if (d.length <= 4) return '•'.repeat(d.length);
  const last2 = d.slice(-2);
  const first2 = d.length >= 10 ? d.slice(-10, -8) : d.slice(0, Math.min(2, d.length - 2));
  return `${first2}${'•'.repeat(Math.max(4, d.length - 4))}${last2}`;
}

export function maskPincode(pin: string | null | undefined): string {
  const d = digitsOnly(pin || '');
  if (d.length < 3) return '••••••';
  return `${d.slice(0, 2)}••${d.slice(-2)}`.padEnd(6, '•').slice(0, 6);
}

export function maskName(name: string | null | undefined): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Customer';
  return `${parts[0]}${parts.length > 1 ? ` ${parts[parts.length - 1][0]}.` : ''}`;
}

export function firstName(name: string | null | undefined): string {
  return (name || '').trim().split(/\s+/)[0] || 'there';
}

export function maskAddress(address: string | null | undefined): string {
  if (!address) return '••••••';
  return '[ADDRESS REDACTED]';
}

const PHONE_RE = /(?:\+?91[\s-]?)?\b\d{10}\b/g;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g;
const PINCODE_RE = /\b\d{6}\b/g;

/** Replaces direct identifiers in free text. Used for logs and non-address LLM inputs. */
export function maskText(text: string): string {
  return (text || '')
    .replace(EMAIL_RE, '[EMAIL]')
    .replace(PHONE_RE, '[PHONE]')
    .replace(PINCODE_RE, '[PIN]');
}

const ADDRESS_SIGNAL_RE =
  /\b(flat|house|plot|apartment|apartments|sector|lane|colony|nagar|street|road|extension|door\s*no|h\.?\s*no|building|floor|block|wing|landmark|near|opposite|opp\.?|village|tehsil|district)\b|फ्लैट|मकान|प्लॉट|सेक्टर|गली|नगर|कॉलोनी|लैंडमार्क|के\s+पास|அடுக்குமாடி|வீதி|தெரு|காலனி|அருகில்|அருகே|பின்கோடு|मकान|पिनकोड/iu;

/**
 * Conservative redaction for third-party LLM prompts.
 * Everything from the first address-like keyword onwards is replaced with [ADDRESS].
 * Phone numbers, emails, 6-digit pincodes and 10+ digit numbers are also removed.
 * The conversation engine does not call the LLM at all for address-bearing turns.
 */
export function redactForLLM(text: string): string {
  let out = (text || '').replace(EMAIL_RE, '[EMAIL]').replace(PHONE_RE, '[PHONE]');
  out = out.replace(/\b\d{4,}\b/g, (m) => (m.length >= 5 ? '[NUM]' : m));
  const idx = out.search(ADDRESS_SIGNAL_RE);
  if (idx >= 0) {
    const prefix = out.slice(0, idx).trim();
    out = `${prefix}${prefix ? ' ' : ''}[ADDRESS]`;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 700);
}

/** Recursively sanitize a structured log payload. */
export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Long free-text content is never logged raw.
    return maskText(value).slice(0, 500);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeForLog(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const key = k.toLowerCase();
      if (/(phone|mobile|address|line1|landmark|pincode|name|apikey|api_key|token|secret|authorization|password|customer)/.test(key)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForLog(v, depth + 1);
      }
    }
    return out;
  }
  return '[UNKNOWN]';
}
