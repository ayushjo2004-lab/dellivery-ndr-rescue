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

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [API reference](#api-reference)
- [Evaluation results (G1 harness, 300 conversations)](#evaluation-results-g1-harness-300-conversations)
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

The interface runs on one neutral token system (`src/app/(ops)/globals.css`) that switches between light (`#fafafa`) and dark (`#0a0a0a`) with `prefers-color-scheme`, with dark "feature" cards for emphasis. The Live Desk opens on an Aceternity-style parallax hero — adapted from [Parallax Hero Images](https://ui.aceternity.com/components/parallax-hero-images) and rendered with the product's own copy and actions, built with Tailwind CSS v4 and `motion/react`.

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
Conversation Store (Neon Postgres in prod · JSON file locally · memory in tests)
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

### Quick eval-hook example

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

Full report: [`data/eval_report.json`](data/eval_report.json). The committed report is displayed in the ops cockpit under the **Eval Report** tab and served at `GET /api/ops/eval`.

### Tests

`npm run test` runs **47 tests across 5 files**:

- `tests/parsers.test.ts` — address, pincode, schedule, language and date parsing
- `tests/safety.test.ts` — PII masking/redaction, LLM prompt sanitisation, unsafe-promise guard, abuse/off-topic/opt-out detection
- `tests/tms-client.test.ts` — limiter window + per-key isolation, retry/backoff, pagination, idempotency headers, ambiguous write handling
- `tests/engine.test.ts` — every reason flow, multilingual replies, confirm-before/after-write, STOP, reminders, handoff, edge cases
- `tests/service.test.ts` — encrypted store, eval hooks, ops takeover/retry, voice queue, global tick, STOP race

---

## Deployment

| Item | Value |
|---|---|
| Production alias | **https://dellivery-ndr-rescue-six-zeta.vercel.app** |
| Vercel project | `aj-team15/dellivery-ndr-rescue` |
| Runtime | Next.js 16.5.3 on Vercel Functions (Node), `maxDuration = 60` |
| Durable store | Neon Postgres via Vercel Marketplace (`dellivery-ndr-db`), `@neondatabase/serverless`; `/api/health` reports `"store": "postgres"` |
| Eval hooks | Enabled (`EVAL_HOOKS_ENABLED=true`) |
| LLM fallback | Enabled server-side when `GROQ_API_KEY` is set (deterministic path needs no LLM) |
| Cron | Daily `0 0 * * *` in `vercel.json` (Hobby limit) — add an external 5–15 min scheduler for production reminders |
| GitHub → Vercel auto-deploy | Not connected yet; production deploys are manual via `vercel deploy --prod` |

Full runbook — environment provisioning, durable store details, seeding, verification commands, TMS outage runbook, security checklist and troubleshooting: [`docs/deployment.md`](docs/deployment.md).

**Health check:**

```bash
curl -s https://dellivery-ndr-rescue-six-zeta.vercel.app/api/health
# {"ok":true,...,"store":"postgres","eval_hooks_enabled":true,"llm_fallback":true,...}
```

---

## Limitations & honest notes

- **TMS sandbox POST outage (26 Dec 2026, recovered 29 Dec 2026):** during final verification on 26 Dec the sandbox's write endpoints (`POST /v1/sandbox/*`, `POST /v1/shipments/{awb}/*`) returned `500 INTERNAL` from CloudFront while GET endpoints worked. The app handled this gracefully: the failed write-back was recorded, the conversation was handed to ops with a safe same-key retry, and the ops UI showed the failure. By 29 Dec the sandbox had recovered; production live smoke passed **18/18 checks** including a confirmed, idempotent TMS write-back. The deterministic harness independently covers the write path (224 applied writes, 56 lost-response recoveries).
- **Vercel Hobby cron:** Hobby accounts allow only one cron run per day, so `vercel.json` schedules `/api/cron/tick` daily at 00:00 UTC. For 30-minute reminders in production, add a 5–15 minute external scheduler (Pro cron, GitHub Actions, cron-job.org) calling `/api/cron/tick`, or use the deterministic eval hooks (`/api/eval/tick`) for testing. See [`docs/deployment.md`](docs/deployment.md).
- **Durable store on Vercel:** production uses the `postgres` driver on a Neon Postgres database (`dellivery-ndr-db`, provisioned through the Vercel Marketplace and connected via `DATABASE_URL`/`POSTGRES_URL`), so conversations, reminders, metrics and voice tasks are shared across lambdas and survive cold starts. KV entries live in tables `ndr_kv` and `ndr_kv_set`. The original Vercel Blob store (`dellivery-ndr-kv`) was suspended after its quota was exhausted and is retained only as an optional fallback driver; Upstash Redis REST is also supported when configured. Locally the store is the JSON file `.data/kv.json` unless a store env var is set (use `STORE_DRIVER=file` to keep local demos off the production database); tests use memory. See [`docs/deployment.md`](docs/deployment.md).
- **WhatsApp transport:** the customer channel ships as a responsive WhatsApp-style web demo plus eval hooks and an optional TMS webhook. A production WhatsApp Business (BSP) adapter is an integration task, not part of the 5-day pilot scope.
- **Voice calling (bonus):** the queue, PII-minimised task model, ops controls and optional `VOICE_PROVIDER_URL` webhook are implemented. Actual PSTN calling requires a telephony provider (Exotel/Plivo/etc.).
- **LLM fallback:** deterministic NLU handles the pilot flows (and passes 300/300 without any LLM). The optional Groq fallback only classifies ambiguous messages using redacted text and never authors customer-facing replies.
- **Single-key conversation store:** all records live under one KV key (`ndr:conversations:v1`) with read-modify-write, which is simple, portable and sufficient at pilot volume; higher scale needs per-conversation records and indexes.

---

## Repository layout

```
dellivery-ndr-rescue/
├─ docs/                     discovery, architecture, deployment, handbook, screenshots
├─ data/eval_report.json     committed G1 harness report
├─ pilot-pack/               client brief, kick-off transcript, 2,000 NDR events, 300 gold conversations
├─ scripts/                  run-eval.ts, seed-demo.ts, live-smoke.ts, handbook builders
├─ src/
│  ├─ app/                   Next.js App Router pages, 22 API routes, styles
│  ├─ components/            OpsConsole, LiveDesk, DemoChat, ops/* and ui/parallax-hero-images
│  └─ lib/
│     ├─ agent/              engine, nlu, parsers, copy, llm
│     ├─ safety/             guard, pii
│     ├─ tms/                client, limiter, idempotency, errors
│     ├─ store/              kv drivers (memory / file / upstash / postgres / blob), conversation-store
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
| [`docs/deployment.md`](docs/deployment.md) | Vercel deployment, Neon Postgres/Upstash storage, cron, seeding, verification and TMS outage runbook |
| [`docs/Dellivery-NDR-Rescue-Handbook.pdf`](docs/Dellivery-NDR-Rescue-Handbook.pdf) | Print-ready handbook: discovery, architecture, product tour, evaluation results, runbook, API and verification log |

---

## Credits & source material

- Client brief, kick-off transcript, NDR events and gold conversations: `pilot-pack/` (v1.1).
- Built as a 5-day forward-deployed-engineer placement deliverable by **Ayush Joshi**.
