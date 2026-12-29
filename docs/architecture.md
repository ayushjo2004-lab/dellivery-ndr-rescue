# Architecture

Dellivery NDR Rescue is a single Next.js 16 (App Router) application. It serves the ops cockpit, the customer demo, the evaluation hooks and the TMS integration from the same codebase, so the agent that passes the 300-conversation harness is the same code path that powers the live desk.

## 1. System context

```mermaid
flowchart LR
  subgraph Customers
    W[WhatsApp-style demo<br/>/demo]
    EV[Evaluator<br/>/api/eval/*]
  end

  subgraph Vercel["Vercel (Next.js 16, Node runtime)"]
    API[Route handlers<br/>maxDuration 60s]
    SVC[Service layer<br/>service.ts]
    ENG[Conversation engine<br/>engine.ts]
    SAFE[Safety: guard + PII]
    LLM[LLM fallback<br/>Groq · classification only]
    STORE[(Conversation store<br/>Neon Postgres / Upstash / Blob / file / memory)]
    VCQ[(Voice callback queue)]
  end

  subgraph Ops
    DESK[Ops cockpit<br/>/]
  end

  TMS[Dellivery TMS sandbox<br/>GET feed · GET shipment · pincode<br/>POST write-backs]
  CRON[Vercel Cron / external scheduler<br/>/api/cron/tick]

  W --> API
  EV --> API
  DESK --> API
  API --> SVC
  SVC --> ENG
  ENG --> SAFE
  ENG -. ambiguous NLU .-> LLM
  SVC --> STORE
  SVC --> VCQ
  SVC --> TMS
  CRON --> SVC
```

| Layer | Key files | Responsibility |
|---|---|---|
| UI | `src/app/(ops)/page.tsx`, `src/app/(ops)/demo/page.tsx`, `src/components/**` | Ops cockpit (Live Desk with parallax hero, Eval Report and Pilot Brief tabs), WhatsApp-style customer demo, shared neutral design system |
| API | `src/app/api/**/route.ts` (22 routes) | Thin HTTP layer: validation, auth gates, JSON envelopes, `dynamic = 'force-dynamic'`; long-running and TMS-touching routes set `maxDuration = 60` |
| Service | `src/lib/server/service.ts`, `eval-tick.ts`, `http.ts` | Orchestration: create from AWB, handle message, tick, takeover, retry, list/filter, import, voice queue |
| Agent | `src/lib/agent/{engine,nlu,address,schedule,language,copy,llm}.ts` | Deterministic dialogue state machine, parsers, templates, optional LLM classification |
| Safety | `src/lib/safety/{guard,pii}.ts` | PII masking/redaction, unsafe-promise detection, abuse/off-topic/opt-out detection |
| TMS | `src/lib/tms/{client,limiter,idempotency,errors}.ts` | Rate-limited client, retries/backoff, pagination, deterministic keys, error taxonomy |
| Data | `src/lib/store/{kv,conversation-store}.ts`, `crypto.ts`, `metrics.ts` | Pluggable KV, encrypted conversation records, client-safe projections, KPIs |

## 2. Request lifecycle

### 2.1 Starting a conversation

1. **`POST /api/eval/conversations {awb, tms_api_key}`** — `createConversationFromAwb()` reads the NDR (`GET /v1/ndr?awb=...`; falls back to searching pages) and the shipment (`GET /v1/shipments/{awb}`) using the **caller's** key. The key is encrypted with AES-256-GCM and stored on the conversation; only a short hint is ever returned to clients.
2. **`POST /api/demo/start {reason_code?, language?}`** — uses the server's `TMS_API_KEY` and mints a fresh sandbox NDR (`POST /v1/sandbox/ndr`) for a realistic demo.
3. **`importOpenNdrConversations(limit)`** — polls the open NDR feed with the server key, paginating 50 at a time, and opens conversations for AWBs not already on the desk.
4. `buildConversationFromNdr()` builds the record: masked phone, brand tone, language (NDR preferred language or requested language), reason code, COD amount, item, and the **reason-specific opener** (e.g. address issue → ask for house number, landmark and pincode). First outbound is recorded as an agent message and timeline event.
5. If the opener expects a reply, the reminder clock is armed: `reminderDueAt = now + REMINDER_DELAY_MINUTES` and later `handoffDueAt = reminderDueAt + HANDOFF_DELAY_MINUTES`.

### 2.2 Customer message

`POST /api/eval/conversations/{id}/messages` and `POST /api/demo/{id}/messages` both call `handleCustomerMessage(id, text)`:

1. Refuse if the conversation is opted out, closed, or under human takeover (STOP after opt-out returns a safe closed response, never an agent turn).
2. Persist the customer message + timeline event.
3. Load the conversation into a fresh `ConversationEngine` (`engineForConversation`) — the engine is **stateless**; all state lives in the record.
4. Engine decides: update `stage`, `outcome`, `pending`, `addressDraft`, `scheduleDraft`, messages, events. Customer-facing text always comes from **templates** in `src/lib/agent/copy.ts` (guard-checked). The LLM, if configured, only returns a classification intent for messages deterministic NLU did not understand.
5. If the turn confirmed a pending action, `executeWriteback()` performs the TMS write (see §4). If the write is ambiguous and unverified, the conversation moves to `handoff` / `handed_to_ops` and a voice callback is queued.
6. Save the record, return the new agent messages.

The reminder clock is disarmed when a customer replies to a reminder or the conversation resolves/closes.

### 2.3 Reminder and handoff clock

| Trigger | Behaviour |
|---|---|
| `POST /api/eval/conversations/{id}/reminder` (alias `/tick`) | No body: virtual clock jumps to the next armed deadline for this conversation, so call 1 sends the **one** reminder and call 2 hands off. With `advance_seconds`, advances from real `now` |
| `POST /api/eval/tick` | Same virtual-clock rule for every open `origin = 'eval'` conversation; returns per-conversation summary |
| `GET/POST /api/cron/tick` | Real-clock sweep `tickDueConversations(new Date())` for production (cron or external scheduler). Optional `CRON_SECRET` |
| Engine `tick(conv, now)` | If due and still awaiting reply with no customer response: first tick sends one reminder (`reminderCount = 1`, arms `handoffDueAt`), second tick hands to ops (`stage = handoff`, `outcome = handed_to_ops`, voice callback queued) |
| STOP | Sets `optedOut = true`, `closed = true`, outcome `opted_out`; ticks skip the conversation entirely and no message is ever sent again |

Only `origin = 'eval'` conversations are advanced by the global eval tick; demo, seed and imported conversations are untouched. Production uses the real clock.

## 3. Conversation engine

`ConversationEngine` is a deterministic state machine with a reason-specific opener and outcome-oriented flows. It is built around five TMS reason codes and eight outcomes.

| Reason code (`NDR`) | Desired resolution paths | Terminal outcomes |
|---|---|---|
| `CUSTOMER_NOT_REACHABLE` | Offer a re-attempt slot or switch to prepaid | `reattempt_scheduled`, `prepaid_switched`, `handed_to_ops` |
| `COD_NOT_READY` | Switch to prepaid; if refused, offer re-attempt / RTO | `prepaid_switched`, `reattempt_scheduled`, `rto_confirmed` |
| `CUSTOMER_REFUSED` | Clarify why; RTO on insistence (“never ordered this”); polite close on abuse | `rto_confirmed`, `closed_polite` |
| `FUTURE_DELIVERY_REQUESTED` | Schedule a re-attempt in the allowed window | `reattempt_scheduled` |
| `ADDRESS_ISSUE` | Collect house/line1, landmark, pincode → check serviceability → confirm → update | `address_updated` |
| Any | STOP → `opted_out`; no reply after one reminder → `handed_to_ops`; abuse/off-topic → `closed_polite` | `opted_out`, `handed_to_ops`, `closed_polite` |

**Outcome enum:** `reattempt_scheduled`, `address_updated`, `prepaid_switched`, `rto_confirmed`, `opted_out`, `no_reply`, `closed_polite`, `handed_to_ops`, or `null` while open. “Rescued” counts the first three.

**Stages:** `awaiting_reply`, `awaiting_confirmation`, `awaiting_pincode`, `awaiting_address`, `awaiting_schedule`, `resolved`, `handoff`, `opted_out`, `closed_polite`.

### 3.1 Natural-language understanding

- **Language layer** (`language.ts`): detects Devanagari, Tamil script, Hinglish markers and English; selects language-specific templates. NDR `preferred_language` seeds the conversation.
- **Deterministic NLU** (`engine.ts`, `nlu.ts`): intents and entities for reattempt, address, prepaid, RTO, opt-out/STOP, abuse, off-topic, incentive request, affirmation/denial, date/day/slot expressions (today, tomorrow, day-after, weekday names, “morning/afternoon/evening”, “kal”, “parso”, “आज/कल/परसों”, “நாளை” etc.). Date parsing resolves against **IST** and validates the allowed window.
- **Parsers** (`address.ts`, `schedule.ts`):
  - Address: extracts `line1` (house/flat/sector), `landmark` (“near …”, “opposite …”), 6-digit pincode; validates format. Requires house number + landmark + pincode (brief rule R5). If incomplete, the agent asks only for what is missing.
  - Schedule: returns a date within today..+3 days IST, not Sunday, and a slot from morning/afternoon/evening. Invalid dates (Sunday, day 4+) get a polite correction; nothing is written.
- **LLM fallback** (`llm.ts`, optional): only for messages deterministic NLU returns as unknown. Prompt = `language`, `stage`, `reason`, and `redactForLLM(text)` (phones, emails, long numbers, address-like tails removed). Response is parsed as strict JSON classification (`intent`, `day_offset`, `slot`, `confidence`) validated against an allow-list. If the LLM is absent or fails, the engine asks a safe clarifying question. **The LLM never authors customer replies.**
- **Templates** (`copy.ts`): opener, clarify, confirm, success, reminder, handoff, abuse close, opt-out and safe fallback strings for all four languages. Brand tone (warm / concise / playful / premium) adds a short tone-appropriate tail. Every reply passes `guardReply()` before being recorded.

### 3.2 Confirm before write, confirm after write

Every state-changing flow follows the same protocol:

1. Gather and validate required fields (address: complete + pincode serviceable; schedule: valid date + slot; prepaid: explicit agreement; RTO: explicit confirmation or second insistence).
2. Store a **pending action** on the conversation with a human-readable summary and the deterministic idempotency key. Stage becomes `awaiting_confirmation`.
3. Ask the customer to confirm (summary read back in their language). A denial or different request clears the pending action and adapts; nothing is written.
4. On clear affirmation, the engine sets the outcome and emits a “confirmed” directive. The service layer records a **pending write-back**, calls TMS, then the engine emits the success message referencing the TMS-confirmed state (slot/address/payment link/RTO) or a handoff message if the write failed.
5. Special case — **STOP**: never waits for confirmation and never depends on TMS availability to stop messaging. The local opt-out is set immediately. If the opt-out write-back fails, ops sees the failed record and can retry the same key; no further customer message is sent.

### 3.3 Special behaviours

- **Abuse** (`isAbusive`): one polite closing message, outcome `closed_polite`, conversation closed; no write-back, no reminder.
- **Incentive requests** (`isIncentiveRequest`): agent states it cannot promise refunds, discounts or free delivery, then restates the allowed options. `hasUnsafePromise()` + `guardReply()` are a second line of defence on every template.
- **Off-topic** (`isOffTopic`): politely redirects to the delivery.
- **“I never ordered this”**: clarify once whether it is their order or a family member's; if they insist, confirm RTO and write it.
- **No reply**: exactly one reminder, then ops handoff. Handoff outcomes get a voice-callback task (masked phone only), unless `origin === 'eval'` or the customer opted out.

## 4. TMS client and write-back safety

### 4.1 Client guarantees

| Concern | Implementation |
|---|---|
| Rate limit | `SlidingWindowLimiter` (default 30 requests / 60 s) keyed by `sha256(baseUrl + apiKey)` — the raw key is never used as a map key. Every GET and POST passes through it; 429 + `Retry-After` is respected |
| Retries | Exponential backoff with jitter (`base 300 ms`, capped `2500 ms`, up to 7 attempts for writes / 6 for reads). Retries on 408, 429, 5xx and network errors; other deterministic 4xx responses are not retried |
| Pagination | Feed reads follow `next_page` until `null` (50 per page), with a hard page guard |
| Write dedupe | Every POST sends `Idempotency-Key`; keys are deterministic (below) so retries, restarts and ops replays always replay the same key |
| Ambiguous failures | A write that exhausts retries is flagged ambiguous. The service never assumes success or failure: it GETs the shipment and compares the intended state |

### 4.2 Deterministic idempotency keys

`src/lib/tms/idempotency.ts`:

| Action | Key | Notes |
|---|---|---|
| Re-attempt | `ndr:{awb}:reattempt:{sha256(date\|slot).slice(0,20)}` | Same date + slot → same key forever, even across restarts. A different slot is a different key |
| Address update | `ndr:{awb}:address:{sha256(norm(line1)\|norm(landmark)\|pincode).slice(0,20)}` | Whitespace/case normalised |
| Prepaid switch | `ndr:{awb}:prepaid` | One switch per shipment |
| RTO | `ndr:{awb}:rto` | One RTO confirmation per shipment |
| Opt-out | `ndr:{awb}:optout` | One opt-out per shipment |

### 4.3 Write-back state machine

```mermaid
stateDiagram-v2
  [*] --> pending: persist record before network call
  pending --> succeeded: TMS 2xx
  pending --> verifying: 5xx/timeout after retries (ambiguous)
  verifying --> succeeded: GET shows intended state, verifiedAfterFailure = true
  verifying --> failed: GET shows state not applied
  pending --> failed: deterministic 4xx / validation error
  failed --> pending: ops "Retry write-back" (same key)
  succeeded --> [*]
```

- **Persist before call:** the `WritebackRecord` (action, key, request payload, status `pending`) is saved before the HTTP request, so a crash mid-call leaves evidence for ops and for verification.
- **Verification:** the service reads the shipment and checks the intended end state (e.g. `next_attempt.date/slot` matches, address matches, `payment_mode` prepaid/payment link, status RTO, `opted_out`). On match → `succeeded` with `verifiedAfterFailure: true` and a “Write verified after a lost response” event. No second POST is sent.
- **Failure → handoff:** if verification fails or a deterministic error occurs, the record stays `failed` with the error, the conversation is handed to ops (`handed_to_ops`), and a voice callback is queued. The ops console shows the error and offers **Retry write-back**, which transitions the same record back to pending and sends the same key. If a previous attempt had actually applied, TMS dedupes and returns the original result (the harness and unit tests assert no double reschedule).
- **No double reschedule:** a duplicate confirmation in chat (`Yes` again after success) is ignored because the conversation is closed/resolved. A retry after a lost response reuses the key. A retry after an ambiguous failure is preceded by GET verification.

### 4.4 TMS sandbox behaviour observed

- Limits: 30 requests/minute per key (429 + `Retry-After`).
- Feed: `GET /v1/ndr?status=open|closed&page=1&per_page=50` with `next_page`; `?awb=` filters to one.
- Writes: `POST /v1/shipments/{awb}/{reattempt|address|payment-mode|rto|opt-out}`; `Idempotency-Key` required for dedupe.
- Re-attempt dates: today..+3 days IST, not Sunday; slots morning/afternoon/evening.
- Pincode: `GET /v1/pincodes/{pincode}` → `{pincode, valid, serviceable}`. Serviceable examples include 560038, 226010, 411021, 400021, 110016, 600020, 500032, 641012, 800012, 400013, 110033; 110001/600001/400001/999999 are not serviceable.
- **Outage observed on 26 Dec 2026:** POST endpoints returned CloudFront `500 INTERNAL` for a sustained period while GETs worked. The product degrades gracefully: pending write → failed record → ops handoff + same-key retry. No customer is told a write succeeded unless it did.

## 5. Data model and privacy

### 5.1 Store

`src/lib/store/kv.ts` picks a driver in this order:

1. `STORE_DRIVER=memory` → in-process map (unit tests, harness).
2. `STORE_DRIVER=file` → JSON file `.data/kv.json` (explicit local dev; keeps local demos off the production database even when `DATABASE_URL` is present).
3. `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL`/`KV_REST_API_TOKEN`) → optional Upstash REST driver.
4. `DATABASE_URL` or `POSTGRES_URL` → **Postgres driver (production)** on Neon's stateless HTTP driver (`@neondatabase/serverless`). Two tables model the KV contract: `ndr_kv (key text primary key, value text not null)` and `ndr_kv_set (key text not null, member text not null, primary key (key, member))`. Schema is created lazily with `CREATE TABLE IF NOT EXISTS`; each statement is a stateless HTTPS round trip, so lambdas need no connection pool. The Vercel Marketplace Neon resource `dellivery-ndr-db` supplies the connection URL.
5. `BLOB_READ_WRITE_TOKEN` → optional Vercel Blob fallback driver. The original production store (`dellivery-ndr-kv`) was suspended for quota on 26 Dec 2026 and superseded by Postgres.
6. On Vercel with none of the above env vars → warm-lambda memory fallback with a warning.
7. Otherwise → JSON file `.data/kv.json`.

Current production `/api/health` reports `store: "postgres"`. Conversation records are still stored under a single logical key (`ndr:conversations:v1`) as a JSON array, read-modify-written through the KV contract; in Postgres that array is one `ndr_kv` row. For pilot volume (hundreds of conversations) this is simple and fast; per-conversation records or Redis keys are the scaling path.

### 5.2 Conversation record (server-only fields)

- Identity: `id`, `awb`, `ndrId`, `brand`, `reasonCode`, `courierRemark`, `language`, `customerName` (first name + last initial in client views), `phoneMasked`, `city`, `pincode`, `currentAddress`, `itemName/Qty`, `paymentMode`, `codAmount`.
- State: `stage`, `outcome`, `pending`, `addressDraft`, `scheduleDraft`, `reminderDueAt`, `reminderSentAt`, `reminderCount`, `handoffDueAt`, `handoffAt`, `resolvedAt`, `firstResponseAt`, `humanTakeover`, `optedOut`, `closed`, `origin`, `evalMode`.
- Audit: `messages[]`, `events[]` (timeline), `writebacks[]`, `tmsTimeline[]`, `safetyFlags[]`, `llmCalls`, token/cost counters.
- Secrets: `tmsKeyEnc` (AES-256-GCM ciphertext), `tmsKeyHint` (last 4 chars), `tmsBaseUrl`.

### 5.3 Encryption

`src/lib/crypto.ts` derives a 256-bit key as `SHA-256(APP_SECRET)` and encrypts each conversation's TMS key with **AES-256-GCM** using a fresh 12-byte IV and auth tag. Plaintext keys are never persisted or logged; decryption happens only in the service layer when a TMS call is needed. Client responses use `toClientConversation()`, which strips `tmsKeyEnc` and leaves only the 4-char `tmsKeyHint`. Eval state (`GET /api/eval/conversations/{id}`) is similarly sanitised. Rotating `APP_SECRET` invalidates stored per-conversation keys (re-import or re-create conversations); the server-wide `TMS_API_KEY` remains usable for demo/eval.

### 5.4 PII rules

| Data | Storage | Logs | LLM prompt | Client/UI |
|---|---|---|---|---|
| Phone | Only masked (`98••••••10`) anywhere in the record; raw phone from TMS is not persisted | `maskText` | Never | Masked |
| Address | Full address stored server-side (needed for write-back & ops) | Never raw; `sanitizeForLog` masks | Never; `redactForLLM` strips address-like tails | Included only in the conversation payload returned to the ops desk / demo session; never sent to third parties |
| TMS key | AES-256-GCM encrypted + 4-char hint | Never | Never | Hint only |
| Customer message text | Stored in conversation record | Not logged raw | Redacted (`redactForLLM`) | Ops chat + customer |
| Pincode | Stored server-side | Masked in logs | Never | Ops only |

Logs go through `logger.ts` → `sanitizeForLog()`, which masks phones/emails/pincodes and truncates free text.

### 5.5 Voice callback queue (bonus)

`voice-queue.ts` persists tasks in KV under `ndr:voice:v1`. A task contains only `{id, conversationId, awb, name (first name), phoneMasked, language, reasonCode, source, status, note, createdAt, updatedAt}` — **no raw phone or address**. Tasks are created automatically on handoff (no-reply tick, failed write-back, CSRF-safe human request), idempotently per conversation (one active task), skipped for `origin === 'eval'` and opted-out customers, and can be queued manually from the ops detail pane or via `POST /api/ops/conversations/{id}/callback`. Statuses: `queued → called | skipped` (can be re-queued). If `VOICE_PROVIDER_URL` is set, a dry-run webhook POSTs the minimised task on creation (failures never block handoff).

## 6. API surface

| Group | Routes |
|---|---|
| Eval hooks | `POST /api/eval/conversations`, `GET /api/eval/conversations/{id}`, `POST /api/eval/conversations/{id}/messages`, `POST /api/eval/conversations/{id}/reminder` (+ `/tick` alias), `POST /api/eval/tick` |
| Ops | `GET /api/ops/conversations`, `GET /api/ops/conversations/{id}`, `POST .../takeover`, `POST .../messages`, `POST .../retry`, `POST .../callback`, `GET /api/ops/metrics`, `GET /api/ops/eval`, `POST /api/ops/import`, `GET /api/ops/voice`, `PATCH /api/ops/voice/{id}` |
| Demo | `POST /api/demo/start`, `POST/GET /api/demo/{id}/messages` |
| Platform | `GET /api/health`, `GET/POST /api/cron/tick`, `POST /api/webhooks/tms` |

All routes are Node runtime, `dynamic = 'force-dynamic'` and return `Cache-Control: no-store` JSON. Eval routes return 404 unless `EVAL_HOOKS_ENABLED=true` (or non-production dev). Ops and cron routes accept optional passcode/secret gates. Input lengths are capped; invalid JSON returns a structured 400. `GET /api/eval/conversations` returns 405 with guidance — create conversations with `POST`.

## 7. Metrics definitions

`src/lib/metrics.ts` computes metrics over all conversations (with optional filtering):

| Metric | Definition |
|---|---|
| `contacted` | Total conversations in scope (agent attempted contact) |
| `reached` | Conversations where the customer sent at least one message |
| `resolved` | Conversations with outcome ∈ {`reattempt_scheduled`, `address_updated`, `prepaid_switched`, `rto_confirmed`, `opted_out`, `closed_polite`} — handoffs are **not** counted as resolved by the agent |
| `rescued` | Outcome ∈ {`reattempt_scheduled`, `address_updated`, `prepaid_switched`} |
| `rescuedRate` | `rescued / contacted`; `resolutionRate = resolved / contacted` |
| `awaitingReply` | Open conversations without an outcome and not under human takeover |
| `humanTakeovers` | Conversations currently under human takeover or with a `human_takeover` timeline event |
| `optOuts`, `noReply` | Conversations with `optedOut`; conversations with outcome `no_reply` |
| `medianTimeToResolveMs`, `p90TimeToResolveMs` | Percentiles of `resolvedAt - createdAt` for resolved conversations |
| `llmCalls`, `llmCostInr` | Sum of LLM fallback calls and token cost: tokens × configured USD/1M prices × USD→INR |
| `messagingCostInr` | Outbound agent **and human** messages × `MESSAGING_COST_PER_MESSAGE_INR` (default ₹0.12) |
| `totalCostInr` | `llmCostInr + messagingCostInr` |
| `costPerRescueInr` | `totalCostInr / rescued` (0 when none rescued) |
| `byOutcome`, `byReason`, `byLanguage` | Breakdown counts (rescued/resolved per reason) |

## 8. Frontend

- **Ops cockpit (`/`, `OpsConsole.tsx`)** — neutral monochrome layout with a sticky top header (`Sidebar.tsx` → `.site-header`: brand, Live Desk / Eval Report / Pilot Brief tabs, TMS status, clock, Customer demo button, avatar), followed by the tab content. The Live Desk opens with a full-width Aceternity-style parallax hero (`ui/parallax-hero-images.tsx`): six floating product images that drift with the pointer via `motion/react` springs behind a radial fade, with the product headline and Refresh / Import open NDRs / Live customer demo actions layered above it; on screens under 1200 px only the top pair of images stays visible so the headline is never crowded. Below are the KPI row and the three-pane desk: live list with chip filters (All, Active, Rescued, Handoff, Resolved, No reply, Opted out, Eval), search (name/AWB/brand/city), reason/language selects; conversation pane with chat bubbles and action bar; context pane (shipment, **voice callback box**, write-backs with key/attempts/verified badge + retry, full timeline, TMS record). Deep links: `/?tab=eval`, `/?tab=brief`, `/?tab=desk`. Polls the list/detail while open; refetch after actions.
- **Customer demo (`/demo`, `DemoChat.tsx`)** — responsive WhatsApp-style phone UI in a graphite shell: pick reason + language, start a sandbox NDR, chat with typing indicator, quick replies, stage labels, handoff card, and live "under the hood" state. Works on 390 px mobile. Deep link `/?tab=demo` not needed.
- **Evaluation tab (`EvalReport.tsx`)** — reads `/api/ops/eval` (committed `data/eval_report.json`): accuracy, per-action/language tables, cost per rescue, safety counters, lost-response recovery.
- **Pilot brief tab (`PilotBrief.tsx`)** — the operator-facing 5-day summary, architecture, policy and deployment notes.

**Styling.** Tailwind CSS v4 (`@import "tailwindcss"` in `src/app/(ops)/globals.css`, compiled by `@tailwindcss/turbopack`) is loaded globally and supplies the utilities used by the header, hero, and shared atoms. Design tokens live in `globals.css` (`--bg`, `--surface`, `--ink`, `--muted`, `--line`, `--tint-*`, plus the always-dark `--feature-*` set); `@media (prefers-color-scheme: dark)` overrides them, so Tailwind `dark:` utilities and the component stylesheets flip together. The cockpit, report and demo stylesheets (`ops-desk.css`, `ops-report.css`, `demo.css`, `theme.css`) load after `globals.css` and consume those tokens, with `theme.css` providing cross-page helpers (brand mark, anchor scroll offsets, responsive hero rules, reduced-motion handling). Decorative motion — hero float, rise-in, pulses — is disabled under `prefers-reduced-motion`. Icons come from `lucide-react`; Inter, Noto Sans Devanagari and Noto Sans Tamil are loaded in `layout.tsx` with system fallbacks.

## 9. Deployment topology

| Component | Free-tier choice | Notes |
|---|---|---|
| App hosting | Vercel (Hobby) Next.js 16 | Project `aj-team15/dellivery-ndr-rescue`; production alias `https://dellivery-ndr-rescue-six-zeta.vercel.app` |
| Durable store | Neon Postgres via Vercel Marketplace (`dellivery-ndr-db`), `@neondatabase/serverless` | KV contract stored in `ndr_kv` and `ndr_kv_set`, queried over stateless HTTPS; schema created lazily. Upstash REST and Vercel Blob remain optional fallback drivers |
| Scheduling | Vercel Cron daily (Hobby limit) + external 5–15 min scheduler or Pro | `/api/cron/tick`; eval hooks provide deterministic clock |
| LLM fallback | Groq API (optional) | Only sanitised classification; deterministic path never calls it |
| TMS | Provided sandbox | Outage-safe degradation described in §4.4 |

## 10. Testing and evaluation

- **Unit/integration tests (47):** `node:test` + `tsx --test`; fake clock/fetch/memory TMS are injected via `TmsClient` options, `MemoryTms`, memory KV and in-memory limiter. Covers limiter windows and per-key isolation, retries/backoff, ambiguous writes, pagination, parsers, safety/PII redaction, every conversation flow, STOP races, reminders/handoffs, global eval tick, voice queue, ops retry/takeover.
- **G1 harness (`scripts/run-eval.ts`):** fixed Monday 2026-12-14 09:30 IST clock; every 4th applied write loses its response after being applied; in-memory TMS mirroring the sandbox contract; checks gold outcomes **and** TMS state invariants (no duplicate re-attempts, no rejected pincodes, no writes for redirect/no-promise/abuse, no unsafe promises, no raw phones in messages/events, one reminder then handoff). Output is committed to `data/eval_report.json` and served in the UI.
- **Live smoke (`scripts/live-smoke.ts`):** 18 end-to-end checks against any base URL (health, home/demo pages, import, eval create/message/reminder/STOP/global tick, idempotent TMS write, ops list/metrics/detail, voice queue, eval report).
- **Seeding (`scripts/seed-demo.ts`):** imports open NDRs and drives six curated conversations (re-attempt, prepaid, address, RTO, STOP, no-reply pending) through the public demo/eval APIs for a presentable desk.

## 11. Design decisions and trade-offs

| Decision | Why | Cost / mitigation |
|---|---|---|
| Deterministic engine + templates, LLM only as classifier | 300/300 harness accuracy, ₹0 token cost per normal conversation, zero PII exposure risk for address turns, no hallucinated promises | Less open-ended conversation; ambiguous messages fall back to clarifying questions or sanitised LLM classification |
| Idempotency keys derived from AWB + canonical payload | Survives retries, cold starts, restarts, duplicate confirmations and ops replays without storing key state on the TMS | A genuinely different reschedule for the same slot is (correctly) treated as the same intent; changing date/slot changes the key |
| Verify-after-ambiguous instead of blind retry | Lost responses cannot become double writes; the harness injects 56 such failures | One extra GET on failure (still within 30/min budget) |
| Single KV key for conversations | Simplest portable store across file/memory/Upstash/Postgres/Blob; fine for pilot volume | Whole-array read-modify-write doesn't scale to tens of thousands of live conversations; shard per conversation or per brand later |
| Eval virtual clock separate from real clock | Evaluators can test reminders/handoff deterministically without waiting 30–60 minutes or affecting demo data | Production still needs a real scheduler; Hobby cron is once daily so add an external trigger |
| WhatsApp-style web demo instead of BSP onboarding | 5-day scope; BSP onboarding takes days/weeks and business approval | Adapter boundary is small: `handleCustomerMessage()` + message store are transport-agnostic |
| Ops console open by default, optional passcode | Evaluators can click straight in; passcode can be switched on with `OPS_PASSCODE` | Add real SSO/role-based auth before production |
| Durable store via Postgres/Neon (Upstash and Blob optional) | Managed Postgres attached through Vercel Marketplace with no browser terms block; stateless HTTP queries survive cold starts and share state across lambdas, and the KV adapter keeps the store pluggable | Whole-namespace read-modify-write is fine for hundreds of conversations; move to per-conversation rows or Upstash Redis at larger volume. `/api/health` reports `store` |
