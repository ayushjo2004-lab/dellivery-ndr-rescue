import type { Language } from '../types';

const TAMIL_RE = /[\u0B80-\u0BFF]/;
const DEVANAGARI_RE = /[\u0900-\u097F]/;

const HINGLISH_WORDS = new Set([
  'nahi', 'nahin', 'nai', 'hai', 'hain', 'hoon', 'hu', 'tha', 'thi', 'the', 'kya', 'kyun', 'kyu', 'ka', 'ki', 'ke',
  'ko', 'mein', 'me', 'se', 'par', 'pe', 'kar', 'karo', 'karna', 'karta', 'karti', 'karte', 'karenge', 'dijiye', 'bhej',
  'bhejo', 'bhejna', 'bhejdo', 'chahiye', 'sahi', 'haan', 'han', 'ji', 'aap', 'tum', 'main', 'hum', 'mera', 'meri',
  'mujhe', 'ghar', 'parso', 'pareso', 'kal', 'aaj', 'subah', 'subeh', 'dopahar', 'dopehar', 'shaam', 'sham', 'raat',
  'theek', 'thik', 'accha', 'achha', 'acha', 'bhaiya', 'bhai', 'yaar', 'mat', 'khao', 'pagal', 'paagal', 'bekaar',
  'bekar', 'bakwas', 'dimaag', 'dimag', 'wala', 'wali', 'abhi', 'phir', 'pehle', 'toh', 'bhi', 'sirf', 'wapas', 'zao',
  'jao', 'aao', 'dena', 'lena', 'lunga', 'lega', 'galat', 'galti', 'pata', 'number', 'baad', 'din', 'karo', 'karlo',
  'karva', 'karwa', 'lagta', 'lagti', 'milega', 'milegi', 'sakte', 'sakta', 'sakti', 'paas', 'pass', 'nazdeek', 'baat',
  'baari', 'baar', 'kaun', 'jeeta', 'jita', 'hoga', 'hogi', 'kab', 'kidhar', 'kahan', 'idhar', 'udhar', 'aur', 'lekin',
  'magar', 'isliye', 'kyunki', 'samajh', 'sun', 'suno', 'dekho', 'batao', 'bata', 'dedo', 'de', 'do', 'diya', 'liya',
  'liye', 'kiya', 'kiye', 'gaya', 'gayi', 'gaye', 'raha', 'rahi', 'rahe', 'sath', 'saath', 'wakt', 'time', 'badal',
  'badlo', 'jaldi', 'turant', 'bilkul', 'zaroor', 'shukriya', 'dhanyavad',
]);

const SHORT_KEEP_RE = /^\s*(ok|okay|ok ji|fine|thanks|thank you|thik|theek|👍|🙏)\s*[.!]*\s*$/i;

/**
 * Language detector for English, Hinglish (Roman Hindi), Hindi (Devanagari)
 * and Tamil. Script wins; Latin text is Hinglish when it has 2+ Roman-Hindi
 * markers (or 1 strong marker such as "nahi", "parso", "chahiye", "tha").
 */
export function detectLanguage(text: string, fallback: Language = 'en'): Language {
  const t = (text || '').trim();
  if (!t) return fallback;
  if (TAMIL_RE.test(t)) return 'ta';
  if (DEVANAGARI_RE.test(t)) return 'hi';
  if (SHORT_KEEP_RE.test(t)) return fallback !== 'hinglish' ? fallback : 'hinglish';

  const words = t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  let hits = 0;
  let strong = 0;
  const strongWords = new Set(['nahi', 'nahin', 'chahiye', 'parso', 'subah', 'dopahar', 'shaam', 'tha', 'thi', 'haan', 'karo', 'bhej', 'bhejo', 'bhejna', 'ghar', 'kya', 'kyun', 'sahi', 'wapas', 'galat', 'pata', 'lunga', 'toh', 'pehle', 'abhi', 'mujhe', 'tum', 'aap']);
  for (const w of words) {
    if (HINGLISH_WORDS.has(w)) {
      hits += 1;
      if (strongWords.has(w)) strong += 1;
    }
  }
  if (strong >= 1 && hits >= 2) return 'hinglish';
  if (hits >= 3) return 'hinglish';
  // "Haan sahi hai" -> all three are strong markers.
  return 'en';
}

export function normalizeLanguage(input: string | null | undefined, fallback: Language = 'en'): Language {
  const v = (input || '').toLowerCase().trim();
  if (v === 'hi' || v === 'hindi' || v === 'hi-in') return 'hi';
  if (v === 'ta' || v === 'tamil' || v === 'ta-in') return 'ta';
  if (v === 'hinglish' || v === 'hi-en' || v === 'roman-hindi') return 'hinglish';
  if (v === 'en' || v === 'english' || v === 'en-in') return 'en';
  return fallback;
}

export function languageLabel(lang: Language): string {
  return { en: 'English', hi: 'हिंदी', hinglish: 'Hinglish', ta: 'தமிழ்' }[lang];
}
