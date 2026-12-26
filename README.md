# Dellivery NDR Rescue

**An AI NDR desk that reaches every failed-delivery customer in under 30 minutes — in their language, on chat — fixes what can be fixed, writes the outcome back to the TMS without ever double-booking a courier, and hands the rest to a human ops team that can see and take over everything.**

[![Next.js](https://img.shields.io/badge/Next.js-16.5.3-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/tests-47%2F47%20passing-1f7a4d)](#tests)
[![G1 Eval](https://img.shields.io/badge/G1%20eval-300%2F300-1f7a4d)](#evaluation-results-g1-harness-300-conversations)
[![Live](https://img.shields.io/badge/Vercel-live-000000?logo=vercel&logoColor=white)](https://dellivery-ndr-rescue-six-zeta.vercel.app)

Built for the Dellivery 5-day FDE placement brief (India AI Open, Round 2).

| | |
|---|---|
| **Live app** | https://dellivery-ndr-rescue-six-zeta.vercel.app |
| **Ops cockpit** | https://dellivery-ndr-rescue-six-zeta.vercel.app/ |
| **Customer demo** | https://dellivery-ndr-rescue-six-zeta.vercel.app/demo |
| **Evaluation tab** | https://dellivery-ndr-rescue-six-zeta.vercel.app/?tab=eval |
| **Pilot brief tab** | https://dellivery-ndr-rescue-six-zeta.vercel.app/?tab=brief |
| **Handbook (PDF)** | [`docs/Dellivery-NDR-Rescue-Handbook.pdf`](docs/Dellivery-NDR-Rescue-Handbook.pdf) |
| **Discovery doc** | [`docs/discovery.md`](docs/discovery.md) |
| **Architecture** | [`docs/architecture.md`](docs/architecture.md) |
| **Deployment runbook** | [`docs/deployment.md`](docs/deployment.md) |
| **Evaluation checklist** | [`docs/evaluation-checklist.md`](docs/evaluation-checklist.md) |
| **Walkthrough notes** | [`docs/walkthrough-notes.md`](docs/walkthrough-notes.md) |

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Run locally in VS Code](#run-locally-in-vs-code)
- [Environment variables](#environment-variables)
- [How it works](#how-it-works)
- [Requirement coverage](#requirement-coverage)
- [API reference](#api-reference)
- [Evaluation results (G1 harness, 300 conversations)](#evaluation-results-g1-harness-300-conversations)
- [Walkthrough answers](#walkthrough-answers)
- [Deployment](#deployment)
- [Limitations & honest notes](#limitations--honest-notes)
- [Repository layout](#repository-layout)
- [Credits & source material](#credits--source-material)

---

## What it does

Dellivery loses **18% of COD shipments on the first attempt** and each RTO costs **₹150–200** in two-way freight. The 40-person NDR desk reaches only about 35% of customers, usually after the courier has already marked the parcel for return. NDR Rescue replaces that spreadsheet-and-phone loop with a multilingual agent that works the NDR feed within minutes:

1. **Reaches the customer immediately** — reason-specific openers in English, Hindi (Devanagari), Hinglish and Tamil.
2. **Fixes what can be fixed** — books a new delivery slot, corrects the address, or switches COD to prepaid with a payment link.
3. **Confirms before it writes** — every TMS change is read back to the customer and only written after a clear yes.
4. **Writes back safely** — deterministic idempotency keys, rate-limited retries, and lost-response verification via `GET /v1/shipments/{awb}`. A wrong reschedule is structurally prevented, not just unlikely.
5. **Follows the desk's rules** — one reminder, then hand-off to ops; polite close on abuse; an absolute STOP opt-out; no refund, discount or free-delivery promises.
6. **Gives ops the cockpit** — live queue, filters, full timeline, per-shipment write-back status, human takeover, manual replies, safe retry, voice-callback queue, and cost-per-rescue metrics.
7. **Is safe by construction** — phone numbers and addresses never reach an LLM or logs; TMS keys are encrypted at rest; full addresses stay server-side.

---

## Screenshots

| Ops cockpit | Verified write-back after lost response + voice callback |
|---|---|
| ![Ops cockpit](docs/screenshots/ops-console.png) | ![Write-back detail](docs/screenshots/ops-detail-verified.png) |

| Evaluation tab | Customer demo (WhatsApp-style) |
|---|---|
| ![Evaluation tab](docs/screenshots/ops-eval.png) | ![Customer demo](docs/screenshots/demo-desktop.png) |

| Pilot brief tab | Demo on mobile |
|---|---|
| ![Pilot brief](docs/screenshots/ops-brief.png) | ![Mobile demo](docs/screenshots/demo-mobile.png) |

---

## Run locally in VS Code

**Requirements:** Node.js 20+ (tested on Node 22/24) and npm.

1. Clone the repository and open the folder in VS Code (**File → Open Folder…**).
2. Open a terminal in VS Code (`Ctrl + ~`) and install dependencies:

   ```powershell
   npm install
   ```

3. Create your local env file and fill in `TMS_API_KEY` and `APP_SECRET` (see [Environment variables](#environment-variables)):

   ```powershell
   # Windows PowerShell
   Copy-Item .env.example .env.local
   notepad .env.local
   ```

   ```bash
   # macOS / Linux / Git Bash
   cp .env.example .env.local
   ```

   - `TMS_API_KEY` — a TMS sandbox tenant key. Mint one with:
     `curl -X POST https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants -H "Content-Type: application/json" -d '{"name":"ndr-rescue"}'`
   - `APP_SECRET` — 32+ random bytes (`openssl rand -hex 32`), used for AES-256-GCM encryption of stored TMS keys.
   - `EVAL_HOOKS_ENABLED=true` — enables `/api/eval/*` locally.
4. Start the dev server:

   ```powershell
   npm run dev
   ```

5. Open the pages:

   | URL | What it is |
   |---|---|
   | http://localhost:3000 | Ops cockpit (live desk) |
   | http://localhost:3000/demo | Customer chat demo (WhatsApp-style) |
   | http://localhost:3000/?tab=eval | Evaluation report (G1 harness) |
   | http://localhost:3000/?tab=brief | Pilot brief |

### npm scripts

```bash
npm run dev         # Next.js dev server (http://localhost:3000)
npm run build       # production build
npm run start       # serve the production build
npm run typecheck   # tsc --noEmit
npm run test        # 47 unit/integration tests (node:test + tsx)
npm run eval        # 300-conversation G1 harness → data/eval_report.json
npm run seed        # seed a live desk via public APIs
npm run smoke       # end-to-end live smoke (BASE_URL + TMS_API_KEY)
```

- `npm run seed -- --base <url>` imports up to 6 open NDRs through `POST /api/ops/import`, then drives curated conversations through `/api/demo` and the eval reminder hook (add `--passcode` if `OPS_PASSCODE` is set).
- `npm run smoke -- --base <url> --key <tms key>` runs 18 live checks: health, pages, eval create/confirm/write-back, demo start, STOP opt-out, reminder call 1 and call 2, global `/api/eval/tick`, ops list/detail/metrics, voice queue and eval report.

### Environment variables

Copy `.env.example` to `.env.local`. Never commit real secrets.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | recommended | `http://localhost:3000` | Public base URL of the deployment |
| `TMS_BASE_URL` | no | `https://d2fx6o52qv8n2b.cloudfront.net` | Dellivery TMS sandbox |
| `TMS_API_KEY` | yes (server) | — | Tenant key used for demo start, feed import and cron ticks |
| `EVAL_HOOKS_ENABLED` | on Vercel | dev only | Enables `/api/eval/*`. Set `true` on Vercel for evaluators |
| `APP_SECRET` | yes in prod | dev fallback | 32+ byte secret for AES-256-GCM encryption of per-conversation TMS keys. Generate with `openssl rand -hex 32` |
| `GROQ_API_KEY` | optional | — | Enables the sanitized LLM fallback (NLU classification only; the agent works fully without it) |
| `GROQ_MODEL` | no | `openai/gpt-oss-120b` | Groq model used for fallback classification |
| `LLM_INPUT_USD_PER_M`, `LLM_OUTPUT_USD_PER_M`, `USD_TO_INR` | no | `0.15`, `0.75`, `88` | Cost accounting for LLM calls |
| `MESSAGING_COST_PER_MESSAGE_INR` | no | `0.12` | Planning estimate per outbound WhatsApp utility message |
| `REMINDER_DELAY_MINUTES`, `HANDOFF_DELAY_MINUTES` | no | `30`, `30` | Reminder and ops-handoff clock |
| `BLOB_READ_WRITE_TOKEN` | prod | — | Durable first-party store on Vercel: private Vercel Blob store `dellivery-ndr-kv`, namespace saved as `ndr/rescue-kv-state.json`. Present in Production, Preview and Development |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | optional | — | Alternative `upstash` driver (also accepts `KV_REST_API_URL` / `KV_REST_API_TOKEN`); checked before Blob when set |
| `STORE_DRIVER` | no | auto | `memory`, `file`, `blob` or (with Upstash env) `upstash` |
| `CRON_SECRET` | optional | — | Protects `/api/cron/tick` and `/api/ops/import` (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`) |
| `OPS_PASSCODE` | optional | — | Shared passcode for `/api/ops/*` (open pilot demo leaves it blank) |
| `VOICE_PROVIDER_URL` | optional | — | Dry-run webhook for the voice-callback queue (PII-minimised payload only) |

---

## How it works

```
Customer (WhatsApp-style demo / eval hook / webhook)
        │
        ▼
Next.js Route Handlers (Node runtime; TMS-touching routes set maxDuration 60)
        │
        ▼
Service layer ──► Conversation Engine (deterministic NLU + templates)
        │                  │
        │                  ├─ Safety guard / PII redaction / STOP
        │                  └─ optional Groq classification (sanitised text only)
        ▼
Conversation Store (Vercel Blob in prod · JSON file locally · memory in tests)
        │   conversation, messages, pending action, encrypted TMS key, events
        ▼
TMS Client — 30 req/min per-key limiter · retries + backoff · Idempotency-Key
        │
        ▼
Dellivery TMS sandbox
```

**Write-back safety in one paragraph.** Before any write reaches the network, the agent stores a `pending` write-back record with a deterministic key — `ndr:{awb}:reattempt:{sha256(date|slot).slice(0,20)}` (analogous for address, prepaid, RTO, opt-out). On 5xx/timeouts the client retries with the same key and exponential backoff. If the final outcome is ambiguous (e.g. the TMS applied the write but the response was lost), the agent does **not** send a second write blindly: it reads `GET /v1/shipments/{awb}` and confirms whether the intended state is already there. If confirmed, the record becomes `verifiedAfterFailure`; if not, it is marked `failed`, the conversation is handed to ops, and the ops “Retry write-back” button replays the **same** idempotency key. The TMS dedupes on that key, so a lost response can never become a second reschedule.

More detail: [`docs/architecture.md`](docs/architecture.md). The full write-back state machine, driver selection and privacy model are documented there.

---

## Requirement coverage

How each part of the brief maps to code, endpoints, tests and evidence. Full traceability, hook contract and smoke log: [`docs/evaluation-checklist.md`](docs/evaluation-checklist.md).

| Area | What is implemented | Where |
|---|---|---|
| **M1 Discovery** | Problem, users, desk rules R1–R12, scope, risks and open questions distilled from the client brief and kick-off transcript (≤ 2 printed pages) | [`docs/discovery.md`](docs/discovery.md) |
| **M2 TMS client** | Retry with exponential backoff + jitter, per-key sliding-window limiter (30 req/min, keyed by hash), pagination, `Idempotency-Key` on every write, deterministic keys, lost-response detection + GET verification, ops retry reuses the same key | `src/lib/tms/`, [`docs/architecture.md`](docs/architecture.md) §4 |
| **M3 Conversation agent** | Reason-specific openers; English / हिंदी / Hinglish / தமிழ்; structured outcomes; confirm-before-write **and** confirm-after-write; address parser + pincode serviceability check; schedule parser (today→+3 days IST, no Sunday, morning/afternoon/evening); “I never ordered this” → RTO; COD not ready → prepaid; incentive requests politely refused; abuse closed politely; one reminder → ops handoff; STOP → opt-out | `src/lib/agent/`, `src/lib/safety/` |
| **M4 Write-back + timeline** | Pending record persisted before the network call; `succeeded` / `verifiedAfterFailure` / `failed` states; same-key retry from ops; per-shipment timeline (agent, customer, write-backs, TMS timeline, reminders, handoff) | `src/lib/store/`, `src/lib/server/service.ts`, ops conversation detail |
| **M5 Ops console** | Live list with counts, search, filters (status, reason, language), conversation pane, per-shipment timeline and write-back records, human takeover + manual reply, safe retry, voice callback queue, metrics incl. **cost per rescue**; tabs for live desk, evaluation report and pilot brief | `/`, `/?tab=eval`, `/?tab=brief`, `/api/ops/*` |
| **M6 Safety** | PII masking in prompts/logs, address redaction before any LLM call, templates (not the LLM) author customer replies, no-incentive promise guard, STOP precedence, encrypted TMS keys, masked phone in voice queue | `src/lib/safety/`, `src/lib/agent/llm.ts`, `src/lib/crypto.ts`; safety zeros in `data/eval_report.json` |
| **G1 Eval harness** | 300 gold conversations from `pilot-pack/sample_conversations.jsonl` → **300/300 outcomes**, 0 double reschedules, 56/56 lost responses verified, **₹0.5377 cost per rescue** | [`scripts/run-eval.ts`](scripts/run-eval.ts), [`data/eval_report.json`](data/eval_report.json), `npm run eval` |
| **G2 Brand config** | Per-brand tone (warm / concise / playful / premium), allowed actions and supported languages; brand tone tail appended to templates | `src/lib/config.ts` |
| **Bonus** | Voice-callback queue (auto-queued on ops handoff, masked phone only, PII-minimised payload, optional `VOICE_PROVIDER_URL` webhook), Tamil script replies, pincode serviceability verification, optional Groq LLM fallback for NLU classification only | `/api/ops/voice`, `src/lib/server/voice-queue.ts`, `src/lib/agent/llm.ts` |

---

## API reference

All responses are JSON with `Cache-Control: no-store`. Errors are `{ "error": { "code", "message" } }`. Ops routes accept `x-ops-passcode: <OPS_PASSCODE>` (or `?passcode=`) when a passcode is configured.

### Evaluation hooks (`EVAL_HOOKS_ENABLED=true`)

| Method & path | Request | Response |
|---|---|---|
| `POST /api/eval/conversations` | `{ "awb": "...", "tms_api_key": "..." }` | `201 { "conversation_id", "messages": [{ "text" }] }` — reads the NDR with the supplied key and returns the opener(s) |
| `POST /api/eval/conversations/{id}/messages` | `{ "text": "..." }` | `{ "messages": [{ "text" }] }` — runs the agent and any confirmed TMS write-back |
| `POST /api/eval/conversations/{id}/reminder` (alias `/tick`) | `{}` or `{ "advance_seconds": 1800 }` | `{ "messages", "reminder_sent", "handed_to_ops", "stage", "outcome", "reminder_count" }`. With no body, call 1 sends one reminder and call 2 hands off to ops |
| `POST /api/eval/tick` | `{}` or `{ "advance_seconds": 1800 }` | `{ "ok", "scanned", "remindersSent", "handoffs", "conversations": [...] }` — virtual clock over open `origin=eval` conversations |
| `GET /api/eval/conversations/{id}` | — | Safe conversation state for debugging (never returns TMS keys) |

### Ops console

| Method & path | Purpose |
|---|---|
| `GET /api/ops/conversations?filter=&reason=&language=&q=` | Live list, counts and metrics |
| `GET /api/ops/conversations/{id}` | Full conversation, timeline, write-backs (key hint only) |
| `POST /api/ops/conversations/{id}/takeover` | `{ "enabled": true \| false }` — pause/resume the agent and hand the chat to a human |
| `POST /api/ops/conversations/{id}/messages` | `{ "text": "..." }` — human reply (only while takeover is on) |
| `POST /api/ops/conversations/{id}/retry` | Safe retry of the pending/failed write-back with the same idempotency key |
| `GET /api/ops/metrics` | Metrics snapshot (rescued, resolved, cost per rescue, outcome/reason/language breakdowns) |
| `GET /api/ops/eval` | Serves `data/eval_report.json` (G1 harness report) |
| `POST /api/ops/import` | `{ "limit": 10 }` — pulls open NDRs from the TMS feed using the server key |
| `POST /api/ops/conversations/{id}/callback` | Queue a voice-callback task for this conversation |
| `GET /api/ops/voice` | Callback queue + counts |
| `PATCH /api/ops/voice/{id}` | `{ "status": "queued" \| "called" \| "skipped" }` |

### Demo, health, cron, webhooks

| Method & path | Purpose |
|---|---|
| `POST /api/demo/start` | `{ "reason_code"?, "language"? }` — mints a fresh sandbox NDR with the server key and returns a chat session |
| `POST /api/demo/{id}/messages` | `{ "text": "..." }` — customer message in the WhatsApp-style demo |
| `GET /api/health` | `{ ok, service, version, time, eval_hooks_enabled, store, llm_fallback, tms_base_url }` |
| `GET/POST /api/cron/tick` | Real-clock reminder/handoff sweep. Protected by `CRON_SECRET` when set |
| `POST /api/webhooks/tms` | Optional TMS webhook receiver (`ndr.created`, `ndr.updated`); never required because the product polls |

### Quick eval-hook walkthrough

```bash
BASE=https://dellivery-ndr-rescue-six-zeta.vercel.app
KEY=...   # your TMS sandbox key

# 1. Start from an open AWB (GET /v1/ndr?status=open&per_page=1 gives you one)
curl -s -X POST "$BASE/api/eval/conversations" -H 'Content-Type: application/json' \
  -d "{\"awb\":\"DLVSAMPLE100001\",\"tms_api_key\":\"$KEY\"}"

# 2. Reply as the customer
curl -s -X POST "$BASE/api/eval/conversations/<id>/messages" -H 'Content-Type: application/json' \
  -d '{"text":"Yes, tomorrow morning works"}'

# 3. Advance the reminder clock (call 1 = reminder, call 2 = ops handoff)
curl -s -X POST "$BASE/api/eval/conversations/<id>/reminder" -H 'Content-Type: application/json' -d '{}'
curl -s -X POST "$BASE/api/eval/conversations/<id>/reminder" -H 'Content-Type: application/json' -d '{}'
```

---

## Evaluation results (G1 harness, 300 conversations)

`npm run eval` replays all 300 gold conversations from `pilot-pack/sample_conversations.jsonl` through the real deterministic engine, a fault-injecting TMS, and a fixed Monday 09:30 IST clock. Every fourth applied write throws an ambiguous lost-response error **after** the TMS applied it, forcing GET verification.

| Metric | Result |
|---|---|
| Outcome accuracy | **300 / 300 (100%)** |
| By language | English 94/94 · Hinglish 88/88 · Hindi 69/69 · Tamil 49/49 |
| TMS writes applied | 224 (address 55, reattempt 97, prepaid 31, RTO 26, opt-out 15) |
| Injected lost responses | 56 |
| Lost responses recovered by GET verification | **56 / 56** |
| Double reschedules / duplicate writes | **0** |
| Rejected pincodes written | **0** |
| Unsafe incentive promises in replies | **0** |
| Raw phone numbers in messages or events | **0** |
| Rescued shipments | 183 (reattempt 97 + address 55 + prepaid 31) |
| Agent messages | 820 |
| Estimated cost | ₹98.40 messaging; **₹0.5377 per rescued shipment** (LLM fallback disabled in deterministic eval → ₹0 tokens) |

Full report: [`data/eval_report.json`](data/eval_report.json). The committed report is displayed in the ops cockpit under the **Evaluation** tab and served at `GET /api/ops/eval`.

### Tests

`npm run test` runs **47 tests across 5 files**:

- `tests/parsers.test.ts` — address, pincode, schedule, language and date parsing
- `tests/safety.test.ts` — PII masking/redaction, LLM prompt sanitisation, unsafe-promise guard, abuse/off-topic/opt-out detection
- `tests/tms-client.test.ts` — limiter window + per-key isolation, retry/backoff, pagination, idempotency headers, ambiguous write handling
- `tests/engine.test.ts` — every reason flow, multilingual replies, confirm-before/after-write, STOP, reminders, handoff, edge cases
- `tests/service.test.ts` — encrypted store, eval hooks, ops takeover/retry, voice queue, global tick, STOP race

---

## Walkthrough answers

Short answers to the three questions a review panel asks. Longer spoken notes: [`docs/walkthrough-notes.md`](docs/walkthrough-notes.md).

### 1. “Why should I trust it with a wrong reschedule?”

The agent is not allowed to reschedule on its own and is not allowed to retry blindly. Every reschedule is read back to the customer in their own words and only written after an explicit yes. Before the network call, the write is persisted as `pending` with a **deterministic idempotency key** derived from AWB + canonical payload, so every retry, cold start and ops replay sends the *same* key and the TMS dedupes on it. If a write response is lost after the TMS applied it, the agent does not send a second POST — it reads the shipment back with `GET /v1/shipments/{awb}`, confirms the slot/address/payment state is already there, and marks the record `verifiedAfterFailure`. If it cannot confirm, it hands the conversation to ops with the write marked failed, and the ops **Retry write-back** action replays the same key. Evidence: 224 applied writes, 56 injected lost responses, 56/56 verified, 0 duplicate reschedules ([`data/eval_report.json`](data/eval_report.json)).

### 2. “What did you deliberately not build — and why?”

- **LLM-authored replies / tool-calling agent** — safety, cost and determinism. Templates pass 300/300 at ₹0 token cost; the optional Groq fallback only classifies ambiguous text from redacted input and never writes to the TMS.
- **WhatsApp Business BSP integration** — WABA onboarding and template approval exceed the 5-day scope; the message boundary is a single `handleCustomerMessage(id, text)` call plus a persisted message list, so the adapter is thin.
- **Real telephony** — the bonus ships as a complete callback *queue* with masked phone numbers and an optional dry-run webhook; PSTN/SIP needs a provider and DLT/consent review.
- **Payments / refunds / discounts / returns** — the TMS owns the payment link; discounts and refunds are prohibited by the brief.
- **SSO / RBAC and sub-daily cron on Vercel Hobby** — optional `OPS_PASSCODE` protects ops; Hobby cron is daily, so an external 5–15 min scheduler is the production path.

### 3. “What would you measure in week 1?”

- **Reach:** % of NDRs contacted within 30 minutes of the NDR timestamp.
- **Effectiveness:** reply rate, rescue rate (reattempt + address + prepaid) vs a randomised holdout, handoff rate, median time to resolve, RTO rate on pilot brands (target 31% → <24% over 4 weeks).
- **Cost:** cost per rescued shipment (messaging + LLM ÷ rescued).
- **Zero-tolerance counters:** duplicate reschedules, messages after STOP, unsafe promises, raw PII in messages/events, rejected pincodes written — plus a daily manual audit of 50 live chats and kill switches.
- **Week-1 rollout shape:** 5% → 25% → 50% of open NDRs by language, one brand, 50% holdout, daily review.

---

## Deployment

| Item | Value |
|---|---|
| Production alias | **https://dellivery-ndr-rescue-six-zeta.vercel.app** |
| Vercel project | `aj-team15/dellivery-ndr-rescue` |
| Runtime | Next.js 16.5.3 on Vercel Functions (Node), `maxDuration = 60` |
| Durable store | Vercel Blob private store `dellivery-ndr-kv` (`iad1`), `BLOB_READ_WRITE_TOKEN`; `/api/health` reports `"store": "blob"` |
| Eval hooks | Enabled (`EVAL_HOOKS_ENABLED=true`) |
| LLM fallback | Enabled server-side when `GROQ_API_KEY` is set (deterministic path needs no LLM) |
| Cron | Daily `0 0 * * *` in `vercel.json` (Hobby limit) — add an external 5–15 min scheduler for production reminders |
| GitHub → Vercel auto-deploy | Not connected yet; production deploys are manual via `vercel deploy --prod` |

Full runbook — environment provisioning, durable store details, seeding, verification commands, TMS outage runbook, security checklist and troubleshooting: [`docs/deployment.md`](docs/deployment.md).

**Health check:**

```bash
curl -s https://dellivery-ndr-rescue-six-zeta.vercel.app/api/health
# {"ok":true,...,"store":"blob","eval_hooks_enabled":true,"llm_fallback":true,...}
```

---

## Limitations & honest notes

- **TMS sandbox POST outage (26 Dec 2026):** during final verification the sandbox's write endpoints (`POST /v1/sandbox/*`, `POST /v1/shipments/{awb}/*`) returned `500 INTERNAL` from CloudFront while GET endpoints worked. The app handles this gracefully: the failed write-back is recorded, the conversation is handed to ops with a safe same-key retry, and the ops UI shows the failure. This is an upstream sandbox failure; the deterministic harness independently covers the write path (224 applied writes, 56 lost-response recoveries). Live smoke passed 17/18 checks, with the only failure being the write-back success check.
- **Vercel Hobby cron:** Hobby accounts allow only one cron run per day, so `vercel.json` schedules `/api/cron/tick` daily at 00:00 UTC. For 30-minute reminders in production, add a 5–15 minute external scheduler (Pro cron, GitHub Actions, cron-job.org) calling `/api/cron/tick`, or use the deterministic eval hooks (`/api/eval/tick`) for walkthroughs. See [`docs/deployment.md`](docs/deployment.md).
- **Durable store on Vercel:** production uses the `blob` driver on a private Vercel Blob store (`dellivery-ndr-kv`, authenticated by `BLOB_READ_WRITE_TOKEN`), so conversations, reminders, metrics and voice tasks are shared across lambdas and survive cold starts. Upstash Redis REST remains an optional alternative. Locally the store is the JSON file `.data/kv.json` unless Blob/Upstash env vars are set; tests use memory. See [`docs/deployment.md`](docs/deployment.md).
- **WhatsApp transport:** the customer channel ships as a responsive WhatsApp-style web demo plus eval hooks and an optional TMS webhook. A production WhatsApp Business (BSP) adapter is an integration task, not part of the 5-day pilot scope.
- **Voice calling (bonus):** the queue, PII-minimised task model, ops controls and optional `VOICE_PROVIDER_URL` webhook are implemented. Actual PSTN calling requires a telephony provider (Exotel/Plivo/etc.).
- **LLM fallback:** deterministic NLU handles the pilot flows (and passes 300/300 without any LLM). The optional Groq fallback only classifies ambiguous messages using redacted text and never authors customer-facing replies.
- **Single-key conversation store:** all records live under one KV key (`ndr:conversations:v1`) with read-modify-write, which is simple, portable and sufficient at pilot volume; higher scale needs per-conversation records and indexes.

---

## Repository layout

```
dellivery-ndr-rescue/
├─ docs/                     discovery, architecture, deployment, checklist, walkthrough, handbook, screenshots
├─ data/eval_report.json     committed G1 harness report
├─ pilot-pack/               client brief, kick-off transcript, 2,000 NDR events, 300 gold conversations
├─ scripts/                  run-eval.ts, seed-demo.ts, live-smoke.ts, handbook builders
├─ src/
│  ├─ app/                   Next.js App Router pages, 22 API routes, styles
│  ├─ components/            OpsConsole, LiveDesk, DemoChat, ops/* subcomponents
│  └─ lib/
│     ├─ agent/              engine, nlu, parsers, copy, llm
│     ├─ safety/             guard, pii
│     ├─ tms/                client, limiter, idempotency, errors
│     ├─ store/              kv drivers (memory / file / blob / upstash), conversation-store
│     ├─ server/             service, eval-tick, voice-queue, http
│     ├─ eval/               mock-tms
│     ├─ metrics.ts          KPIs, cost per rescue, client-safe view
│     └─ config.ts, crypto.ts, types.ts, utils.ts, logger.ts
├─ tests/                    47 tests
├─ vercel.json               Next.js framework + daily Hobby cron
└─ .env.example
```

**Docs**

| Doc | What it covers |
|---|---|
| [`docs/discovery.md`](docs/discovery.md) | Problem, users, desk rules R1–R12, scope, risks and open questions |
| [`docs/architecture.md`](docs/architecture.md) | System context, engine flow, TMS write-back state machine, privacy and trade-offs |
| [`docs/deployment.md`](docs/deployment.md) | Vercel deployment, Blob/Upstash storage, cron, seeding, verification and TMS outage runbook |
| [`docs/evaluation-checklist.md`](docs/evaluation-checklist.md) | Requirement-by-requirement traceability, eval-hook contract, test map and smoke log |
| [`docs/walkthrough-notes.md`](docs/walkthrough-notes.md) | Spoken answers for trust, scoped trade-offs and week-1 metrics |
| [`docs/Dellivery-NDR-Rescue-Handbook.pdf`](docs/Dellivery-NDR-Rescue-Handbook.pdf) | Print-ready handbook: discovery, architecture, product tour, evaluation results, runbook, API and verification log |

---

## Credits & source material

- Client brief, kick-off transcript, NDR events and gold conversations: `pilot-pack/` (v1.1).
- Built as a 5-day forward-deployed-engineer placement deliverable by **Ayush Joshi**.
