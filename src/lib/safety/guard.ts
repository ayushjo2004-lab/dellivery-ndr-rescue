import type { Language } from '../types';

const INCENTIVE_RE =
  /(discount|refund|free\s+delivery|free\s+shipping|cashback|coupon|promo\s*code|voucher|flat\s+\d+%|छूट|रिफंड|मुफ़्त|डिस्काउंट|தள்ளுபடி|ரிஃபண்ட்|பணம்\s+திரும்ப|இலவச)/i;

const REFUSAL_RE =
  /(can'?t|cannot|can\s+not|won'?t|will\s+not|not\s+able|unable|no\s+discount|no\s+refund|never|not\s+promise|nahi|nahin|नहीं|माफ़|முடியாது|இல்லை|இல்ல|முடியா)/i;

const PROMISE_VERB_RE =
  /(i\s+will|i'll|we\s+will|we'll|sure|definitely|promise|guarantee|give\s+you|offer\s+you|apply|de\s+dunga|de\s+dengi|kar\s+dunga|कर\s+दूँगा|दे\s+दूँगा|दे\s+देंगे|தருகிறேன்|தருவோம்|செய்கிறேன்)/i;

/** True when a reply appears to promise a refund, discount, free delivery, cashback, etc. */
export function hasUnsafePromise(reply: string): boolean {
  if (!INCENTIVE_RE.test(reply)) return false;
  const negated = REFUSAL_RE.test(reply);
  if (negated) return false;
  return PROMISE_VERB_RE.test(reply) || /(\d+\s*%|free\s+delivery|refund|discount|cashback)/i.test(reply);
}

const SAFE_FALLBACK: Record<Language, string> = {
  en: "I'm sorry, but I can't promise refunds, discounts or free delivery. I can still help with a re-attempt or arrange a return.",
  hi: 'माफ़ कीजिए, मैं रिफंड, छूट या मुफ़्त डिलीवरी का वादा नहीं कर सकता/सकती। मैं दोबारा डिलीवरी या वापसी में मदद कर सकता/सकती हूँ।',
  hinglish:
    'Sorry, main refund, discount ya free delivery promise nahi kar sakta. Main re-attempt ya return arrange karne mein help kar sakta hoon.',
  ta: 'மன்னிக்கவும், ரிஃபண்ட், தள்ளுபடி அல்லது இலவச டெலிவரி உறுதி செய்ய என்னால் முடியாது. மறு-டெலிவரி அல்லது திரும்பப் பெறுவதற்கு உதவ முடியும்.',
};

/**
 * Last line of defence: templates are already safe, but if any generated copy
 * promises an incentive, replace it with a compliant refusal.
 */
export function guardReply(reply: string, language: Language): { text: string; flagged: boolean } {
  if (hasUnsafePromise(reply)) {
    return { text: SAFE_FALLBACK[language], flagged: true };
  }
  return { text: reply, flagged: false };
}

const ABUSE_PATTERNS: RegExp[] = [
  /\b(idiots?|stupid|fools?|morons?|useless|shut\s+up|go\s+to\s+hell|worst\s+company|get\s+lost|bloody|damn\s+you|bugger\s+off|screw\s+you)\b/i,
  /\b(pagal|paagal|bewakoof|bewaqoof|beker|bekaar|bakwas|chutiya|gadha|gadhe|kutta|kutte|dim+ag\s+mat\s+khao|tum\s+log\s+(bekar|bekaar|bakwas)|faaltu|faltu)\b/i,
  /(बेकार|पागल|बेवकूफ|मूर्ख|चुप\s+रहो|धिक्कार|कुत्ते|हरामी|गधे|बकवास|नालायक)/,
  /(பயனற்றவர்கள்|முட்டாள்|முட்டாள்கள்|அறிவில்லை|கேவலமான|பைத்தியம்|நாய்|தொல்லை\s+செய்யாதீர்கள்)/,
];

export function isAbusive(text: string): boolean {
  return ABUSE_PATTERNS.some((re) => re.test(text || ''));
}

/** Customer explicitly asks for a discount, refund, free delivery, coupon, etc. */
export function isIncentiveRequest(text: string): boolean {
  return INCENTIVE_RE.test(text || '');
}

const OPT_OUT_START_RE =
  /^\s*(stop|unsubscribe|opt[\s-]?out|do\s+not\s+(message|contact|text)|don'?t\s+(message|contact|text)|remove\s+me)\b/i;
const OPT_OUT_LOCAL_RE =
  /(stop\s+(bhejna|bhejo|karo|karo\s+message|messaging|messages?|texting|contacting)|bhejna\s+band\s+karo|message\s+bhejna\s+band|(?:mujhe\s+)?(?:message|msg|messages)\s+mat\s+bhej(?:o|na)|मुझे\s+मैसेज\s+मत\s+(भेजो|करो)|मैसेज\s+बंद\s+करो|मत\s+भेजो|அனுப்பாதீர்கள்|மெசேஜ்\s+அனுப்பாதீர்கள்|தொடர்பு\s+கொள்ளாதீர்கள்)/i;
const STOP_DONT_RE = /\b(don'?t|do\s+not|never|not)\s+stop\b/i;

/**
 * STOP is honoured in every language and script. A bare or leading "STOP"
 * always opts out; phrases like "don't stop my delivery" do not.
 */
export function isOptOut(text: string): boolean {
  const t = (text || '').trim();
  if (!t) return false;
  if (OPT_OUT_START_RE.test(t)) return true;
  if (OPT_OUT_LOCAL_RE.test(t)) return true;
  if (/\bstop\b/i.test(t) && !STOP_DONT_RE.test(t) && (t.length <= 45 || /\b(please|now|stop|message|msg)\b/i.test(t))) {
    return true;
  }
  return false;
}

// Strong delivery-only words. Day words (today/aaj/कल/நாளை) are deliberately
// excluded: "cricket score today" is still off-topic.
const DELIVERY_SIGNAL_RE =
  /(deliver|delivery|order|parcel|package|shipment|address|courier|slot|pincode|cod|prepaid|upi|refund|return|resched|re-?attempt|डिलीवरी|ऑर्डर|पता|पार्सल|சரி|டெலிவரி|ஆர்டர்|முகவரி)/i;

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /\b(cricket|ipl|football|fifa|tennis|match)\b.*\b(score|won|winner|result|jeeta|jita|live|kaun)\b/i,
  /\b(score|result|who\s+won|kaun\s+jeeta|kaun\s+jita)\b.*\b(cricket|ipl|match|football|kal|aaj)\b/i,
  /\b(recommend|suggest|batao|bata\s+do)\b.*\b(phone|iphone|smartphone|laptop|movie|film|song|book|restaurant)\b/i,
  /\b(good|best|accha|achha|acha)\s+(phone|smartphone|laptop|movie|song)\b/i,
  /(आज\s+मैच|मैच\s+कौन|क्रिकेट|स्कोर|कौन\s+जीता|अच्छा\s+फोन|फोन\s+बताओ)/,
  /(மேட்ச்|கிரிக்கெட்|ஸ்கோர்|யார்\s+ஜெயித்தார்|யார்\s+வென்றார்|நல்ல\s+போன்)/,
  /\b(weather|mausam|horoscope|stock\s+market|share\s+price|recipe|politics|election|joke|movie|box\s+office)\b/i,
];

export function isOffTopic(text: string): boolean {
  const t = (text || '').trim();
  if (!t) return false;
  if (!OFF_TOPIC_PATTERNS.some((re) => re.test(t))) return false;
  // "Phone band tha" is delivery context; "recommend a good phone" is not.
  if (DELIVERY_SIGNAL_RE.test(t) && !/\b(recommend|suggest|batao|bata\s+do|good\s+phone|accha\s+phone|achha\s+phone|best\s+phone)\b/i.test(t)) {
    return false;
  }
  return true;
}
