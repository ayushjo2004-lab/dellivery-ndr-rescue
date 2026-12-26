import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPincode,
  hasAddressSignals,
  isValidPincodeShape,
  parseAddress,
  parsePincodeCorrection,
} from '../src/lib/agent/address';
import { parseSchedule } from '../src/lib/agent/schedule';
import { detectLanguage, languageLabel, normalizeLanguage } from '../src/lib/agent/language';
import {
  asksForHuman,
  isAffirmative,
  isNegative,
  isPrepaidIntent,
  isRtoIntent,
  mentionsAddress,
} from '../src/lib/agent/nlu';
import {
  buildLlmPrompt,
  classifyWithLlm,
  llmCostUsd,
  parseLlmClassification,
} from '../src/lib/agent/llm';
import { config } from '../src/lib/config';

const MONDAY = '2026-12-14';

test('pincode extraction prefers labelled values and validates Indian PIN shape', () => {
  assert.deepEqual(extractPincode('Flat 302, Sector 21, near SBI ATM, pincode 560038'), {
    raw: '560038',
    index: 43,
    labeled: true,
  });
  assert.equal(extractPincode('New address: House 7, Green Colony, near City Mall, 411021')?.raw, '411021');
  assert.equal(extractPincode('New address: House 7, Green Colony, near City Mall, 411021')?.labeled, false);
  assert.equal(extractPincode('Call me on 9876543210 about order 12345'), null);
  assert.equal(extractPincode('No numbers here'), null);

  assert.equal(isValidPincodeShape('560038'), true);
  assert.equal(isValidPincodeShape('110001'), true);
  assert.equal(isValidPincodeShape('012345'), false);
  assert.equal(isValidPincodeShape('56003'), false);
  assert.equal(isValidPincodeShape('5600389'), false);
  assert.equal(isValidPincodeShape(''), false);
});

test('address parser splits line1, landmark and pincode in English and Hinglish', () => {
  const en = parseAddress(
    'The address is wrong. It is Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038',
  );
  assert.equal(en.line1, 'Flat 302, Shanti Apartments, Sector 21');
  assert.equal(en.landmark, 'SBI ATM');
  assert.equal(en.pincode, '560038');
  assert.equal(en.mentionsAddress, true);

  const hinglish = parseAddress(
    'Address galat hai. Flat 302, Shanti Apartments, Sector 21, Reliance Fresh ke paas, pincode 226010',
  );
  assert.equal(hinglish.line1, 'Flat 302, Shanti Apartments, Sector 21');
  assert.equal(hinglish.landmark, 'Reliance Fresh');
  assert.equal(hinglish.pincode, '226010');

  const trailing = parseAddress('New address: House 7, Green Colony, near City Mall, 411021');
  assert.equal(trailing.line1, 'House 7, Green Colony');
  assert.equal(trailing.landmark, 'City Mall');
  assert.equal(trailing.pincode, '411021');

  assert.equal(mentionsAddress('The address is wrong'), true);
  assert.equal(hasAddressSignals('Flat 302, Shanti Apartments'), true);
  assert.equal(hasAddressSignals('near SBI ATM'), true);
  assert.equal(hasAddressSignals('The address is wrong'), false);
  assert.equal(hasAddressSignals('Tomorrow morning works'), false);
});

test('short numeric replies are recognised as pincode corrections only', () => {
  assert.equal(parsePincodeCorrection('Sorry, 560038 hai'), '560038');
  assert.equal(parsePincodeCorrection('Sorry, it is 400021'), '400021');
  assert.equal(parsePincodeCorrection('560038'), '560038');
  assert.equal(parsePincodeCorrection('Yes, correct'), null);
  assert.equal(parsePincodeCorrection('Kal subah theek hai'), null);
});

test('schedule parser understands relative days, weekdays, dates and slots in all four languages', () => {
  assert.deepEqual(
    { dayOffset: parseSchedule('Kal subah theek hai', MONDAY).dayOffset, slot: parseSchedule('Kal subah theek hai', MONDAY).slot },
    { dayOffset: 1, slot: 'morning' },
  );
  const parso = parseSchedule('Parso shaam ko bhej do', MONDAY);
  assert.equal(parso.dayOffset, 2);
  assert.equal(parso.slot, 'evening');

  const dat = parseSchedule('Day after tomorrow evening works', MONDAY);
  assert.equal(dat.dayOffset, 2);
  assert.equal(dat.slot, 'evening');

  const hindi = parseSchedule('आज शाम को', MONDAY);
  assert.equal(hindi.dayOffset, 0);
  assert.equal(hindi.slot, 'evening');
  assert.equal(parseSchedule('कल सुबह', MONDAY).dayOffset, 1);

  const tamil = parseSchedule('நாளை காலை வாருங்கள்', MONDAY);
  assert.equal(tamil.dayOffset, 1);
  assert.equal(tamil.slot, 'morning');

  const dec28 = parseSchedule('28 December morning', MONDAY);
  assert.equal(dec28.absoluteDate, '2026-12-28');
  assert.equal(dec28.slot, 'morning');

  const dmy = parseSchedule('15/12 evening', MONDAY);
  assert.equal(dmy.absoluteDate, '2026-12-15');
  assert.equal(dmy.slot, 'evening');

  // Monday 14 Dec 2026: "Monday" is today, "Tuesday" is tomorrow, "Sunday" is 20 Dec.
  assert.equal(parseSchedule('Monday morning', MONDAY).absoluteDate, '2026-12-14');
  assert.equal(parseSchedule('Tuesday morning', MONDAY).absoluteDate, '2026-12-15');
  assert.equal(parseSchedule('Sunday morning', MONDAY).absoluteDate, '2026-12-20');

  const vague = parseSchedule('Sometime next week works', MONDAY);
  assert.equal(vague.dayOffset, undefined);
  assert.equal(vague.absoluteDate, undefined);
  assert.equal(vague.slot, undefined);
});

test('language detection and normalisation cover English, Hinglish, Hindi and Tamil', () => {
  assert.equal(detectLanguage('Kal subah theek hai'), 'hinglish');
  assert.equal(detectLanguage('Haan sahi hai'), 'hinglish');
  assert.equal(detectLanguage('Main ghar pe nahi tha, parso subah theek hai'), 'hinglish');
  assert.equal(detectLanguage('मैं घर पर नहीं था, कल सुबह ठीक है'), 'hi');
  assert.equal(detectLanguage('நாளை காலை வாருங்கள்'), 'ta');
  assert.equal(detectLanguage('Yes, correct'), 'en');
  assert.equal(detectLanguage('ok', 'hi'), 'hi');
  assert.equal(detectLanguage('', 'ta'), 'ta');

  assert.equal(normalizeLanguage('Tamil'), 'ta');
  assert.equal(normalizeLanguage('hi-IN'), 'hi');
  assert.equal(normalizeLanguage('hinglish'), 'hinglish');
  assert.equal(normalizeLanguage('EN'), 'en');
  assert.equal(normalizeLanguage('klingon', 'hi'), 'hi');
  assert.equal(languageLabel('ta'), 'தமிழ்');
});

test('NLU intents: affirmation, negation, prepaid, RTO, human request and address mentions', () => {
  assert.equal(isAffirmative('Yes, correct'), true);
  assert.equal(isAffirmative('Haan sahi hai'), true);
  assert.equal(isAffirmative('ஆம்'), true);
  assert.equal(isAffirmative('haan bilkul kar do'), true);
  assert.equal(isAffirmative('Yes'), true);
  assert.equal(isAffirmative('No, not correct'), false);
  assert.equal(isAffirmative('नहीं, गलत है'), false);
  assert.equal(isAffirmative('Where is my order?'), false);

  assert.equal(isNegative('No, not correct'), true);
  assert.equal(isNegative('Galat hai, change it'), true);
  assert.equal(isNegative('Haan sahi hai'), false);

  assert.equal(isPrepaidIntent('Can I pay online via UPI?'), true);
  assert.equal(isPrepaidIntent('Cash nahi hai, online payment kar dunga'), true);
  assert.equal(isPrepaidIntent('Tomorrow morning works'), false);

  assert.equal(isRtoIntent('I never ordered this. Cancel it.'), true);
  assert.equal(isRtoIntent('Nahi chahiye, wapas le jao'), true);
  assert.equal(isRtoIntent('I want a refund and discount'), false);
  assert.equal(isRtoIntent('Deliver tomorrow morning'), false);

  assert.equal(asksForHuman('I want to talk to a human agent'), true);
  assert.equal(asksForHuman('Deliver tomorrow'), false);
  assert.equal(mentionsAddress('My address is wrong'), true);
  assert.equal(mentionsAddress('Deliver tomorrow'), false);
});

test('LLM helper builds a redacted prompt that never carries phones, pincodes, addresses, AWBs or TMS keys', () => {
  const messages = buildLlmPrompt({
    text: 'My flat is 12, Lake View Apartments, near temple, pincode 560038. Call 9876543210. AWB 123456789012 tms_secret_key',
    language: 'en',
    reasonCode: 'ADDRESS_ISSUE',
    stage: 'awaiting_reply',
  });
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /Never write a customer reply/i);
  const user = messages[1].content;
  assert.equal(user.includes('9876543210'), false);
  assert.equal(user.includes('560038'), false);
  assert.equal(user.includes('tms_secret'), false);
  assert.equal(user.includes('Lake View'), false);
  assert.equal(user.includes('[ADDRESS]'), true);
  assert.match(user, /language=en; stage=awaiting_reply; reason=ADDRESS_ISSUE; message=/);
});

test('LLM classification parser accepts fenced JSON, rejects unknown intents, and disabled LLM makes no network call', async () => {
  const parsed = parseLlmClassification('```json\n{"intent":"reattempt","day_offset":2,"slot":"evening","confidence":0.9}\n```');
  assert.deepEqual(parsed, { intent: 'reattempt', day_offset: 2, slot: 'evening', confidence: 0.9 });
  assert.equal(parseLlmClassification('{"intent":"delete_everything","confidence":0.9}'), null);
  assert.equal(parseLlmClassification('not json'), null);
  const clamped = parseLlmClassification('{"intent":"reattempt","day_offset":99,"slot":"midnight","confidence":2}');
  assert.equal(clamped?.day_offset, null);
  assert.equal(clamped?.slot, null);
  assert.equal(clamped?.confidence, 1);

  let called = 0;
  const disabled = await classifyWithLlm(
    { text: 'Please redeliver whenever convenient', language: 'en', reasonCode: 'CUSTOMER_NOT_REACHABLE', stage: 'awaiting_reply' },
    {
      apiKey: '',
      fetchImpl: async () => {
        called += 1;
        return new Response('{}', { status: 500 });
      },
    },
  );
  assert.equal(disabled.called, false);
  assert.equal(disabled.classification, null);
  assert.equal(called, 0);

  let sentBody = '';
  const enabled = await classifyWithLlm(
    { text: 'Please redeliver, call 9876543210', language: 'hinglish', reasonCode: 'CUSTOMER_NOT_REACHABLE', stage: 'awaiting_reply' },
    {
      apiKey: 'test-groq-key',
      model: 'test-model',
      fetchImpl: async (_input, init) => {
        sentBody = String(init?.body || '');
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"intent":"reattempt","day_offset":1,"slot":"morning","confidence":0.8}' } }],
            usage: { prompt_tokens: 300, completion_tokens: 30 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    },
  );
  assert.equal(enabled.called, true);
  assert.equal(enabled.classification?.intent, 'reattempt');
  assert.equal(enabled.tokensIn, 300);
  assert.equal(enabled.tokensOut, 30);
  assert.ok(Math.abs(enabled.costUsd - llmCostUsd(300, 30)) < 1e-12);
  assert.ok(enabled.costUsd > 0);
  assert.equal(sentBody.includes('9876543210'), false);
  assert.equal(sentBody.includes('[PHONE]'), true);
  assert.ok(llmCostUsd(1_000_000, 0) === config.llmInputUsdPerM);
});
