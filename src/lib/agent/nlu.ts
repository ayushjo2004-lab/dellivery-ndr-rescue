import { isOptOut, isOffTopic, isAbusive, isIncentiveRequest } from '../safety/guard';
import { detectLanguage } from './language';

export { isOptOut, isOffTopic, isAbusive, isIncentiveRequest, detectLanguage };

const AFFIRM_RE =
  /^(?:yes+|yeah+|yep+|yup|ya|correct|right|exactly|true|ok(?:ay)?|sure|fine|confirm(?:ed)?|go\s+ahead|please\s+do|do\s+it|sounds?\s+good|that(?:'s| is)\s+(?:right|correct|fine)|absolutely|definitely|of\s+course|haan+|han+|haan\s+ji|ji\s+haan|ji|sahi\s+hai|sahi|theek\s+hai|thik\s+hai|theek|thik|bilkul|zaroor|kar\s+do|kar\s+dijiye|karo|kardo|bhej\s+do|bhejdo|aa\s+jao|aa\s+jaao|चाहिए|हाँ|हां|जी|सही\s+है|सही|ठीक\s+है|ठीक|बिल्कुल|ज़रूर|जरूर|कर\s+दीजिए|कर\s+दो|करें|भेज\s+दीजिए|ஆம்|ஆமாம்|ஆமா|சரி|சரியே|செய்யுங்கள்|செய்யவும்|வாருங்கள்|அனுப்புங்கள்|சரி\s+ஆம்|ஆம்\s+சரி|आम|ஆம்\s+ஆம்)(?:[\s,.;:!।]+(?:yes+|yeah+|correct|sahi\s+hai|sahi|theek\s+hai|thik\s+hai|hai|haan|han|ji|सही\s+है|है|ठीक\s+है|சரி|ஆம்|ஆமாம்|please|it(?:'s| is)\s+(?:correct|right|fine)|that(?:'s| is)\s+(?:correct|right|fine)|ok(?:ay)?|kar\s+do|karo|कर\s+दीजिए|செய்யுங்கள்))*[\s.!।]*$/iu;

const NEGATIVE_RE =
  /\b(?:no+|nope|nah|not\s+correct|not\s+right|incorrect|wrong|don'?t|do\s+not|doesn'?t|never|cancel|stop|wait|change\s+it|change\s+to|instead|rather)\b|(?:^|\s)(?:nahi|nahin|nhi|na|galat|galath|ruko|mat|badlo|badal\s+do|change\s+karo|rehne\s+do)(?:\s|$)|नहीं|नही|गलत|मत|रुको|बदलो|बदल\s+दो|मत\s+करो|नहीं\s+चाहिए|இல்லை|இல்ல|வேண்டாம்|வேணாம்|தவறு|வேண்டாம்|மாற்று|நிறுத்து/iu;

function normalize(text: string): string {
  return (text || '')
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ');
}

/**
 * Affirmation for a pending confirmation. Rejects messages that contain a
 * negation ("no, not correct", "nahi, galat hai") or a request for a change.
 */
export function isAffirmative(text: string): boolean {
  const t = normalize(text);
  if (!t) return false;
  if (/(?:not|nahi|nahin|galat|wrong|गलत|नहीं|தவறு|வேண்டாம்|இல்லை)/i.test(t)) {
    // "no problem" / "not an issue" are not answers to our confirmation.
    if (!/^(?:no\s+problem|not\s+an?\s+issue|doesn'?t\s+matter|koi\s+baat\s+nahi|koi\s+problem\s+nahi|परवाह नहीं|பரவாயில்லை)[\s.!]*$/i.test(t)) return false;
  }
  if (NEGATIVE_RE.test(t)) return false;
  if (AFFIRM_RE.test(t)) return true;
  // Short mixed replies: "haan bilkul kar do", "yes please go ahead", "ok kar do".
  const positiveHits = t.match(/\b(?:yes|yeah|yep|correct|ok|okay|sure|confirm|haan|han|sahi|theek|thik|bilkul|zaroor|karo|kardo|bhej\s*do|kar\s*do)\b|हाँ|हां|सही|ठीक|कर\s*दीजिए|சரி|ஆம்|ஆமாம்|செய்யுங்கள்/giu);
  if (positiveHits && positiveHits.length >= 1 && t.split(/\s+/).length <= 7) return true;
  return false;
}

/** Explicit negative / change request (used for pending confirmations). */
export function isNegative(text: string): boolean {
  const t = normalize(text);
  if (!t) return false;
  if (
    /^(?:no+|nope|nah|na|nahi|nahin|nhi)\b|^(?:नहीं|नही|गलत|மாட்டேன்|இல்லை|வேண்டாம்)\b/.test(t) ||
    /\b(?:not\s+correct|not\s+right|incorrect|wrong\s+address|wrong\s+slot|change\s+(?:it|the|to)|instead|rather|badal\s+do|galat\s+hai|change\s+karo)\b/i.test(t) ||
    /(?:गलत\s+है|नहीं\s+है|बदल\s+दो|ठीक\s+नहीं|தவறு|வேண்டாம்|இல்லை|மாற்று)/.test(t)
  ) {
    return true;
  }
  // "Don't send tomorrow, send day after" / "not tomorrow"
  if (/\b(?:don'?t|do\s+not|not|no)\s+(?:send|deliver|come|book|schedule|tomorrow|today|this)\b/i.test(t)) return true;
  return false;
}

const PREPAID_RE =
  /\b(?:upi|prepaid|pay\s+online|online\s+pay(?:ment)?|payment\s+link|pay\s+now|online\s+instead|online\s+payment|net\s*banking|card\s+payment|pay\s+through\s+upi|scan\s+(?:a\s+)?qr)\b|(?:cash|nakad|नकद|कैश|பணம்|கேஷ்)[^.!?।]{0,28}(?:nahi|nahin|not|नहीं|இல்லை|illai)|(?:did\s+not|didn'?t|don'?t|no)\s+have\s+(?:cash|change|money)|(?:ऑनलाइन|यूपीआई|यू\s*पी\s*आई|ऑनलाइन\s+भुगतान|ஆன்லைன்|யூபிஐ|ஆன்லைனில்\s+செலுத்த)|(?:online|upi|prepaid)\s*(?:pay|kar|karta|karna|karna|karta|karti|bhej|link|செலுத்த|ஆன்லைன்)|(?:pay|bhej|send|दो|भेजो).{0,25}(?:upi|link|online|prepaid)/iu;

export function isPrepaidIntent(text: string): boolean {
  return PREPAID_RE.test(text || '');
}

const RTO_RE =
  /\b(?:never\s+ordered|did\s+not\s+order|didn'?t\s+order|not\s+ordered|do\s+not\s+want|don'?t\s+want\s+(?:it|this|the\s+(?:order|parcel|product|item|delivery)|anything)|don'?t\s+need\s+(?:it|this|the\s+order)|no\s+longer\s+(?:want|need)|not\s+interested|return\s+(?:it|this|the\s+(?:order|parcel|product|item))|send\s+it\s+back|take\s+it\s+back|cancel\s+(?:it|this|the\s+order|my\s+order|the\s+parcel)|refuse[d]?|reject(?:ed)?\s+(?:it|the\s+order|delivery))\b|(?:order\s+(?:hi\s+)?nahi\s+kiya|order\s+nahi\s+kia|nahi\s+chahiye|nahin\s+chahiye|nahi\s+chaiye|wapas\s+le|wapas\s+bhej|wapas\s+kar|wapas\s+chahiye|return\s+kar|cancel\s+karo|cancel\s+kar\s+do|mat\s+bhejo|nahi\s+lunga)|(?:ऑर्डर\s+(?:ही\s+)?नहीं\s+किया|नहीं\s+चाहिए|नही\s+चाहिए|वापस\s+ले|वापस\s+भेज|वापस\s+कर|रद्द|कैंसिल|मत\s+भेजो)|(?:ஆர்டர்\s+செய்யவில்லை|ஆர்டர்\s+செய்யவில்லை|வேண்டாம்|திருப்பி\s+அனுப்பு|திருப்பி|ரத்து|ரத்து\s+செய்|இனி\s+வேண்டாம்|வாங்க\s+மாட்டேன்)/iu;

export function isRtoIntent(text: string): boolean {
  const t = text || '';
  // A discount/refund demand is handled by the no-promise guard, not as RTO.
  if (isIncentiveRequest(t) && !/\b(?:never\s+ordered|didn'?t\s+order|not\s+ordered|order\s+(?:hi\s+)?nahi\s+kiya|ऑर्डर\s+(?:ही\s+)?नहीं\s+किया|ஆர்டர்\s+செய்யவில்லை)\b/i.test(t)) return false;
  return RTO_RE.test(t);
}

const ADDRESS_INTENT_RE =
  /(?:address|pata|पता|मुकाम|முகவரி|house\s*(no|number)|flat\s*(no|number)|ghar\s+ka\s+number|लैंडमार्क|landmark|pincode|pin\s*code|पिनकोड|பின்கோடு|घर\s+का\s+नंबर)/i;

export function mentionsAddress(text: string): boolean {
  return ADDRESS_INTENT_RE.test(text || '');
}

/** True when the customer asks whether a human/ops person can talk to them. */
export function asksForHuman(text: string): boolean {
  return /\b(?:human|agent|person|representative|manager|supervisor|executive|call\s+me|talk\s+to\s+someone|ops\s+team|customer\s+care)\b|(?:इंसान|व्यक्ति|मैनेजर|कस्टमर\s+केयर|बात\s+कराओ|मुझे\s+कॉल)|(?:மனித|நிர்வாகி|கஸ்டமர்\s+கேர்|பேச\s+வேண்டும்)/iu.test(text || '');
}
