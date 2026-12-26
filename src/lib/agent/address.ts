export interface ParsedAddress {
  line1?: string;
  landmark?: string;
  pincode?: string;
  /** True when any address-shaped content was found. */
  hasAddress: boolean;
  /** True when the message says the address is wrong/missing etc. */
  mentionsAddress: boolean;
}

const PIN_LABEL = '(?:pincode|pin\\s*code|pin\\b|पिनकोड|पिन\\s*कोड|पिन\\b|பின்கோடு|அஞ்சல்\\s*குறியீடு)';

export interface PincodeHit {
  raw: string;
  index: number;
  labeled: boolean;
}

/**
 * Extract a 5–8 digit pincode candidate. Labeled pincodes win; otherwise a
 * trailing standalone number (Indian addresses put the PIN at the end) is used.
 */
export function extractPincode(text: string): PincodeHit | null {
  const t = text || '';
  const labeled = new RegExp(`${PIN_LABEL}\\s*[:\\-]?\\s*(\\d{4,8})(?!\\d)`, 'i').exec(t);
  if (labeled) {
    return { raw: labeled[1], index: labeled.index + labeled[0].lastIndexOf(labeled[1]), labeled: true };
  }
  // Trailing standalone number, optionally followed by "hai / hain / is / ஆம்".
  // Numbers that clearly belong to an order/ticket/phone reference are not pincodes.
  const tail = /(?:^|[\s,;])(\d{4,8})(?!\d)\s*(?:hai|hain|है|हैं|ஆம்|ஆமாம்|is|it\s+is)?\s*[.!।]*\s*$/i.exec(t);
  if (tail) {
    const idx = tail.index + tail[0].indexOf(tail[1]);
    const prefix = t.slice(0, idx);
    if (/\b(?:order|awb|ticket|ref(?:erence)?|complaint|tracking|invoice|otp|call|phone|mobile|contact|sms)\b[\s:#\-]*$/i.test(prefix)) {
      return null;
    }
    return { raw: tail[1], index: idx, labeled: false };
  }
  return null;
}

/** A valid Indian PIN is exactly 6 digits and cannot start with 0. */
export function isValidPincodeShape(pin: string | undefined | null): boolean {
  return /^[1-9]\d{5}$/.test((pin || '').trim());
}

export function cleanPincode(raw: string | undefined | null): string {
  return (raw || '').replace(/\D/g, '');
}

const ADDRESS_PREFIX_RES: RegExp[] = [
  /^(?:the\s+)?address\s+(?:is\s+)?(?:wrong|incorrect|not\s+correct|galat|badal\s+do|change)[^.!:।]*[.!:।]\s*/i,
  /^(?:my\s+|new\s+)?address\s+(?:is\s+)?(?:wrong|incorrect|not\s+correct|badal\s+do|change)[^.!:।]*[.!:।]\s*/i,
  /^house\s*(?:no\.?|number)?\s*(?:is\s+)?missing[^.!:।]*[.!:।]\s*/i,
  /^(?:ghar|house)\s+(?:ka\s+)?(?:number|no\.?)\s+missing\s+(?:tha|thi|hai)[^.!:।]*[.!:।]\s*/i,
  /^(?:address|pata)\s+galat\s+(?:hai|tha)[^.!:।]*[.!:।]\s*/i,
  /^पता\s+गलत\s+(?:है|था)[^।.!:]*[।.!:]\s*/,
  /^முகவரி\s+தவறு[^.!:।]*[.!:।]\s*/,
  /^(?:house|flat|plot)\s*(?:no\.?|number)?\s*(?:missing|not\s+there)[^.!:।,]*[.!:।,]\s*/i,
];

const LEADING_FILLER_RES: RegExp[] = [
  /^(?:full\s+address|complete\s+address|new\s+address|correct\s+address|address|पूरा\s+पता|नया\s+पता|पता|முழு\s+முகவரி|புதிய\s+முகவரி|முகவரி)\s*[:\-]\s*/i,
  /^(?:it\s+is|it's|this\s+is|that\s+is|it\s+was)\s+/i,
  /^(?:is\s+it|is|are)\s+(?=[A-Z0-9])/i,
  /^(?:please\s+)?(?:update|change|deliver|send|come)\s+(?:it\s+|the\s+address\s+)?to\s+/i,
  /^(?:my|our)\s+(?:new\s+)?address\s+is\s+/i,
  /^(?:new\s+)?address\s+is\s+/i,
];

function stripPrefixes(input: string): string {
  let out = input.trim();
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard += 1;
    for (const re of [...ADDRESS_PREFIX_RES, ...LEADING_FILLER_RES]) {
      const next = out.replace(re, '').trimStart();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
  }
  return out.replace(/^[\s,;:\-–—]+/, '').trim();
}

interface LandmarkHit {
  value: string;
  /** Index where the landmark phrase (including marker/suffix) begins. */
  start: number;
}

function cleanLandmark(raw: string): string | undefined {
  let v = (raw || '')
    .replace(/^(?:landmark|near|opposite|opp\.?|beside|next\s+to|close\s+to|लैंडमार्क|के\s+पास)\s*[:\-]?\s*/i, '')
    .replace(/\s+(?:ke\s+paas|ke\s+pass|ke\s+nazdeek|के\s+पास(?:\s+में)?|அருகில்|அருகே|எதிரில்)\s*$/iu, '')
    .replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, '')
    .replace(/[.।]+$/g, '')
    .trim();
  v = v.replace(/\s+/g, ' ');
  if (!v || v.length < 2) return undefined;
  // A landmark is a short place reference, not a whole sentence.
  if (v.split(/\s+/).length > 9) return undefined;
  return v;
}

function findLandmark(text: string): LandmarkHit | null {
  const hits: LandmarkHit[] = [];
  const addHit = (value: string, start: number) => {
    const clean = cleanLandmark(value);
    if (clean) hits.push({ value: clean, start });
  };

  // 1) Explicit "landmark X" / "लैंडमार्क X" (most reliable).
  {
    const re = /(?:^|[\s,])(?:landmark|लैंडमार्क)\s*[:\-]?\s*([^,.\n।]+?)(?=\s*(?:,|\.|।|\bpincode\b|\bpin\b|पिनकोड|பின்கோடு|\d{5,8}\b|$))/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const markerStart = m[0].search(/landmark|लैंडमार्क/i);
      addHit(m[1], m.index + Math.max(0, markerStart));
    }
  }

  // 2) Suffix markers: "Reliance Fresh ke paas", "SBI ATM के पास", "Hanuman temple அருகில்".
  {
    const re = /(?:^|[\s,.])([^,.\n।]+?)\s+(?:ke\s+paas|ke\s+pass|ke\s+nazdeek|के\s+पास(?:\s+में)?|அருகில்|அருகே|எதிரில்)(?=[\s,.]|$)/giu;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const lead = m[0].match(/^[\s,.]*/)?.[0].length || 0;
      addHit(m[1], m.index + lead);
    }
  }

  // 3) English prefix markers: "near SBI ATM", "opposite the temple".
  {
    const re = /(?:^|[\s,.])(near|opposite|opp\.?|beside|next\s+to|close\s+to)\s*[:\-]?\s*([^,.\n।]+?)(?=\s*(?:,|\.|।|\bpincode\b|\bpin\b|पिनकोड|பின்கோடு|\d{5,8}\b|$))/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const lead = m[0].match(/^[\s,.]*/)?.[0].length || 0;
      addHit(m[2], m.index + lead);
    }
  }

  if (!hits.length) return null;
  hits.sort((a, b) => a.start - b.start);
  return hits[0];
}

function cleanLine1(raw: string): string | undefined {
  const v = raw
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:\-–—]+/, '')
    .replace(/[\s,;:\-–—]+$/, '')
    .replace(/[.।]+$/, '')
    .trim();
  return v.length >= 3 ? v : undefined;
}

const ADDRESS_MENTION_RE =
  /(address|pata|पता|मुकाम|முகவரி|घर\s+का\s+नंबर|house\s*(no|number)|flat|plot|landmark|pincode|pin\b|पिनकोड|பின்கோடு|घर\s+का|ghar\s+ka\s+number)/i;

/** True when the message looks like it contains address details. */
export function hasAddressSignals(text: string): boolean {
  const t = text || '';
  if (extractPincode(t)) return true;
  if (/(?:flat|house|plot|door|building|apartment|sector|lane|colony|nagar|street|road|extension|floor|block|wing)\s*[\d#]|(?:\d+\s*,?\s*(?:flat|house|plot|sector|lane|colony|nagar|cross|street|road))|(?:flat|house|plot)\s+[A-Za-z0-9-]+/i.test(t)) return true;
  if (/\b(?:near|landmark|opposite|beside|ke\s+paas|ke\s+pass)\b|के\s+पास|अरुगில்|அருகில்|அருகே|लैंडमार्क/i.test(t)) return true;
  if (/(?:flat|house|plot|apartment|apartments|sector|lane|colony|nagar|street|road|extension|village|floor|building)\b/i.test(t)) return true;
  return false;
}

/**
 * Parse a free-form address in English, Hinglish, Hindi or Tamil.
 * All processing is local and deterministic — addresses never go to an LLM.
 */
export function parseAddress(text: string): ParsedAddress {
  const original = text || '';
  const mentionsAddress = ADDRESS_MENTION_RE.test(original);
  const pin = extractPincode(original);
  let working = original;

  // Remove labeled pincode phrase before landmark detection, but remember its index.
  let pinCutIndex = pin ? pin.index : -1;
  if (pin) {
    // Cut at the start of the pincode label/number (including a preceding comma).
    let cut = pin.index;
    if (pin.labeled) {
      const labelRe = new RegExp(`${PIN_LABEL}\\s*[:\\-]?\\s*${pin.raw}`, 'i');
      const m = labelRe.exec(original);
      if (m) cut = m.index;
    }
    pinCutIndex = cut;
    working = original.slice(0, cut);
  }

  // Find landmark within the pre-pincode portion.
  const lm = findLandmark(working);
  let line1Raw = working;
  if (lm && lm.start >= 0 && lm.start < line1Raw.length) {
    line1Raw = line1Raw.slice(0, lm.start);
  }
  line1Raw = stripPrefixes(line1Raw);
  const line1 = cleanLine1(line1Raw);

  const landmark = lm?.value;
  const pincode = pin?.raw;
  return {
    line1,
    landmark,
    pincode,
    hasAddress: Boolean(line1 || landmark || pincode),
    mentionsAddress,
  };
}

/** True when a message explicitly corrects a pincode (e.g. "Sorry, 411021 hai"). */
export function parsePincodeCorrection(text: string): string | null {
  const hit = extractPincode(text);
  if (!hit) return null;
  const rest = (text || '').replace(/\d{4,8}/, '').replace(/\b(sorry|it\s+is|is|hai|hain|actually|no|wrong|galat|माफ़|कीजिए|है|माफ|மன்னிக்கவும்|ஆம்|சரி)\b/gi, '').replace(/[^\p{L}]/gu, '').trim();
  // Only treat as correction if the message is short and numeric-centric.
  if (hit.raw.length >= 4 && hit.raw.length <= 8 && rest.length <= 30) return hit.raw;
  return null;
}
