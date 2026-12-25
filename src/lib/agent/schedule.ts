import type { Slot } from '../types';
import { addDays, daysBetween, istDateString, weekdayOf } from '../utils';

export interface ParsedSchedule {
  dayOffset?: number;
  /** Absolute date if the customer named a date or weekday. */
  absoluteDate?: string;
  slot?: Slot;
  /** Words that matched, for debugging/audit. */
  dayEvidence?: string;
  slotEvidence?: string;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};

const WEEKDAYS: Array<[RegExp, number]> = [
  [/\b(?:sunday|sun|रविवार|ரவிக்கிழமை|ஞாயிறு)\b/i, 0],
  [/\b(?:monday|mon|सोमवार|திங்கட்கிழமை|திங்கள்)\b/i, 1],
  [/\b(?:tuesday|tue|tues|मंगलवार|செவ்வாய்க்கிழமை|செவ்வாய்)\b/i, 2],
  [/\b(?:wednesday|wed|बुधवार|புதன்கிழமை|புதன்)\b/i, 3],
  [/\b(?:thursday|thu|thur|thurs|गुरुवार|வியாழக்கிழமை|வியாழன்)\b/i, 4],
  [/\b(?:friday|fri|शुक्रवार|வெள்ளிக்கிழமை|வெள்ளி)\b/i, 5],
  [/\b(?:saturday|sat|शनिवार|சனிக்கிழமை|சனி)\b/i, 6],
];

function parseExplicitDate(text: string, today: string): { date: string; evidence: string } | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) {
    const date = `${iso[1]}-${iso[2]}-${iso[3]}`;
    return { date, evidence: iso[0] };
  }
  // 28 December / 28th Dec / 28 Dec 2026
  const dmy = /\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.exec(text);
  // December 28 / Dec 28th
  const mdy = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(text);
  // 28/12 or 28-12
  const numeric = /\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/.exec(text);

  let day: number | undefined;
  let month: number | undefined;
  let year: number | undefined;
  let evidence = '';
  if (dmy) {
    day = Number(dmy[1]);
    month = MONTHS[dmy[2].toLowerCase()];
    evidence = dmy[0];
    const y = /\b(20\d{2})\b/.exec(dmy[0]);
    if (y) year = Number(y[1]);
  } else if (mdy) {
    day = Number(mdy[2]);
    month = MONTHS[mdy[1].toLowerCase()];
    evidence = mdy[0];
    const y = /\b(20\d{2})\b/.exec(mdy[0]);
    if (y) year = Number(y[1]);
  } else if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    // Treat first as day, second as month (Indian convention).
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12) {
      day = a;
      month = b;
      evidence = numeric[0];
      if (numeric[3]) year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
    }
  }
  if (!day || !month) return null;
  const baseYear = year ?? Number(today.slice(0, 4));
  let date = `${baseYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (!year && date < addDays(today, -1)) {
    // A date mentioned near year-end may refer to next year; otherwise it is in the past.
    const nextYear = `${baseYear + 1}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (daysBetween(today, nextYear) <= 3) date = nextYear;
  }
  // Reject impossible calendar dates like 31 Feb.
  const [yy, mm, dd] = date.split('-').map(Number);
  const check = new Date(Date.UTC(yy, mm - 1, dd));
  if (check.getUTCMonth() !== mm - 1 || check.getUTCDate() !== dd) return null;
  return { date, evidence };
}

const DAY_RULES: Array<{ re: RegExp; offset?: number; evidence: string }> = [
  { re: /\bday[\s-]+after[\s-]+tomorrow\b/i, offset: 2, evidence: 'day after tomorrow' },
  { re: /\b(?:parso|parson|pareso|parsoo)\b/i, offset: 2, evidence: 'parso' },
  { re: /(?:परसों|परसो)/, offset: 2, evidence: 'परसों' },
  { re: /(?:நாளை\s*மறுநாள்|நாளைமறுநாள்|மறுநாள்|நாள்\s*மறுநாள்)/, offset: 2, evidence: 'நாளை மறுநாள்' },
  { re: /\b(?:in\s+2\s+days?|2\s+days?\s+(?:later|from\s+now|baad)|do\s+din\s+baad|2\s+din\s+baad|दो\s+दिन\s+बाद|2\s+दिन\s+बाद|இரண்டு\s+நாட்களில்)\b/i, offset: 2, evidence: 'in 2 days' },
  { re: /\b(?:in\s+3\s+days?|3\s+days?\s+(?:later|from\s+now|baad)|teen\s+din\s+baad|3\s+din\s+baad|तीन\s+दिन\s+बाद|3\s+दिन\s+बाद|மூன்று\s+நாட்களில்)\b/i, offset: 3, evidence: 'in 3 days' },
  { re: /\b(?:day[\s-]+after|day\s+after\s+tomorow)\b/i, offset: 2, evidence: 'day after' },
  { re: /\b(?:tomorrow|tmrw|tomorow|tomorow|tommorow|tommorrow)\b/i, offset: 1, evidence: 'tomorrow' },
  { re: /(?:कल)(?!\s*का)/, offset: 1, evidence: 'कल' },
  { re: /(?:\bkal\b|\bkl\b)/i, offset: 1, evidence: 'kal' },
  { re: /(?:நாளை)(?!\s*மறுநாள்)/, offset: 1, evidence: 'நாளை' },
  { re: /\b(?:today|tonight|today\s+only|aaj|aj)\b/i, offset: 0, evidence: 'today' },
  { re: /(?:आज|அன்றே|இன்று|இன்றே)/, offset: 0, evidence: 'today' },
  { re: /\b(?:in\s+1\s+day|1\s+day\s+later|ek\s+din\s+baad)\b/i, offset: 1, evidence: 'in 1 day' },
];

const SLOT_RULES: Array<{ slot: Slot; re: RegExp; evidence: string }> = [
  { slot: 'morning', re: /\b(?:morning|morn|forenoon|subah|subeh|savera|savere)\b|सुबह|सवेरे|காலை|காலையில்/i, evidence: 'morning' },
  { slot: 'afternoon', re: /\b(?:afternoon|after\s+noon|dopahar|dopehar|dopahr)\b|दोपहर|மதியம்|மதிய/i, evidence: 'afternoon' },
  { slot: 'evening', re: /\b(?:evening|eve|shaam|sham|shyaam|sandhya|tonight)\b|शाम|संध्या|மாலை|மாலையில்/i, evidence: 'evening' },
];

function findWeekday(text: string, today: string): { date: string; evidence: string } | null {
  const todayDow = weekdayOf(today);
  for (const [re, dow] of WEEKDAYS) {
    const m = re.exec(text);
    if (m) {
      const offset = (dow - todayDow + 7) % 7;
      return { date: addDays(today, offset), evidence: m[0] };
    }
  }
  return null;
}

/**
 * Parse day + slot requests from English, Hinglish, Hindi and Tamil.
 * Does not validate the TMS window or Sunday rule — the engine does that.
 */
export function parseSchedule(text: string, today: string = istDateString()): ParsedSchedule {
  const t = (text || '').trim();
  const out: ParsedSchedule = {};
  if (!t) return out;

  const explicit = parseExplicitDate(t, today);
  if (explicit) {
    out.absoluteDate = explicit.date;
    out.dayEvidence = explicit.evidence;
  } else {
    const weekday = findWeekday(t, today);
    if (weekday) {
      out.absoluteDate = weekday.date;
      out.dayEvidence = weekday.evidence;
    } else {
      for (const rule of DAY_RULES) {
        const m = rule.re.exec(t);
        if (m) {
          out.dayOffset = rule.offset;
          out.dayEvidence = rule.evidence;
          break;
        }
      }
    }
  }

  for (const rule of SLOT_RULES) {
    const m = rule.re.exec(t);
    if (m) {
      out.slot = rule.slot;
      out.slotEvidence = rule.evidence;
      break;
    }
  }
  return out;
}
