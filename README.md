# Dellivery NDR Rescue

**An AI NDR desk that reaches every failed-delivery customer in under 30 minutes — in their language, on chat — fixes what can be fixed, writes the outcome back to the TMS without ever double-booking a courier, and hands the rest to a human ops team that can see and take over everything.**

Built for the Dellivery 5-day FDE placement brief (India AI Open, Round 2).

| | |
|---|---|
| **Live app** | https://dellivery-ndr-rescue-six-zeta.vercel.app |
| **GitHub (public)** | https://github.com/ayushjo2004-lab/dellivery-ndr-rescue |
| **Ops cockpit** | https://dellivery-ndr-rescue-six-zeta.vercel.app/ |
| **Customer demo** | https://dellivery-ndr-rescue-six-zeta.vercel.app/demo |
| **Handbook (PDF)** | [`docs/Dellivery-NDR-Rescue-Handbook.pdf`](docs/Dellivery-NDR-Rescue-Handbook.pdf) |
| **Discovery doc** | [`docs/discovery.md`](docs/discovery.md) |
| **Architecture** | [`docs/architecture.md`](docs/architecture.md) |
| **Evaluation checklist** | [`docs/evaluation-checklist.md`](docs/evaluation-checklist.md) |
| **Walkthrough answers** | [`docs/walkthrough-notes.md`](docs/walkthrough-notes.md) |
| **Deployment runbook** | [`docs/deployment.md`](docs/deployment.md) |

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

### Feature map

| Area | What is implemented |
|---|---|
| **M1 Discovery** | [`docs/discovery.md`](docs/discovery.md) — distilled from the client brief and kick-off transcript (≤ 2 printed pages) |
| **M2 TMS client** | Retry with exponential backoff + jitter, per-key sliding-window limiter (30 req/min, keyed by hash), pagination, `Idempotency-Key` on every write, deterministic keys, lost-response detection + GET verification, ops retry reuses the same key |
| **M3 Conversation agent** | Reason-specific openers; English / हिंदी / Hinglish / தமிழ்; structured outcomes; confirm-before-write **and** confirm-after-write; address parser + pincode serviceability check; schedule parser (today→+3 days IST, no Sunday, morning/afternoon/evening); “I never ordered this” → RTO; COD not ready → prepaid; incentive requests politely refused; abuse closed politely; one reminder → ops handoff; STOP → opt-out |
| **M4 Write-back + timeline** | Pending record persisted before the network call; succeeded / verified-after-lost-response / failed states; same-key retry from ops; per-shipment timeline (agent, customer, write-backs, TMS timeline, reminders, handoff) |
| **M5 Ops console** | Live list with counts, search, filters (status, reason, language), conversation pane, per-shipment timeline and write-back records, human takeover + manual reply, safe retry, voice callback queue, metrics incl. **cost per rescue**; tabs for live desk, evaluation report and pilot brief |
| **M6 Safety** | PII masking in prompts/logs, address redaction before any LLM call, templates (not the LLM) author customer replies, no-incentive promise guard, STOP precedence, encrypted TMS keys, masked phone in voice queue |
| **G1 Eval harness** | 300 gold conversations from `pilot-pack/sample_conversations.jsonl` → **300/300 outcomes**, 0 double reschedules, 56/56 lost responses verified, **₹0.5377 cost per rescue** (messaging estimate) → [`data/eval_report.json`](data/eval_report.json) |
| **G2 Brand config** | Per-brand tone (warm / concise / playful / premium), allowed actions and supported languages in `src/lib/config.ts`; brand tone tail is appended to templates |
| **Bonus** | Voice-callback queue (auto-queued on ops handoff, masked phone only, PII-minimised, optional webhook dry-run), Tamil script replies, pincode serviceability verification, Groq LLM fallback for NLU classification only |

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

## Quick start (local)

Requirements: **Node.js 20+** (tested on Node 22/24), npm.

```bash
git clone https://github.com/ayushjo2004-lab/dellivery-ndr-rescue.git
cd dellivery-ndr-rescue
npm install
cp .env.example .env.local        # Windows: copy .env.example .env.local
# fill TMS_API_KEY and APP_SECRET (see the environment table below)
npm run dev                       # http://localhost:3000
```

Open `http://localhost:3000` for the ops cockpit, `http://localhost:3000/demo` for the customer chat, `http://localhost:3000/?tab=eval` for the committed eval report, and `http://localhost:3000/?tab=brief` for the pilot brief.

```bash
npm run test        # 47 unit/integration tests (node:test + tsx)
npm run typecheck   # tsc --noEmit
npm run eval        # 300-conversation G1 harness → data/eval_report.json
npm run build       # production build
npm run start       # serve the production build
npm run seed        # seed the live desk via the public demo API
npm run smoke       # end-to-end live smoke (17/18 checks with the TMS sandbox write outage)
```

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

More detail: [`docs/architecture.md`](docs/architecture.md).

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

Full report: [`data/eval_report.json`](data/eval_report.json). The committed report is displayed in the ops cockpit under the **Evaluation** tab.

### Tests

`npm run test` runs 47 tests across 5 files:

- `tests/parsers.test.ts` — address, pincode, schedule, language and date parsing
- `tests/safety.test.ts` — PII masking/redaction, LLM prompt sanitisation, unsafe-promise guard, abuse/off-topic/opt-out detection
- `tests/tms-client.test.ts` — limiter window + per-key isolation, retry/backoff, pagination, idempotency headers, ambiguous write handling
- `tests/engine.test.ts` — every reason flow, multilingual replies, confirm-before/after-write, STOP, reminders, handoff, edge cases
- `tests/service.test.ts` — encrypted store, eval hooks, ops takeover/retry, voice queue, global tick, STOP race

---

## Limitations & honest notes

- **TMS sandbox POST outage (26 Dec 2026):** during final verification the sandbox's write endpoints (`POST /v1/sandbox/*`, `POST /v1/shipments/{awb}/*`) returned `500 INTERNAL` from CloudFront while GET endpoints worked. The app handles this gracefully: the failed write-back is recorded, the conversation is handed to ops with a safe same-key retry, and the ops UI shows the failure. Fixed before go-live; the deterministic harness covers the write path (224 applied writes, 56 lost-response recoveries).
- **Vercel Hobby cron:** Hobby accounts allow only one cron run per day, so `vercel.json` schedules `/api/cron/tick` daily at 00:00 UTC. For 30-minute reminders in production, add a 5–15 minute external scheduler (Pro cron, GitHub Actions, cron-job.org) calling `/api/cron/tick`, or use the deterministic eval hooks (`/api/eval/tick`) for walkthroughs. See [`docs/deployment.md`](docs/deployment.md).
- **Durable store on Vercel:** production uses the `blob` driver on a private Vercel Blob store (`dellivery-ndr-kv`, authenticated by `BLOB_READ_WRITE_TOKEN`), so conversations, reminders, metrics and voice tasks are shared across lambdas and survive cold starts. Upstash Redis REST remains an optional alternative. Locally the store is the JSON file `.data/kv.json` unless Blob/Upstash env vars are set; tests use memory. See [`docs/deployment.md`](docs/deployment.md).
- **WhatsApp transport:** the customer channel ships as a responsive WhatsApp-style web demo plus eval hooks and an optional TMS webhook. A production WhatsApp Business (BSP) adapter is an integration task, not part of the 5-day pilot scope.
- **Voice calling (bonus):** the queue, PII-minimised task model, ops controls and optional `VOICE_PROVIDER_URL` webhook are implemented. Actual PSTN calling requires a telephony provider (Exotel/Plivo/etc.).
- **LLM fallback:** deterministic NLU handles the pilot flows (and passes 300/300 without any LLM). The optional Groq fallback only classifies ambiguous messages using redacted text and never authors customer-facing replies.

---

## Repository layout

```
dellivery-ndr-rescue/
├─ docs/                     discovery, architecture, checklist, walkthrough, deployment, handbook, screenshots
├─ data/eval_report.json     committed G1 harness report
├─ pilot-pack/               client brief, kick-off transcript, 2,000 NDR events, 300 gold conversations
├─ scripts/                  run-eval.ts, seed-demo.ts, live-smoke.ts
├─ src/
│  ├─ app/                   Next.js App Router pages, 22 API routes, styles
│  ├─ components/            OpsConsole, LiveDesk, DemoChat, ops/* subcomponents
│  └─ lib/
│     ├─ agent/              engine, nlu, parsers, copy, llm
│     ├─ safety/             guard, pii
│     ├─ tms/                client, limiter, idempotency, errors
│     ├─ store/              kv drivers, conversation-store
│     ├─ server/             service, eval-tick, voice-queue, http
│     ├─ eval/               mock-tms
│     ├─ metrics.ts          KPIs, cost per rescue, client-safe view
│     └─ config.ts, crypto.ts, types.ts, utils.ts, logger.ts
├─ tests/                    47 tests
├─ vercel.json               Next.js framework + daily Hobby cron
└─ .env.example
```

## Credits & source material

- Client brief, kick-off transcript, NDR events and gold conversations: `pilot-pack/` (v1.1).
- Built as a 5-day forward-deployed-engineer placement deliverable by **Ayush Joshi**.
