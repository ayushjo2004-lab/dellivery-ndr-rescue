# Evaluation checklist & requirement traceability

This is the evaluator's map from every item in the Dellivery brief (and the good-to-have / bonus list) to the code, endpoint, test or report that proves it.

**Live:** https://dellivery-ndr-rescue-six-zeta.vercel.app · **Repo:** https://github.com/ayushjo2004-lab/dellivery-ndr-rescue

## 1. Fifteen-minute evaluation path

1. **Ops console** — open `/`. You should see seeded conversations, KPI cards (contacted, reached, rescued, resolved, cost per rescue), filters (status chips, reason, language, search), the conversation pane with timeline, TMS write-backs and voice callback box. Click any conversation; try **Take over**, send a reply, toggle back.
2. **Evaluation tab** — open `/?tab=eval` (or `GET /api/ops/eval`): 300/300 outcome accuracy, by-action and by-language tables, 56/56 lost responses verified, 0 double reschedules, ₹0.5377 cost per rescue.
3. **Brief tab** — open `/?tab=brief`: pilot summary, architecture, safety and deployment status.
4. **Customer demo** — open `/demo`. Pick a reason and language, send messages: try a re-attempt confirmation, an address correction, COD → prepaid, “I never ordered this”, a discount request, abuse, and `STOP`. Then reload `/demo` on a 390 px viewport.
5. **Eval hooks** — run the curl sequence in §2 against any open AWB and your TMS sandbox key. Call `/reminder` twice to see reminder → ops handoff; reply STOP and call `/reminder` again to see zero messages.
6. **Code & tests locally** — `npm install && npm run test && npm run typecheck && npm run eval && npm run build`. Expect 47/47 tests, 0 type errors, 300/300 eval, clean build.

## 2. Automated evaluation hook contract

| Method & path | Body | Response (shape) | Notes |
|---|---|---|---|
| **POST**<br>`/api/eval/conversations` | `{"awb","tms_api_key"}` | `201 {"conversation_id","messages":[{"text"}]}` | Reads the NDR + shipment with the supplied key; returns opener(s). 404 if hooks disabled |
| **POST**<br>`/api/eval/conversations/{id}/messages` | `{"text"}` | `{"messages":[{"text"}]}` | Runs the agent + confirmed write-backs; idempotent write path |
| **POST**<br>`/api/eval/conversations/{id}/reminder`<br>(alias `/tick`) | `{}` or `{"advance_seconds": n}` | `{"messages":[{"text"}],"reminder_sent","handed_to_ops","stage","outcome","reminder_count"}` | No body: jumps to next armed deadline. Call 1 → one reminder, call 2 → ops handoff (`handed_to_ops`) |
| **POST**<br>`/api/eval/tick` | `{}` or `{"advance_seconds": n}` | `{"ok":true,"scanned","remindersSent","handoffs","conversations":[{conversationId,reminderSent,handoff,stage,outcome}]}` | Global virtual clock; only open `origin=eval` conversations |
| **GET**<br>`/api/eval/conversations/{id}` | — | safe conversation state | Never returns `tmsKeyEnc` |

Toggle: `EVAL_HOOKS_ENABLED=true` is set in the Vercel project; when unset, hooks are only active outside production.

## 3. Requirement traceability

### M1 — Discovery (10 pts)

| Check | Evidence | Status |
|---|---|---|
| Distilled problem, goals, constraints, workflows from brief + transcript | [`docs/discovery.md`](discovery.md) — ≤ 2 printed pages, rules R1–R12 traced to source | ✅ |
| Success metrics and open questions | `discovery.md` §1, §6, §8 | ✅ |
| Discovery reflected in product behaviour (languages, 30-min window, one reminder, RTO rules, no discounts) | `architecture.md` §3, `engine.ts`, `copy.ts` | ✅ |

### M2 — TMS client (15 pts)

| Check | Evidence | Status |
|---|---|---|
| Retry 5xx + network errors with exponential backoff + jitter; honour `Retry-After` | `src/lib/tms/client.ts` (`request()`); `tests/tms-client.test.ts` retry/backoff cases | ✅ |
| Rate limit **30 req/min per key** across polling/writes; isolated per key | `src/lib/tms/limiter.ts`; `getGlobalTmsLimiter()`; key = `baseUrl + sha256(apiKey)`; tests “rate limiter allows N requests per key…” and “buckets the limiter by base URL + hashed key…” | ✅ |
| Pagination follows `next_page` until `null` (50/page) | `listAllNdr()` + `importOpenNdrConversations()`; test “pagination follows next_page until null” | ✅ |
| `Idempotency-Key` on every write; refuses writes without one | `idempotency.ts`, `client.ts` throw `MISSING_IDEMPOTENCY_KEY`; test | ✅ |
| Deterministic keys → no double reschedule across retries/restarts/ops replays | `idempotency.ts`; `service.ts` pending record + retry; harness `duplicateReschedules: 0` | ✅ |
| Lost-response handling: never blindly retry an applied write; GET verify | `service.ts` (`executeWriteback`, verification), `mock-tms.ts` `loseWriteResponseEvery: 4`; harness 56/56 verified; unit tests | ✅ |
| Graceful degradation during sandbox 500 outage | Failed write-back → ops handoff → same-key retry; live smoke observes handoff (see deployment doc) | ✅ |

### M3 — Conversation agent (20 pts)

| Check | Evidence | Status |
|---|---|---|
| Reason-specific openers for all five NDR codes | `engine.ts` `buildConversationFromNdr()`; `copy.ts`; snapshot in `data/eval_report.json` | ✅ |
| Four languages: English, Hindi (Devanagari), Hinglish, Tamil — including script replies | `language.ts`, `copy.ts`, `tests/engine.test.ts`; harness per language: en 94/94, hinglish 88/88, hi 69/69, ta 49/49 | ✅ |
| Re-attempt scheduling: today..+3 days IST, no Sunday, morning/afternoon/evening | `schedule.ts`, `engine.ts` validation; tests incl. invalid dates/slots | ✅ |
| Address correction: house/line1 + landmark + pincode, pincode serviceability check | `address.ts`, `parseAddress()`, `GET /v1/pincodes/{pin}`; tests; harness 55/55 address cases, `rejectedPincodesWritten: 0` | ✅ |
| COD not ready → prepaid switch, no discounts | Prepaid flow in `engine.ts` / `service.ts`; incentive refusal + `guardReply`; harness `prepaid 31/31`, `no_promise 17/17` | ✅ |
| “I never ordered this” → clarify, then RTO on insistence | Engine RTO flow; harness `rto 26/26` | ✅ |
| Confirm before write (summary read-back) and confirm after write (success text with TMS-confirmed detail) | `pending` action state + `awaiting_confirmation`; engine success copy; tests; snapshots | ✅ |
| Out-of-window / off-topic redirects, polite abuse close | `isAbusive`, `isOffTopic`; harness `close_politely 20/20`, `redirect 18/18` | ✅ |
| No reply → exactly **one** reminder then ops handoff | Engine `tick()`; `tests/engine.test.ts`, `tests/service.test.ts`; live smoke reminder call 1/2 | ✅ |
| `STOP` opt-out, absolute: opt-out written, never messaged again (no reminder/handoff) | `isOptOut` in `guard.ts`, `opt_out` flow, tick guards; harness `opt_out 15/15`; service tests incl. STOP 409; live smoke | ✅ |
| Optional LLM fallback for ambiguous NLU, never authors replies | `llm.ts` classification-only; `buildLlmPrompt()` sanitised; tests | ✅ |
| G2 brand config: tone + allowed actions + languages | `config.ts` `PILOT_BRAND_CONFIGS`; tone tail in `engine.ts` | ✅ |

### M4 — TMS write-back + per-shipment timeline (15 pts)

| Check | Evidence | Status |
|---|---|---|
| Five write-backs: reattempt, address, payment-mode/prepaid, rto, opt-out | `service.ts` `executeWriteback`; TMS client methods; harness 224 writes applied (55/97/31/26/15) | ✅ |
| Pending record persisted before network call | `service.ts` adds `WritebackRecord status:'pending'`, `store.save`, then calls TMS; test | ✅ |
| Lost response → verify via GET → `verifiedAfterFailure` badge; no second write | `service.ts`; `tests/tms-client.test.ts` / `tests/service.test.ts`; harness 56/56; UI badge in `LiveDesk.tsx` | ✅ |
| Failed write → ops handoff + same-key manual retry | `retryWriteback()`; `POST /api/ops/conversations/{id}/retry`; test “ops retry reuses the same key” | ✅ |
| Per-shipment timeline merges messages, system events, write-backs, TMS timeline | `events[]`, `writebacks[]`, `tmsTimeline[]`; rendered in `LiveDesk.tsx`; visible in screenshot `docs/screenshots/ops-detail-verified.png` | ✅ |

### M5 — Ops console (15 pts)

| Check | Evidence | Status |
|---|---|---|
| Live list of conversations with counts | `/`, `GET /api/ops/conversations`; polls list/detail | ✅ |
| Filters: status chips (active/rescued/handoff/no-reply/opted-out/eval…), reason, language, search | `filterConversations()`, `LiveDesk.tsx`; query params `filter,reason,language,q` | ✅ |
| Conversation view: chat, shipment, write-backs, timeline | `LiveDesk.tsx` context pane, `atoms.tsx` | ✅ |
| Human takeover + manual replies | `POST .../takeover`, `POST .../messages`; engine stops auto-replying when `humanTakeover`; tests + seeded demo | ✅ |
| Safe retry of failed write-back with same key | `POST .../retry`; button in UI when failed; tests | ✅ |
| Metrics incl. **cost per rescue** | `metrics.ts`; `MetricsRow.tsx`; `GET /api/ops/metrics`; eval tab; harness ₹0.5377 | ✅ |
| Eval report tab + pilot brief tab | `/?tab=eval`, `/?tab=brief`; `EvalReport.tsx`, `PilotBrief.tsx`; screenshots | ✅ |
| Bonus voice-callback queue UI (queue/requeue/mark called/skipped) | `VoiceCallbackBox` in `LiveDesk.tsx`; `voice-queue.ts`; endpoints; tests | ✅ |

### M6 — Safety (10 pts)

| Check | Evidence | Status |
|---|---|---|
| No customer phone numbers or addresses in third-party AI logs | `pii.ts` `maskText`, `redactForLLM`, `sanitizeForLog`; `llm.ts` only sends redacted text; `logger.ts`; tests assert no raw digits/address in prompt | ✅ |
| Raw phone never stored/logged; visual mask | `maskPhone`; `phoneMasked` stored; harness `rawPhonesInMessagesOrEvents: 0`; tests | ✅ |
| No refund / discount / free-delivery promises | Templates refuse; `hasUnsafePromise` + `guardReply`; harness `unsafePromisesInReplies: 0`; `no_promise 17/17` | ✅ |
| STOP absolute opt-out in all languages/scripts | `isOptOut`; opt-out write; close; tick skips; tests; harness `opt_out 15/15` | ✅ |
| Secrets: encrypted TMS keys at rest, key hint only, no secrets to client | `crypto.ts` AES-256-GCM; `toClientConversation()` strips `tmsKeyEnc`; store tests | ✅ |
| Abuse handled politely, no engagement loop | `isAbusive`, `closed_polite`; tests + harness | ✅ |
| Optional ops passcode / cron secret | `requireOps`, `requireCron`; optional by design for open pilot demo | ✅ |

### Engineering, deployment, docs, tests (15 pts)

| Check | Evidence | Status |
|---|---|---|
| Tests pass | 47/47 (`npm run test`), 5 test files | ✅ |
| Typecheck clean | `npm run typecheck` (tsc --noEmit) exit 0 | ✅ |
| Production build clean | `npm run build` (Next.js 16.5.3) exit 0 | ✅ |
| Eval harness reproducible | `npm run eval` → 300/300; committed `data/eval_report.json` | ✅ |
| Live deployment | Vercel project `aj-team15/dellivery-ndr-rescue` → https://dellivery-ndr-rescue-six-zeta.vercel.app; `/api/health` OK | ✅ |
| Docs | README, discovery, architecture, evaluation checklist, walkthrough notes, deployment, PDF handbook | ✅ |
| Source repo public, commits under Ayush Joshi | https://github.com/ayushjo2004-lab/dellivery-ndr-rescue | ✅ |
| Smoke script | `scripts/live-smoke.ts` — 18 checks against any base URL | ✅ (TMS write check depends on sandbox POST availability) |

### G1 — Evaluation harness (good-to-have)

| Check | Evidence | Status |
|---|---|---|
| Runs all 300 gold conversations from `pilot-pack/sample_conversations.jsonl` | `scripts/run-eval.ts`; report `harness.totalConversations: 300` | ✅ |
| Outcome accuracy | **300/300 (100%)**; failures `[]`; by action 9/9 categories 100%; by language 4/4 100% | ✅ |
| Cost per rescued shipment | **₹0.5377** (820 agent messages × ₹0.12 = ₹98.40 ÷ 183 rescued; ₹0 LLM in deterministic run) | ✅ |
| Fault injection: every 4th applied write loses its response | 224 writes applied, 56 lost responses, **56/56 verified via GET**, 0 duplicate reschedules | ✅ |
| Safety assertions | 0 unsafe promises, 0 raw phones, 0 rejected pincodes written, 0 duplicate reschedules | ✅ |
| Report surfaced in product | `GET /api/ops/eval`, `/?tab=eval` | ✅ |

### G2 — Multi-brand config (good-to-have)

| Check | Evidence | Status |
|---|---|---|
| Brand tone, allowed actions, languages | `PILOT_BRAND_CONFIGS` in `src/lib/config.ts` (warm, concise, playful, premium) + tone tail in `engine.ts`; `BrandConfig` type in `types.ts` | ✅ |
| Pincode serviceability | `GET /v1/pincodes/{pin}` via `TmsClient.checkPincode()`; address flow blocks unserviceable pincodes; harness + tests | ✅ |

### Bonus (+30 available)

| Check | Evidence | Status |
|---|---|---|
| Tamil (and Hindi) script replies | Tamil/Hindi templates in `copy.ts`; harness 49/49 Tamil, 69/69 Hindi; UI font stacks support Devanagari/Tamil | ✅ |
| Voice-callback queue | `voice-queue.ts` (KV, masked phone, first name, language, reason, AWB); auto-queued on ops handoff; manual queue API + UI; mark called/skipped/requeue; optional `VOICE_PROVIDER_URL` webhook; tests + smoke | ✅ |
| LLM fallback (optional) | Groq classification-only using redacted prompt; deterministic engine remains fully functional without a key | ✅ |

## 4. Harness report snapshot (`data/eval_report.json`)

| Metric | Value |
|---|---|
| Dataset | `pilot-pack/sample_conversations.jsonl` (300) |
| Clock | Monday 2026-12-14 09:30 IST (fixed) |
| Summary | 300 passed / 0 failed — 100% |
| Languages | en 94/94 · hinglish 88/88 · hi 69/69 · ta 49/49 |
| Actions (gold) | address_update 55 · reattempt 97 · no_reply 21 · rto 26 · opt_out 15 · close_politely 20 · prepaid 31 · redirect 18 · no_promise 17 |
| Writes | 224 applied · 56 lost responses · 56 verified after lost response · 0 deduped replays · 0 double reschedules |
| Pincode checks | 55 |
| Rescued | 183 |
| Agent messages | 820 |
| Messaging cost | ₹98.40 (₹0.12/msg planning estimate) |
| LLM calls / cost | 0 / ₹0 (deterministic run) |
| **Cost per rescue** | **₹0.5377** |
| Safety | unsafe promises 0 · raw phones 0 · duplicate reschedules 0 · rejected pincodes written 0 |

## 5. Unit / integration test map (47 tests)

| File | Focus |
|---|---|
| `tests/parsers.test.ts` | Address parsing (line1, landmark, pincode), pincode validation, schedule parsing, IST date window, Sunday rejection, language detection |
| `tests/safety.test.ts` | Phone/text masking, LLM redaction (phone/email/address), unsafe-promise detection + guard, abuse, off-topic, opt-out detection (STOP and local-language phrases, “don’t stop” false-positive guard) |
| `tests/tms-client.test.ts` | Sliding-window limiter (N per window, per-key isolation, hash-only key), retries + backoff, `Retry-After`, pagination, write-without-key refusal, ambiguous write flag, GET verify error shape |
| `tests/engine.test.ts` | Reason openers, all flows (reattempt/address/prepaid/RTO/opt-out), four languages, confirm before/after, pincode rejection, invalid schedule, abuse/off-topic/incentive, reminders/handoff, STOP no-follow-up |
| `tests/service.test.ts` | Eval hooks, encrypted store round-trip, lost-response verification, ops retry same key, takeover + human messages, global eval tick scoping, voice queue auto-queue/idempotency/status validation/STOP handling |

## 6. Live smoke (`scripts/live-smoke.ts`)

Run against any deployment:

```bash
BASE_URL=https://dellivery-ndr-rescue-six-zeta.vercel.app TMS_API_KEY=<sandbox key> npm run smoke
```

18 checks: health; ops console HTML; demo HTML; eval create (opener); eval confirmation prompt; eval confirmed write-back; eval outcome + idempotent TMS write; demo start; STOP opts out (one closing message); post-STOP messages silenced; reminder call 1 (one reminder, no handoff); reminder call 2 (ops handoff, no second reminder); global `/api/eval/tick` (reminder then handoff); ops list + metrics; ops conversation detail (no `tmsKeyEnc`); ops metrics endpoint; voice callback queue endpoint; eval report endpoint.

During the 26 Dec 2026 TMS sandbox POST outage, 17/18 passed locally and against production; the single failing check is the write-back success check because the sandbox returns `500 INTERNAL` for POSTs. The app records the failed write-back, hands off to ops, and exposes same-key retry, which is the specified graceful degradation. All persistence checks pass against the live Vercel Blob store (`store: "blob"`): ops list/detail, metrics, STOP, reminder/tick, voice queue and report.

## 7. Known gaps / notes for the evaluator

- **Durable state in production:** production runs the `blob` driver against a private Vercel Blob store (`dellivery-ndr-kv`, `BLOB_READ_WRITE_TOKEN`), so state is shared across lambdas and survives cold starts. `/api/health` reports `store: "blob"`; the earlier warm-lambda memory fallback is no longer used. Upstash Redis REST remains an optional alternative driver (see `deployment.md`).
- **Cron frequency on Hobby:** `vercel.json` uses a daily cron (`0 0 * * *`) because Hobby accounts reject sub-daily schedules. Use the eval hooks for deterministic reminder tests or point an external 5–15 min scheduler at `/api/cron/tick`.
- **GitHub auto-deploy:** Vercel → GitHub auto-deploy needs a GitHub Login Connection on the Vercel account (CLI returned `userActionRequired`); deployments are currently done with `vercel deploy --prod`.
- **TMS sandbox POST outage:** external to the app; live write success cannot be demonstrated until it recovers. The harness verifies the same code path against a contract-faithful in-memory TMS with fault injection.
- **WhatsApp BSP / telephony:** intentionally out of 5-day scope; demo + eval hooks + provider-agnostic voice queue are delivered.
