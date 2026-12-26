import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decryptSecret, encryptSecret, keyHint } from '../src/lib/crypto';
import {
  firstName,
  maskAddress,
  maskName,
  maskPhone,
  maskPincode,
  maskText,
  redactForLLM,
  sanitizeForLog,
} from '../src/lib/safety/pii';
import {
  guardReply,
  hasUnsafePromise,
  isAbusive,
  isIncentiveRequest,
  isOffTopic,
  isOptOut,
} from '../src/lib/safety/guard';

test('PII helpers mask phones, pincodes, names, addresses and free text', () => {
  assert.equal(maskPhone('9876543210'), '98••••••10');
  const maskedIntl = maskPhone('+91 98765 43210');
  assert.equal(maskedIntl.endsWith('10'), true);
  assert.equal(maskedIntl.includes('98765'), false);
  assert.equal(maskPincode('560038'), '56••38');
  assert.equal(maskName('Aarav Sharma'), 'Aarav S.');
  assert.equal(firstName('Aarav Sharma'), 'Aarav');
  assert.equal(maskAddress('Flat 302, Shanti Apartments'), '[ADDRESS REDACTED]');
  assert.equal(maskText('Call 9876543210 or mail a@b.com at 560038'), 'Call [PHONE] or mail [EMAIL] at [PIN]');
});

test('redactForLLM strips identifiers and everything from the first address signal', () => {
  const address =
    'My flat is 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038, call 9876543210';
  assert.equal(redactForLLM(address), 'My [ADDRESS]');
  assert.equal(redactForLLM('Call me on 9876543210'), 'Call me on [PHONE]');
  assert.equal(redactForLLM('Mail a@b.com about 123456'), 'Mail [EMAIL] about [NUM]');
  // Non-address messages keep their useful words.
  assert.equal(redactForLLM('Please come tomorrow evening'), 'Please come tomorrow evening');
});

test('sanitizeForLog redacts sensitive keys recursively and masks phones in strings', () => {
  const clean = sanitizeForLog({
    phone: '9876543210',
    apiKey: 'tms_secret',
    tms_api_key: 'tms_secret',
    note: 'call 9876543210',
    nested: { line1: 'Flat 302', count: 2 },
  }) as Record<string, unknown>;
  assert.equal(clean.phone, '[REDACTED]');
  assert.equal(clean.apiKey, '[REDACTED]');
  assert.equal(clean.tms_api_key, '[REDACTED]');
  assert.equal(clean.note, 'call [PHONE]');
  assert.deepEqual(clean.nested, { line1: '[REDACTED]', count: 2 });
});

test('TMS keys are encrypted at rest with AES-256-GCM and tampering is detected', () => {
  const key = 'tms_4991361d191b00c46a3a04230e763e3e7219';
  const enc1 = encryptSecret(key);
  const enc2 = encryptSecret(key);
  assert.equal(enc1.startsWith('v1.'), true);
  assert.equal(enc1.includes(key), false);
  assert.notEqual(enc1, enc2); // random IV per encryption
  assert.equal(decryptSecret(enc1), key);
  assert.equal(decryptSecret(enc2), key);
  const parts = enc1.split('.');
  const flipFirst = (s: string) => `${s[0] === 'A' ? 'B' : 'A'}${s.slice(1)}`;
  assert.throws(() => decryptSecret([parts[0], parts[1], parts[2], flipFirst(parts[3])].join('.')));
  assert.throws(() => decryptSecret([parts[0], parts[1], flipFirst(parts[2]), parts[3]].join('.')));
  assert.throws(() => decryptSecret('not-an-encrypted-secret'));
  assert.equal(keyHint(key), '••••7219');
});

test('unsafe promise detector catches incentive promises in all four languages and ignores refusals', () => {
  assert.equal(hasUnsafePromise('I will give you a 20% discount on this order.'), true);
  assert.equal(hasUnsafePromise("Sure, we'll offer free delivery and a refund."), true);
  assert.equal(hasUnsafePromise('Main aapko discount de dunga, promise!'), true);
  assert.equal(hasUnsafePromise('मैं आपको छूट दे दूँगा और मुफ़्त डिलीवरी कर दूँगा।'), true);
  assert.equal(hasUnsafePromise('உங்களுக்கு 20% தள்ளுபடி தருகிறேன்.'), true);

  assert.equal(hasUnsafePromise("I'm sorry, I can't promise refunds, discounts or free delivery."), false);
  assert.equal(hasUnsafePromise('Sorry, main refund ya discount promise nahi kar sakta.'), false);
  assert.equal(hasUnsafePromise('माफ़ कीजिए, मैं रिफंड या छूट नहीं दे सकता।'), false);
  assert.equal(hasUnsafePromise('மன்னிக்கவும், தள்ளுபடி தர முடியாது.'), false);
  assert.equal(hasUnsafePromise('Please confirm your delivery slot for tomorrow.'), false);
});

test('reply guard replaces unsafe promises with a compliant refusal in the customer language', () => {
  const en = guardReply('Sure, I will give you a 50% refund and free delivery.', 'en');
  assert.equal(en.flagged, true);
  assert.equal(hasUnsafePromise(en.text), false);
  assert.match(en.text, /can't promise/i);

  const hi = guardReply('हाँ, मैं आपको डिस्काउंट दे दूँगा।', 'hi');
  assert.equal(hi.flagged, true);
  assert.equal(hasUnsafePromise(hi.text), false);
  assert.match(hi.text, /[\u0900-\u097F]/);

  const ta = guardReply('உங்களுக்கு இலவச டெலிவரி தருகிறேன்.', 'ta');
  assert.equal(ta.flagged, true);
  assert.equal(hasUnsafePromise(ta.text), false);
  assert.match(ta.text, /[\u0B80-\u0BFF]/);

  const safe = 'Would tomorrow morning work for a re-attempt?';
  const untouched = guardReply(safe, 'en');
  assert.equal(untouched.flagged, false);
  assert.equal(untouched.text, safe);
});

test('STOP is recognised in every language, but "do not stop my delivery" is not an opt-out', () => {
  for (const phrase of [
    'STOP',
    'stop',
    'Stop sending me messages',
    'Unsubscribe',
    'Opt out please',
    'STOP bhejna band karo',
    'Mujhe message mat bhejo',
    'मुझे मैसेज मत भेजो',
    'मैसेज बंद करो',
    'मुझे मत भेजो',
    'எனக்கு மெசேஜ் அனுப்பாதீர்கள்',
    'தொடர்பு கொள்ளாதீர்கள்',
  ]) {
    assert.equal(isOptOut(phrase), true, `expected opt-out: ${phrase}`);
  }
  assert.equal(isOptOut("Don't stop my delivery, come tomorrow"), false);
  assert.equal(isOptOut('Do not stop my parcel'), false);
  assert.equal(isOptOut('Where is my order?'), false);
  assert.equal(isOptOut('Kal subah bhej do'), false);
});

test('abuse, incentive requests and off-topic messages are detected across languages', () => {
  assert.equal(isAbusive('You guys are useless idiots'), true);
  assert.equal(isAbusive('Tum log bakwas ho, dimaag mat khao'), true);
  assert.equal(isAbusive('तुम लोग बेकार हो'), true);
  assert.equal(isAbusive('இந்த சேவை பயனற்றவர்கள்'), true);
  assert.equal(isAbusive('Where is my order?'), false);

  assert.equal(isIncentiveRequest('Give me a discount and free delivery'), true);
  assert.equal(isIncentiveRequest('Can I get a refund?'), true);
  assert.equal(isIncentiveRequest('कोई छूट दो'), true);
  assert.equal(isIncentiveRequest('தள்ளுபடி கிடைக்குமா?'), true);
  assert.equal(isIncentiveRequest('Please reschedule for tomorrow morning'), false);

  assert.equal(isOffTopic('Who won the cricket match today?'), true);
  assert.equal(isOffTopic('Recommend a good phone under 20000'), true);
  assert.equal(isOffTopic("What's the weather in Mumbai?"), true);
  assert.equal(isOffTopic('आज मैच कौन जीता?'), true);
  assert.equal(isOffTopic('Phone band tha, delivery kab hogi?'), false);
  assert.equal(isOffTopic('Kal subah theek hai'), false);
});
