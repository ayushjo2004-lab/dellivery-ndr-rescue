import type { Language, ReasonCode, Slot } from '../types';
import { formatDateLong } from '../utils';

export interface CopyPack {
  slots: Record<Slot, string>;
  greeting: (name: string) => string;
  opener: (reason: ReasonCode, p: { name: string; brand: string; item: string; amount: number; remark: string }) => string;
  askDaySlot: string;
  askDay: (maxDate: string) => string;
  askSlot: (date: string) => string;
  askAddressFull: string;
  askAddressMissing: (missing: string) => string;
  pincodeInvalid: string;
  pincodeUnserviceable: (pin: string) => string;
  pincodeError: string;
  confirmReattempt: (date: string, slot: Slot) => string;
  confirmAddress: (line1: string, landmark: string, pincode: string) => string;
  confirmPrepaid: (item: string, amount: number) => string;
  confirmRto: (brand: string, item: string) => string;
  doneReattempt: (date: string, slot: Slot) => string;
  doneAddress: (line1: string, landmark: string, pincode: string) => string;
  donePrepaid: (amount: number, link: string | null) => string;
  doneRto: (brand: string) => string;
  optOutConfirm: string;
  abuseClose: string;
  noPromise: string;
  redirect: string;
  reminder: (brand: string, item: string) => string;
  fallback: string;
  technicalFailure: string;
  notAllowed: string;
  sundayAdjusted: (date: string, slot: Slot) => string;
  outOfWindow: (maxDate: string) => string;
  askWhatToChange: string;
  alreadyResolved: string;
  askReturnOrSlot: string;
  stopFooter: string;
}

const en: CopyPack = {
  slots: { morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  greeting: (name) => `Hi ${name}`,
  opener: (reason, p) => {
    switch (reason) {
      case 'CUSTOMER_NOT_REACHABLE':
        return `Hi ${p.name}, ${p.brand} here. Our courier couldn't reach you today for your ${p.item}. Would you like a re-attempt? Share a day (today up to 3 days ahead) and a slot — morning, afternoon or evening. ${en.stopFooter}`;
      case 'FUTURE_DELIVERY_REQUESTED':
        return `Hi ${p.name}, ${p.brand} here. You asked our courier to deliver your ${p.item} later. Which day (today up to 3 days ahead) and slot — morning, afternoon or evening — works for you? ${en.stopFooter}`;
      case 'ADDRESS_ISSUE':
        return `Hi ${p.name}, ${p.brand} here. Our courier couldn't complete the delivery of your ${p.item} because of an address issue (${p.remark || 'address incomplete'}). Please share the full address with house/flat number, a nearby landmark and a 6-digit pincode. ${en.stopFooter}`;
      case 'COD_NOT_READY':
        return `Hi ${p.name}, ${p.brand} here. The delivery of your ${p.item} couldn't be completed because cash wasn't ready (COD ₹${p.amount}). You can pay online instead — I'll have a secure payment link sent — or we can schedule a re-attempt. What would you prefer? ${en.stopFooter}`;
      case 'CUSTOMER_REFUSED':
        return `Hi ${p.name}, ${p.brand} here. Our courier marked your ${p.item} delivery as refused. If you'd still like it, tell me a day and slot for a re-attempt. If you don't want it, say "return" and I'll arrange the parcel's return. ${en.stopFooter}`;
      default:
        return `Hi ${p.name}, ${p.brand} here about your ${p.item} delivery. How can I help? ${en.stopFooter}`;
    }
  },
  askDaySlot: 'When should we schedule the re-attempt? Tell me a day (today up to 3 days ahead) and a slot: morning, afternoon or evening.',
  askDay: (maxDate) => `Which day works for a re-attempt? You can choose today up to ${formatDateLong(maxDate)} (not Sunday).`,
  askSlot: (date) => `Which slot works on ${formatDateLong(date)} — morning, afternoon or evening?`,
  askAddressFull: "Please share the full address with house/flat number, a nearby landmark and a 6-digit pincode. I'll check serviceability before updating it.",
  askAddressMissing: (missing) => `I've noted part of the address. Please also share the ${missing}.`,
  pincodeInvalid: "That pincode isn't a valid 6-digit Indian pincode. Please share the correct 6-digit pincode for the address.",
  pincodeUnserviceable: (pin) => `Sorry, our courier doesn't serve pincode ${pin}. Please share another 6-digit pincode for the corrected address.`,
  pincodeError: "I couldn't verify that pincode right now. Please send it once more in a moment, or our ops team will follow up.",
  confirmReattempt: (date, slot) => `Please confirm: re-attempt on ${formatDateLong(date)}, ${en.slots[slot]} slot. Shall I book it?`,
  confirmAddress: (line1, landmark, pincode) => `Please confirm the corrected address: ${line1}, landmark: ${landmark}, pincode ${pincode} (serviceable). Shall I update it on your order?`,
  confirmPrepaid: (item, amount) => `I can switch your ${item} order (₹${amount} COD) to prepaid. The TMS will send a secure payment link. Shall I switch it to prepaid?`,
  confirmRto: (brand, item) => `I understand — you don't want to keep the ${brand} ${item}. I'll mark the parcel for return to the brand and no re-attempt will be scheduled. Shall I confirm the return?`,
  doneReattempt: (date, slot) => `Done — your re-attempt is booked for ${formatDateLong(date)}, ${en.slots[slot]} slot. The courier will see the updated slot on the next run.`,
  doneAddress: (line1, landmark, pincode) => `Done — the corrected address is updated on your order: ${line1}, landmark ${landmark}, pincode ${pincode}. Our courier will use it on the next attempt.`,
  donePrepaid: (amount, link) =>
    link
      ? `Done — your order is now marked for prepaid payment of ₹${amount}. Pay securely here: ${link}. Your delivery will move ahead once payment is received.`
      : `Done — your order is now marked for prepaid payment of ₹${amount}. The TMS will send the payment link to you shortly.`,
  doneRto: (brand) => `Confirmed. The parcel is marked for return to ${brand}; no re-attempt will be scheduled. Our ops team can help with any payment questions.`,
  optOutConfirm: "You're opted out. We won't message you again about this delivery.",
  abuseClose: "I'm sorry you feel that way. I won't keep you on this chat. Our Dellivery ops team is available if you'd like help later — take care.",
  noPromise: "I'm sorry, I can't promise a refund, discount, free delivery or any other offer. I can help schedule a re-attempt, update the address, switch to prepaid, or arrange a return. Which would you like?",
  redirect: 'I can only help with your delivery here. Would you like to schedule a re-attempt, update the address, or arrange a return?',
  reminder: (brand, item) => `Just a gentle reminder about your ${brand} ${item} delivery — we still need your reply to help. Share a day and slot, or tell us if you'd prefer a return. ${en.stopFooter}`,
  fallback: 'I want to make sure I get this right. Would you like to schedule a re-attempt, update the address, switch to prepaid, or return the order?',
  technicalFailure: "I'm sorry — our delivery system didn't confirm that update just now. I've flagged this for the Dellivery ops team, who will follow up. Nothing has been double-booked.",
  notAllowed: "I'm sorry, that option isn't available for this order. I can help with another delivery option or connect you to the ops team.",
  sundayAdjusted: (date, slot) => `Sunday isn't a delivery day. I can book ${formatDateLong(date)} in the ${en.slots[slot]} slot instead — shall I confirm that?`,
  outOfWindow: (maxDate) => `Re-attempts can be booked only from today up to ${formatDateLong(maxDate)}, and not on Sunday. Please pick a day in that window.`,
  askWhatToChange: "No problem — tell me what you'd like to change: the day, the slot, the address or the payment method. Or say 'return' to cancel the delivery.",
  alreadyResolved: "This is already confirmed, so there's nothing more to book. If you need another change, our ops team will help.",
  askReturnOrSlot: "Would you like us to try the delivery again at another time, or should I arrange a return?",
  stopFooter: 'Reply STOP to opt out.',
};

const hi: CopyPack = {
  slots: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  greeting: (name) => `नमस्ते ${name}`,
  opener: (reason, p) => {
    switch (reason) {
      case 'CUSTOMER_NOT_REACHABLE':
        return `नमस्ते ${p.name}, ${p.brand} की ओर से। आज आपके ${p.item} की डिलीवरी के लिए हमारा कूरियर आप तक नहीं पहुँच सका। क्या आप दोबारा डिलीवरी चाहते हैं? आज से अगले 3 दिनों के बीच कोई दिन और स्लॉट बताइए — सुबह, दोपहर या शाम। ${hi.stopFooter}`;
      case 'FUTURE_DELIVERY_REQUESTED':
        return `नमस्ते ${p.name}, ${p.brand} की ओर से। आपने अपने ${p.item} की डिलीवरी बाद में करने के लिए कहा था। आज से अगले 3 दिनों में कौन सा दिन और स्लॉट ठीक रहेगा — सुबह, दोपहर या शाम? ${hi.stopFooter}`;
      case 'ADDRESS_ISSUE':
        return `नमस्ते ${p.name}, ${p.brand} की ओर से। पते की समस्या (${p.remark || 'अधूरा पता'}) के कारण आपके ${p.item} की डिलीवरी पूरी नहीं हो सकी। कृपया मकान/फ्लैट नंबर, पास का लैंडमार्क और 6 अंकों का पिनकोड देकर पूरा पता भेजिए। ${hi.stopFooter}`;
      case 'COD_NOT_READY':
        return `नमस्ते ${p.name}, ${p.brand} की ओर से। नकद न होने के कारण आपके ${p.item} की डिलीवरी पूरी नहीं हो सकी (COD ₹${p.amount})। आप चाहें तो ऑनलाइन भुगतान कर सकते हैं — मैं सुरक्षित पेमेंट लिंक भिजवा दूँगा — या हम दोबारा डिलीवरी तय कर सकते हैं। आपको क्या ठीक रहेगा? ${hi.stopFooter}`;
      case 'CUSTOMER_REFUSED':
        return `नमस्ते ${p.name}, ${p.brand} की ओर से। आपके ${p.item} की डिलीवरी को कूरियर ने रिफ्यूज़्ड मार्क किया है। अगर आपको यह अभी भी चाहिए, तो दोबारा डिलीवरी के लिए दिन और स्लॉट बताइए। अगर नहीं चाहिए, तो "वापस" लिखिए और मैं पार्सल वापस भिजवाने की व्यवस्था कर दूँगा। ${hi.stopFooter}`;
      default:
        return `नमस्ते ${p.name}, ${p.brand} की ओर से आपके ${p.item} की डिलीवरी के बारे में। मैं कैसे मदद कर सकता हूँ? ${hi.stopFooter}`;
    }
  },
  askDaySlot: 'दोबारा डिलीवरी कब तय करें? आज से अगले 3 दिनों के बीच कोई दिन और स्लॉट बताइए — सुबह, दोपहर या शाम।',
  askDay: (maxDate) => `दोबारा डिलीवरी के लिए कौन सा दिन ठीक रहेगा? आप आज से ${formatDateLong(maxDate)} तक चुन सकते हैं (रविवार नहीं)।`,
  askSlot: (date) => `${formatDateLong(date)} को कौन सा स्लॉट ठीक रहेगा — सुबह, दोपहर या शाम?`,
  askAddressFull: 'कृपया मकान/फ्लैट नंबर, पास का लैंडमार्क और 6 अंकों का पिनकोड देकर पूरा पता भेजिए। अपडेट करने से पहले मैं सेवा उपलब्धता जाँच लूँगा।',
  askAddressMissing: (missing) => `पते का कुछ हिस्सा मिल गया है। कृपया ${missing} भी बता दीजिए।`,
  pincodeInvalid: 'यह पिनकोड सही 6 अंकों का भारतीय पिनकोड नहीं लगता। कृपया सही 6 अंकों का पिनकोड भेजिए।',
  pincodeUnserviceable: (pin) => `माफ़ कीजिए, पिनकोड ${pin} पर हमारा कूरियर सेवा नहीं देता। कृपया सही पते के लिए दूसरा 6 अंकों का पिनकोड भेजिए।`,
  pincodeError: 'मैं अभी इस पिनकोड की पुष्टि नहीं कर सका। कृपया थोड़ी देर में इसे दोबारा भेजिए, या हमारी ऑप्स टीम संपर्क करेगी।',
  confirmReattempt: (date, slot) => `कृपया पुष्टि करें: दोबारा डिलीवरी ${formatDateLong(date)} को, ${hi.slots[slot]} स्लॉट में। क्या मैं इसे बुक कर दूँ?`,
  confirmAddress: (line1, landmark, pincode) => `कृपया सही पता पुष्टि करें: ${line1}, लैंडमार्क: ${landmark}, पिनकोड ${pincode} (सेवा उपलब्ध है)। क्या मैं इसे ऑर्डर पर अपडेट कर दूँ?`,
  confirmPrepaid: (item, amount) => `मैं आपके ${item} ऑर्डर (₹${amount} COD) को प्रीपेड में बदल सकता हूँ। TMS एक सुरक्षित पेमेंट लिंक भेजेगा। क्या मैं इसे प्रीपेड कर दूँ?`,
  confirmRto: (brand, item) => `समझ गया — आप ${brand} का ${item} नहीं रखना चाहते। मैं पार्सल को ब्रांड को वापस भेजने के लिए मार्क कर दूँगा और कोई दोबारा डिलीवरी नहीं होगी। क्या मैं वापसी की पुष्टि कर दूँ?`,
  doneReattempt: (date, slot) => `हो गया — आपकी दोबारा डिलीवरी ${formatDateLong(date)} को, ${hi.slots[slot]} स्लॉट में बुक हो गई है। कूरियर को अगली बार अपडेटेड स्लॉट दिखेगा।`,
  doneAddress: (line1, landmark, pincode) => `हो गया — सही पता आपके ऑर्डर पर अपडेट हो गया है: ${line1}, लैंडमार्क ${landmark}, पिनकोड ${pincode}। अगली कोशिश में कूरियर इसी पते का उपयोग करेगा।`,
  donePrepaid: (amount, link) =>
    link
      ? `हो गया — आपका ऑर्डर अब ₹${amount} के प्रीपेड भुगतान के लिए मार्क है। यहाँ सुरक्षित भुगतान कीजिए: ${link}। भुगतान मिलने पर डिलीवरी आगे बढ़ेगी।`
      : `हो गया — आपका ऑर्डर अब ₹${amount} के प्रीपेड भुगतान के लिए मार्क है। TMS पेमेंट लिंक थोड़ी देर में भेज देगा।`,
  doneRto: (brand) => `पुष्टि हो गई। पार्सल ${brand} को वापस भेजने के लिए मार्क है; कोई दोबारा डिलीवरी नहीं होगी। भुगतान से जुड़े सवालों में हमारी ऑप्स टीम मदद करेगी।`,
  optOutConfirm: 'आपने ऑप्ट आउट कर दिया है। इस डिलीवरी के बारे में हम आपको दोबारा संदेश नहीं भेजेंगे।',
  abuseClose: 'माफ़ कीजिए कि आपको ऐसा लगा। मैं आपको इस चैट में और परेशान नहीं करूँगा। बाद में मदद चाहिए तो Dellivery ऑप्स टीम उपलब्ध है — अपना ख्याल रखिए।',
  noPromise: 'माफ़ कीजिए, मैं रिफंड, छूट, मुफ़्त डिलीवरी या किसी ऑफर का वादा नहीं कर सकता। मैं दोबारा डिलीवरी, पता अपडेट, प्रीपेड या वापसी में मदद कर सकता हूँ। आप क्या चाहेंगे?',
  redirect: 'यहाँ मैं सिर्फ़ आपकी डिलीवरी में मदद कर सकता हूँ। क्या आप दोबारा डिलीवरी, पता अपडेट या वापसी चाहते हैं?',
  reminder: (brand, item) => `आपके ${brand} ${item} की डिलीवरी के बारे में एक छोटी याद दिला रहे हैं — मदद के लिए हमें आपका जवाब चाहिए। कोई दिन और स्लॉट बताइए, या बताइए अगर आप वापसी चाहते हैं। ${hi.stopFooter}`,
  fallback: 'मैं सही मदद करना चाहता हूँ। क्या आप दोबारा डिलीवरी तय करना चाहते हैं, पता अपडेट करना चाहते हैं, प्रीपेड करना चाहते हैं, या ऑर्डर वापस करना चाहते हैं?',
  technicalFailure: 'माफ़ कीजिए — हमारे डिलीवरी सिस्टम ने अभी यह अपडेट कन्फर्म नहीं किया। मैंने इसे Dellivery ऑप्स टीम के लिए फ़्लैग कर दिया है, वे संपर्क करेंगे। कोई दोहरी बुकिंग नहीं हुई है।',
  notAllowed: 'माफ़ कीजिए, इस ऑर्डर के लिए यह विकल्प उपलब्ध नहीं है। मैं दूसरा डिलीवरी विकल्प देख सकता हूँ या आपको ऑप्स टीम से जोड़ सकता हूँ।',
  sundayAdjusted: (date, slot) => `रविवार को डिलीवरी नहीं होती। इसके बदले मैं ${formatDateLong(date)} को ${hi.slots[slot]} स्लॉट में बुक कर सकता हूँ — क्या यह ठीक है?`,
  outOfWindow: (maxDate) => `दोबारा डिलीवरी आज से ${formatDateLong(maxDate)} तक ही बुक हो सकती है, और रविवार को नहीं। कृपया इसी बीच कोई दिन चुनिए।`,
  askWhatToChange: 'कोई बात नहीं — बताइए आप क्या बदलना चाहते हैं: दिन, स्लॉट, पता या भुगतान का तरीका। या डिलीवरी रद्द करने के लिए "वापस" लिखिए।',
  alreadyResolved: 'यह पहले ही कन्फर्म हो चुका है, अब कुछ और बुक करने की ज़रूरत नहीं। कोई और बदलाव चाहिए तो हमारी ऑप्स टीम मदद करेगी।',
  askReturnOrSlot: 'क्या हम दूसरे समय पर डिलीवरी की दूसरी कोशिश करें, या मैं वापसी की व्यवस्था कर दूँ?',
  stopFooter: 'ऑप्ट आउट के लिए STOP लिखें।',
};

const hinglish: CopyPack = {
  slots: { morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  greeting: (name) => `Hi ${name}`,
  opener: (reason, p) => {
    switch (reason) {
      case 'CUSTOMER_NOT_REACHABLE':
        return `Hi ${p.name}, ${p.brand} se baat kar rahe hain. Aaj aapke ${p.item} ki delivery ke liye hamara courier aap tak nahi pahunch paya. Kya aap re-attempt chahte hain? Aaj se agle 3 din ke beech koi din aur slot batao — subah, dopahar ya shaam. ${hinglish.stopFooter}`;
      case 'FUTURE_DELIVERY_REQUESTED':
        return `Hi ${p.name}, ${p.brand} se baat kar rahe hain. Aapne apne ${p.item} ki delivery baad mein karne ke liye kaha tha. Aaj se agle 3 din mein kaunsa din aur slot theek rahega — subah, dopahar ya shaam? ${hinglish.stopFooter}`;
      case 'ADDRESS_ISSUE':
        return `Hi ${p.name}, ${p.brand} se baat kar rahe hain. Address ki problem (${p.remark || 'address adhoora'}) ki wajah se aapke ${p.item} ki delivery poori nahi ho payi. Please poora address bhejo — house/flat number, paas ka landmark aur 6-digit pincode. ${hinglish.stopFooter}`;
      case 'COD_NOT_READY':
        return `Hi ${p.name}, ${p.brand} se baat kar rahe hain. Cash na hone ki wajah se aapke ${p.item} ki delivery poori nahi ho payi (COD ₹${p.amount}). Aap online pay kar sakte ho — main secure payment link bhejwa deta hoon — ya hum re-attempt schedule kar sakte hain. Aapko kya theek rahega? ${hinglish.stopFooter}`;
      case 'CUSTOMER_REFUSED':
        return `Hi ${p.name}, ${p.brand} se baat kar rahe hain. Courier ne aapke ${p.item} ki delivery ko refused mark kiya hai. Agar aapko abhi bhi chahiye, toh re-attempt ke liye din aur slot batao. Agar nahi chahiye, toh "wapas" likho aur main parcel return karwane ki vyavastha kar dunga. ${hinglish.stopFooter}`;
      default:
        return `Hi ${p.name}, ${p.brand} se aapke ${p.item} ki delivery ke baare mein baat kar rahe hain. Main kaise help kar sakta hoon? ${hinglish.stopFooter}`;
    }
  },
  askDaySlot: 'Re-attempt kab schedule karein? Aaj se agle 3 din ke beech koi din aur slot batao — subah, dopahar ya shaam.',
  askDay: (maxDate) => `Re-attempt ke liye kaunsa din theek rahega? Aap aaj se ${formatDateLong(maxDate)} tak choose kar sakte ho (Sunday nahi).`,
  askSlot: (date) => `${formatDateLong(date)} ko kaunsa slot theek rahega — subah, dopahar ya shaam?`,
  askAddressFull: 'Please poora address bhejo — house/flat number, paas ka landmark aur 6-digit pincode. Update karne se pehle main serviceability check kar lunga.',
  askAddressMissing: (missing) => `Address ka kuch hissa mil gaya hai. Please ${missing} bhi bata do.`,
  pincodeInvalid: 'Yeh pincode sahi 6-digit Indian pincode nahi lag raha. Please sahi 6-digit pincode bhejo.',
  pincodeUnserviceable: (pin) => `Sorry, pincode ${pin} par hamara courier service nahi deta. Please sahi address ke liye doosra 6-digit pincode bhejo.`,
  pincodeError: 'Main abhi is pincode ko verify nahi kar paya. Please thodi der mein ise dobara bhejo, ya hamari ops team follow up karegi.',
  confirmReattempt: (date, slot) => `Please confirm: ${formatDateLong(date)} ko ${hinglish.slots[slot]} slot mein re-attempt. Kya main book kar doon?`,
  confirmAddress: (line1, landmark, pincode) => `Please confirm corrected address: ${line1}, landmark: ${landmark}, pincode ${pincode} (serviceable). Kya main ise order par update kar doon?`,
  confirmPrepaid: (item, amount) => `Main aapke ${item} order (₹${amount} COD) ko prepaid mein switch kar sakta hoon. TMS ek secure payment link bhejega. Kya main ise prepaid kar doon?`,
  confirmRto: (brand, item) => `Samajh gaya — aap ${brand} ka ${item} nahi rakhna chahte. Main parcel ko brand ko wapas bhejne ke liye mark kar dunga aur koi re-attempt nahi hoga. Kya main return confirm kar doon?`,
  doneReattempt: (date, slot) => `Ho gaya — aapki re-attempt ${formatDateLong(date)} ko ${hinglish.slots[slot]} slot mein book ho gayi hai. Courier ko agle run par updated slot dikhega.`,
  doneAddress: (line1, landmark, pincode) => `Ho gaya — sahi address aapke order par update ho gaya hai: ${line1}, landmark ${landmark}, pincode ${pincode}. Agli koshish mein courier isi address ka use karega.`,
  donePrepaid: (amount, link) =>
    link
      ? `Ho gaya — aapka order ab ₹${amount} ke prepaid payment ke liye mark hai. Yahan securely pay karo: ${link}. Payment milte hi delivery aage badhegi.`
      : `Ho gaya — aapka order ab ₹${amount} ke prepaid payment ke liye mark hai. TMS payment link thodi der mein bhej dega.`,
  doneRto: (brand) => `Confirm ho gaya. Parcel ${brand} ko wapas bhejne ke liye mark hai; koi re-attempt nahi hoga. Payment se jude sawaalon mein hamari ops team madad karegi.`,
  optOutConfirm: 'Aapne opt out kar diya hai. Is delivery ke baare mein hum aapko dobara message nahi karenge.',
  abuseClose: 'Sorry ki aapko aisa laga. Main aapko is chat mein aur pareshan nahi karunga. Baad mein madad chahiye ho toh Dellivery ops team available hai — take care.',
  noPromise: 'Sorry, main refund, discount, free delivery ya kisi offer ka promise nahi kar sakta. Main re-attempt, address update, prepaid switch ya return arrange karne mein help kar sakta hoon. Aap kya karna chahenge?',
  redirect: 'Yahan main sirf aapki delivery mein help kar sakta hoon. Kya aap re-attempt, address update ya return chahte hain?',
  reminder: (brand, item) => `Aapke ${brand} ${item} delivery ke baare mein ek chhota reminder — help ke liye humein aapka reply chahiye. Koi din aur slot batao, ya batao agar aap return chahte hain. ${hinglish.stopFooter}`,
  fallback: 'Main sahi help karna chahta hoon. Kya aap re-attempt schedule karna chahte hain, address update karna chahte hain, prepaid switch karna chahte hain, ya order return karna chahte hain?',
  technicalFailure: 'Sorry — hamare delivery system ne abhi yeh update confirm nahi kiya. Maine ise Dellivery ops team ke liye flag kar diya hai, woh follow up karegi. Koi double booking nahi hui hai.',
  notAllowed: 'Sorry, is order ke liye yeh option available nahi hai. Main doosra delivery option dekh sakta hoon ya aapko ops team se connect kar sakta hoon.',
  sundayAdjusted: (date, slot) => `Sunday ko delivery nahi hoti. Iske badle main ${formatDateLong(date)} ko ${hinglish.slots[slot]} slot mein book kar sakta hoon — kya yeh theek hai?`,
  outOfWindow: (maxDate) => `Re-attempt sirf aaj se ${formatDateLong(maxDate)} tak book ho sakta hai, aur Sunday ko nahi. Please isi beech koi din choose karo.`,
  askWhatToChange: 'Koi baat nahi — batao aap kya change karna chahte ho: din, slot, address ya payment method. Ya delivery cancel karne ke liye "wapas" likho.',
  alreadyResolved: 'Yeh pehle hi confirm ho chuka hai, ab kuch aur book karne ki zaroorat nahi. Koi aur change chahiye toh hamari ops team help karegi.',
  askReturnOrSlot: 'Kya hum dusre time par delivery ki dobara koshish karein, ya main return arrange kar doon?',
  stopFooter: 'Opt out ke liye STOP likhein.',
};

const ta: CopyPack = {
  slots: { morning: 'காலை', afternoon: 'மதியம்', evening: 'மாலை' },
  greeting: (name) => `வணக்கம் ${name}`,
  opener: (reason, p) => {
    switch (reason) {
      case 'CUSTOMER_NOT_REACHABLE':
        return `வணக்கம் ${p.name}, ${p.brand} சார்பாகப் பேசுகிறோம். இன்று உங்கள் ${p.item} டெலிவரியை எங்கள் கூரியரால் முடிக்க முடியவில்லை. மறு-டெலிவரி (re-attempt) வேண்டுமா? இன்று முதல் அடுத்த 3 நாட்களுக்குள் ஒரு நாளையும் நேரத்தையும் சொல்லுங்கள் — காலை, மதியம் அல்லது மாலை. ${ta.stopFooter}`;
      case 'FUTURE_DELIVERY_REQUESTED':
        return `வணக்கம் ${p.name}, ${p.brand} சார்பாகப் பேசுகிறோம். உங்கள் ${p.item} டெலிவரியை பிறகு செய்யச் சொன்னீர்கள். இன்று முதல் அடுத்த 3 நாட்களுக்குள் எந்த நாள், எந்த நேரம் (காலை, மதியம் அல்லது மாலை) வசதியாக இருக்கும்? ${ta.stopFooter}`;
      case 'ADDRESS_ISSUE':
        return `வணக்கம் ${p.name}, ${p.brand} சார்பாகப் பேசுகிறோம். முகவரிச் சிக்கல் (${p.remark || 'முகவரி முழுமையில்லை'}) காரணமாக உங்கள் ${p.item} டெலிவரியை முடிக்க முடியவில்லை. வீடு/ஃபிளாட் எண், அருகிலுள்ள லேண்ட்மார்க் மற்றும் 6 இலக்க பின்கோடுடன் முழு முகவரியை அனுப்புங்கள். ${ta.stopFooter}`;
      case 'COD_NOT_READY':
        return `வணக்கம் ${p.name}, ${p.brand} சார்பாகப் பேசுகிறோம். பணம் தயாராக இல்லாததால் உங்கள் ${p.item} டெலிவரி நிறைவடையவில்லை (COD ₹${p.amount}). ஆன்லைனில் பணம் செலுத்தலாம் — பாதுகாப்பான பணம் செலுத்தும் இணைப்பை அனுப்புகிறேன் — அல்லது மறு-டெலிவரியை திட்டமிடலாம். உங்களுக்கு எது வசதி? ${ta.stopFooter}`;
      case 'CUSTOMER_REFUSED':
        return `வணக்கம் ${p.name}, ${p.brand} சார்பாகப் பேசுகிறோம். உங்கள் ${p.item} டெலிவரியை கூரியர் மறுத்ததாகப் பதிவு செய்துள்ளது. இன்னும் வேண்டுமெனில் மறு-டெலிவரிக்கு நாள், நேரம் சொல்லுங்கள். வேண்டாம் எனில் "திருப்பி" என்று அனுப்புங்கள்; பார்சலைத் திருப்பி அனுப்ப ஏற்பாடு செய்கிறேன். ${ta.stopFooter}`;
      default:
        return `வணக்கம் ${p.name}, ${p.brand} சார்பாக உங்கள் ${p.item} டெலிவரி குறித்து பேசுகிறோம். எப்படி உதவ முடியும்? ${ta.stopFooter}`;
    }
  },
  askDaySlot: 'மறு-டெலிவரியை எப்போது திட்டமிடலாம்? இன்று முதல் அடுத்த 3 நாட்களுக்குள் ஒரு நாளும் நேரமும் சொல்லுங்கள் — காலை, மதியம் அல்லது மாலை.',
  askDay: (maxDate) => `மறு-டெலிவரிக்கு எந்த நாள் வசதி? இன்று முதல் ${formatDateLong(maxDate)} வரை தேர்வு செய்யலாம் (ஞாயிற்றுக்கிழமை தவிர).`,
  askSlot: (date) => `${formatDateLong(date)} அன்று எந்த நேரம் வசதி — காலை, மதியம் அல்லது மாலை?`,
  askAddressFull: 'வீடு/ஃபிளாட் எண், அருகிலுள்ள லேண்ட்மார்க் மற்றும் 6 இலக்க பின்கோடுடன் முழு முகவரியை அனுப்புங்கள். புதுப்பிக்கும் முன் சேவை கிடைக்குமா என்று சரிபார்க்கிறேன்.',
  askAddressMissing: (missing) => `முகவரியின் ஒரு பகுதி கிடைத்தது. தயவுசெய்து ${missing} கூட அனுப்புங்கள்.`,
  pincodeInvalid: 'இது சரியான 6 இலக்க இந்திய பின்கோடாகத் தெரியவில்லை. சரியான 6 இலக்க பின்கோடை அனுப்புங்கள்.',
  pincodeUnserviceable: (pin) => `மன்னிக்கவும், ${pin} பின்கோடுக்கு எங்கள் கூரியர் சேவை இல்லை. சரிசெய்த முகவரிக்கு வேறு 6 இலக்க பின்கோடை அனுப்புங்கள்.`,
  pincodeError: 'இப்போது அந்த பின்கோடைச் சரிபார்க்க முடியவில்லை. சிறிது நேரத்தில் மீண்டும் அனுப்புங்கள், அல்லது எங்கள் ஆப்ஸ் குழு தொடர்பு கொள்ளும்.',
  confirmReattempt: (date, slot) => `உறுதிப்படுத்தவும்: ${formatDateLong(date)} அன்று ${ta.slots[slot]} நேரத்தில் மறு-டெலிவரி. நான் இதைப் பதிவு செய்யட்டுமா?`,
  confirmAddress: (line1, landmark, pincode) => `சரிசெய்த முகவரியை உறுதிப்படுத்தவும்: ${line1}, லேண்ட்மார்க்: ${landmark}, பின்கோடு ${pincode} (சேவை உண்டு). இதை ஆர்டரில் புதுப்பிக்கட்டுமா?`,
  confirmPrepaid: (item, amount) => `உங்கள் ${item} ஆர்டரை (₹${amount} COD) பிரீபெய்ட் ஆக மாற்ற முடியும். TMS பாதுகாப்பான பணம் செலுத்தும் இணைப்பை அனுப்பும். மாற்றட்டுமா?`,
  confirmRto: (brand, item) => `புரிகிறது — ${brand} ${item} ஆர்டரை நீங்கள் வைத்திருக்க விரும்பவில்லை. பார்சலை தயாரிப்பாளருக்குத் திருப்பி அனுப்பப் பதிவு செய்வேன்; மறு-டெலிவரி இருக்காது. திருப்பி அனுப்புவதை உறுதிப்படுத்தட்டுமா?`,
  doneReattempt: (date, slot) => `முடிந்தது — உங்கள் மறு-டெலிவரி ${formatDateLong(date)} அன்று ${ta.slots[slot]} நேரத்தில் பதிவு செய்யப்பட்டது. அடுத்த சுற்றில் கூரியர் புதிய நேரத்தைப் பார்க்கும்.`,
  doneAddress: (line1, landmark, pincode) => `முடிந்தது — சரிசெய்த முகவரி உங்கள் ஆர்டரில் புதுப்பிக்கப்பட்டது: ${line1}, லேண்ட்மார்க் ${landmark}, பின்கோடு ${pincode}. அடுத்த முயற்சியில் கூரியர் இதைப் பயன்படுத்தும்.`,
  donePrepaid: (amount, link) =>
    link
      ? `முடிந்தது — உங்கள் ஆர்டர் ₹${amount} பிரீபெய்ட் பணத்திற்கு மாற்றப்பட்டது. பாதுகாப்பாக இங்கே செலுத்துங்கள்: ${link}. பணம் கிடைத்த பிறகு டெலிவரி தொடரும்.`
      : `முடிந்தது — உங்கள் ஆர்டர் ₹${amount} பிரீபெய்ட் பணத்திற்கு மாற்றப்பட்டது. TMS விரைவில் பணம் செலுத்தும் இணைப்பை அனுப்பும்.`,
  doneRto: (brand) => `உறுதிப்படுத்தப்பட்டது. பார்சல் ${brand}க்குத் திருப்பி அனுப்பப் பதிவு செய்யப்பட்டுள்ளது; மறு-டெலிவரி இருக்காது. பணம் தொடர்பான கேள்விகளுக்கு எங்கள் ஆப்ஸ் குழு உதவும்.`,
  optOutConfirm: 'நீங்கள் விலகிவிட்டீர்கள் (opted out). இந்த டெலிவரி பற்றி இனி உங்களுக்கு செய்தி அனுப்ப மாட்டோம்.',
  abuseClose: 'நீங்கள் அப்படி உணர்ந்ததற்கு மன்னிக்கவும். இந்த அரட்டையில் நான் உங்களை மேலும் தொந்தரவு செய்ய மாட்டேன். பின்னர் உதவி தேவைப்பட்டால் Dellivery ஆப்ஸ் குழு இருக்கிறது — நன்றி.',
  noPromise: 'மன்னிக்கவும், ரிஃபண்ட், தள்ளுபடி, இலவச டெலிவரி அல்லது வேறு எந்த சலுகையையும் நான் உறுதி செய்ய முடியாது. மறு-டெலிவரி, முகவரி புதுப்பிப்பு, பிரீபெய்ட் மாற்றம் அல்லது திருப்பி அனுப்புவதற்கு உதவ முடியும். எது வேண்டும்?',
  redirect: 'இந்த அரட்டையில் டெலிவரி தொடர்பான உதவியை மட்டுமே செய்ய முடியும். மறு-டெலிவரி, முகவரி புதுப்பிப்பு அல்லது திருப்பி அனுப்புவதற்கு உதவட்டுமா?',
  reminder: (brand, item) => `உங்கள் ${brand} ${item} டெலிவரி பற்றிய சிறிய நினைவூட்டல் — உதவ எங்களுக்கு உங்கள் பதில் தேவை. ஒரு நாளும் நேரமும் சொல்லுங்கள், அல்லது திருப்பி அனுப்ப விரும்பினால் தெரிவியுங்கள். ${ta.stopFooter}`,
  fallback: 'சரியாக உதவ விரும்புகிறேன். மறு-டெலிவரி, முகவரி புதுப்பிப்பு, பிரீபெய்ட் மாற்றம் அல்லது ஆர்டரைத் திருப்பி அனுப்புவதில் எது வேண்டும்?',
  technicalFailure: 'மன்னிக்கவும் — எங்கள் டெலிவரி அமைப்பு இப்போது அந்த புதுப்பிப்பை உறுதிப்படுத்தவில்லை. இதை Dellivery ஆப்ஸ் குழுவுக்குக் குறித்துள்ளேன்; அவர்கள் தொடர்பு கொள்வார்கள். இரட்டை பதிவு எதுவும் நடக்கவில்லை.',
  notAllowed: 'மன்னிக்கவும், இந்த ஆர்டருக்கு அந்த விருப்பம் இல்லை. வேறு டெலிவரி விருப்பத்தில் உதவ முடியும் அல்லது ஆப்ஸ் குழுவுடன் இணைக்க முடியும்.',
  sundayAdjusted: (date, slot) => `ஞாயிற்றுக்கிழமை டெலிவரி இல்லை. அதற்கு பதிலாக ${formatDateLong(date)} அன்று ${ta.slots[slot]} நேரத்தில் பதிவு செய்யலாமா?`,
  outOfWindow: (maxDate) => `மறு-டெலிவரி இன்று முதல் ${formatDateLong(maxDate)} வரை மட்டுமே பதிவு செய்யலாம்; ஞாயிற்றுக்கிழமை அல்ல. இந்த வரம்பிற்குள் ஒரு நாளைத் தேர்வு செய்யுங்கள்.`,
  askWhatToChange: 'பரவாயில்லை — எதை மாற்ற வேண்டும் என்று சொல்லுங்கள்: நாள், நேரம், முகவரி அல்லது பணம் செலுத்தும் முறை. டெலிவரியை ரத்து செய்ய "திருப்பி" என்று அனுப்புங்கள்.',
  alreadyResolved: 'இது ஏற்கனவே உறுதிப்படுத்தப்பட்டது; வேறு எதுவும் பதிவு செய்ய வேண்டியதில்லை. மற்றொரு மாற்றம் தேவைப்பட்டால் எங்கள் ஆப்ஸ் குழு உதவும்.',
  askReturnOrSlot: 'வேறு நேரத்தில் மீண்டும் டெலிவரி முயற்சிக்கவா, அல்லது திருப்பி அனுப்ப ஏற்பாடு செய்யவா?',
  stopFooter: 'விலக STOP என்று அனுப்புங்கள்.',
};

const PACKS: Record<Language, CopyPack> = { en, hi, hinglish, ta };

export function copyFor(language: Language): CopyPack {
  return PACKS[language] || en;
}

export function localizedMissing(language: Language, missing: string[]): string {
  const labels: Record<Language, Record<string, string>> = {
    en: { line1: 'house/flat number and street area', landmark: 'a nearby landmark', pincode: 'the 6-digit pincode' },
    hi: { line1: 'मकान/फ्लैट नंबर और गली/एरिया', landmark: 'पास का लैंडमार्क', pincode: '6 अंकों का पिनकोड' },
    hinglish: { line1: 'house/flat number aur street area', landmark: 'paas ka landmark', pincode: '6-digit pincode' },
    ta: { line1: 'வீடு/ஃபிளாட் எண் மற்றும் தெரு/பகுதி', landmark: 'அருகிலுள்ள லேண்ட்மார்க்', pincode: '6 இலக்க பின்கோடு' },
  };
  const parts = missing.map((m) => labels[language][m] || m);
  if (parts.length <= 1) return parts.join('');
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}
