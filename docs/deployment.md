# Deployment & operations runbook

## 1. Current deployment state

| Item | Value |
|---|---|
| Vercel team / project | `aj-team15` / `dellivery-ndr-rescue` (`prj_MiHFSlJGu6PeFiIZ4hIeimnO4i7L`) |
| Production alias | **https://dellivery-ndr-rescue-six-zeta.vercel.app** |
| Vercel CLI auth | `ayushjo2004-3086` (logged in via device flow) |
| GitHub repo | https://github.com/ayushjo2004-lab/dellivery-ndr-rescue (public, `main`) |
| Runtime | Next.js 16.5.3 on Vercel Functions (Node), `maxDuration = 60` |
| Store driver | **`blob`** — private Vercel Blob store `dellivery-ndr-kv` (iad1), durable across lambdas and cold starts (see §4) |
| Eval hooks | Enabled (`EVAL_HOOKS_ENABLED=true`) |
| LLM fallback | Enabled server-side if `GROQ_API_KEY` is set (deterministic path works without it) |
| Cron | Daily 00:00 UTC in `vercel.json` due to Hobby plan limit (see §6) |
| GitHub auto-deploy | Not connected — needs a GitHub Login Connection on the Vercel account (see §5) |
| TMS sandbox | GETs work; POSTs returned `500 INTERNAL` during final verification (see §9) |

Verify at any time:

```bash
curl -s https://dellivery-ndr-rescue-six-zeta.vercel.app/api/health
# {"ok":true,...,"store":"blob","eval_hooks_enabled":true,...}
```

## 2. Local setup

Requirements: Node.js 20+ (tested on Node 22/24) and npm.

```bash
git clone https://github.com/ayushjo2004-lab/dellivery-ndr-rescue.git
cd dellivery-ndr-rescue
npm install
cp .env.example .env.local
```

Minimum `.env.local` for a full local demo:

```dotenv
TMS_BASE_URL=https://d2fx6o52qv8n2b.cloudfront.net
TMS_API_KEY=<sandbox tenant key>      # POST /v1/sandbox/tenants {"name":"ndr-rescue"}
APP_SECRET=<openssl rand -hex 32>     # encrypts per-conversation TMS keys
EVAL_HOOKS_ENABLED=true
# optional
GROQ_API_KEY=<groq key>               # sanitised NLU fallback only
NEXT_PUBLIC_APP_URL=http://localhost:3000
MESSAGING_COST_PER_MESSAGE_INR=0.12
REMINDER_DELAY_MINUTES=30
HANDOFF_DELAY_MINUTES=30
```

Run:

```bash
npm run dev                 # http://localhost:3000 (ops desk), /demo, /?tab=eval, /?tab=brief
# or production locally
npm run build && npm run start
```

On Vercel the driver uses the private Blob store (`BLOB_READ_WRITE_TOKEN`); Upstash REST is an optional alternative. Locally runs use the JSON file store at `.data/kv.json` (`STORE_DRIVER=file`) unless Blob/Upstash env vars are present in `.env.local`. Unit tests force `STORE_DRIVER=memory`.

### Environment variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `TMS_BASE_URL` | no | `https://d2fx6o52qv8n2b.cloudfront.net` | TMS sandbox base URL |
| `TMS_API_KEY` | yes (server) | — | Used for demo start (`POST /v1/sandbox/ndr`), feed import, cron; sent as `Authorization: Bearer` |
| `EVAL_HOOKS_ENABLED` | on Vercel | dev only | Must be `true` on Vercel for `/api/eval/*` |
| `APP_SECRET` | yes in prod | insecure dev fallback | 32+ random bytes; `SHA-256(APP_SECRET)` is the AES-256-GCM key for per-conversation TMS keys. Rotating it invalidates stored conversation keys (re-import/re-create) |
| `GROQ_API_KEY` | optional | — | Enables LLM classification fallback |
| `GROQ_MODEL` | no | `openai/gpt-oss-120b` | Groq model |
| `LLM_INPUT_USD_PER_M`, `LLM_OUTPUT_USD_PER_M`, `USD_TO_INR` | no | `0.15`, `0.75`, `88` | Cost accounting |
| `MESSAGING_COST_PER_MESSAGE_INR` | no | `0.12` | Planning estimate per outbound agent/human message |
| `REMINDER_DELAY_MINUTES`, `HANDOFF_DELAY_MINUTES` | no | `30`, `30` | Reminder and handoff delays |
| `BLOB_READ_WRITE_TOKEN` | prod | — | Enables the `blob` driver: the KV namespace is stored in private Vercel Blob store `dellivery-ndr-kv` as `ndr/rescue-kv-state.json`. Present in Production, Preview and Development |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | optional | — | Alternative `upstash` driver (checked when set, before Blob). Aliases `KV_REST_API_URL`, `KV_REST_API_TOKEN` also work |
| `STORE_DRIVER` | no | auto | `memory`, `file`, `blob`, or with Upstash env `upstash` |
| `CRON_SECRET` | optional | — | If set, `/api/cron/tick` requires `Authorization: Bearer <secret>` (or `x-cron-secret` / `?secret=`); `/api/ops/import` accepts it as an alternative to ops passcode |
| `OPS_PASSCODE` | optional | — | If set, `/api/ops/*` requires `x-ops-passcode` or `?passcode=`. Blank = open pilot demo |
| `VOICE_PROVIDER_URL` | optional | — | Dry-run webhook for voice callback tasks (masked phone only) |
| `TMS_TIMEOUT_MS`, `TMS_MAX_ATTEMPTS`, `TMS_RATE_LIMIT_PER_MINUTE` | no | `7000`, `8`/`7` client attempts, `30` | TMS client tuning |

## 3. Vercel deployment (already provisioned)

The project is linked locally (`.vercel/project.json`, gitignored) and all production/preview/development env vars are set:

`TMS_BASE_URL`, `TMS_API_KEY`, `EVAL_HOOKS_ENABLED`, `GROQ_API_KEY`, `GROQ_MODEL`, `APP_SECRET`, `REMINDER_DELAY_MINUTES`, `HANDOFF_DELAY_MINUTES`, `MESSAGING_COST_PER_MESSAGE_INR`, `NEXT_PUBLIC_APP_URL` (`https://dellivery-ndr-rescue-six-zeta.vercel.app`).

Redeploy after any change:

```bash
vercel deploy --prod --yes
# or, with the linked project: npm run build && vercel --prod
```

Set/update an env var:

```bash
vercel env set NAME=value -e production -e preview -e development --force
# or: vercel env add NAME production --force
```

`NEXT_PUBLIC_*` values are inlined at build time — redeploy after changing them.

### Setting the project up from scratch (reproducible)

```bash
npm i -g vercel@latest
vercel login                                   # or vercel signup
vercel link --yes --project dellivery-ndr-rescue --scope <team>
# add env vars (vercel env set --file values.env -e production -e preview -e development --force)
vercel deploy --prod --yes
```

> First attempt in this project failed with: *“Hobby accounts are limited to daily cron jobs. This cron expression (`*/15 * * * *`) would run more than once per day.”* `vercel.json` now uses `0 0 * * *` so Hobby accepts the build.

## 4. Durable store — Vercel Blob (attached and verified)

**Why:** Vercel Functions have ephemeral filesystems and run as multiple lambdas. Without a shared store, cold starts or parallel lambdas can lose or split state. Production therefore uses the first-party **Vercel Blob** driver.

**Current status:** the private Blob store `dellivery-ndr-kv` (region `iad1`, id `store_a0vJsEBi5HZAX0sC`) is attached to the project, and `BLOB_READ_WRITE_TOKEN` is present in Production, Preview and Development. `GET /api/health` reports `"store":"blob"`. No Marketplace terms acceptance is pending.

**How the driver works (`src/lib/store/kv.ts` → `BlobKvDriver`, `@vercel/blob` 3.0.1):**

- The whole KV namespace lives in one private blob, `ndr/rescue-kv-state.json` (`{ strings, sets }`). Reads use `get(..., { access: 'private', useCache: false })`; a missing state blob is treated as empty state.
- Writes run inside a read-modify-write loop (up to 8 attempts) and use an unconditional `put(..., { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' })`. There is no ETag precondition: an earlier `ifMatch` approach failed in production with `Vercel Blob: Precondition failed: ETag mismatch.`
- Driver selection order: `STORE_DRIVER=memory` → Upstash REST env (`UPSTASH_REDIS_REST_*` / `KV_REST_API_*`) → `BLOB_READ_WRITE_TOKEN` → warm-lambda memory fallback on Vercel → local `.data/kv.json`. Unit tests force memory.
- Verified live: conversations, messages, pending writes, reminders, ops list/detail/metrics, voice tasks and STOP flags persist and are shared across lambdas. The live smoke run writes, ticks and reads state back across separate requests; 17/18 checks pass, with the only failure being the upstream TMS POST write.

**Optional alternative — Upstash Redis REST:** set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`); the driver switches to `upstash` automatically on the next deploy, before Blob is considered.

**Check:**

```bash
curl -s https://dellivery-ndr-rescue-six-zeta.vercel.app/api/health
# → "store":"blob"
vercel env ls | Select-String -Pattern 'BLOB|UPSTASH'
```

## 5. GitHub auto-deploy (action needed)

The local repo pushes to `https://github.com/ayushjo2004-lab/dellivery-ndr-rescue` (public, branch `main`). Vercel CLI deployment works independently of GitHub. To make every push auto-deploy:

1. Add a GitHub login connection to the Vercel account: open **https://vercel.com/account/settings/connections** (opened in the default browser) → connect GitHub (`ayushjo2004-lab`) and authorise the Vercel GitHub app for the repo.
2. Link the Git repo to the project:

   ```bash
   vercel git connect https://github.com/ayushjo2004-lab/dellivery-ndr-rescue --yes
   ```

   Earlier this failed with `userActionRequired: Failed to link ayushjo2004-lab/dellivery-ndr-rescue. You need to add a Login Connection to your GitHub account first.` — step 1 resolves that.
3. Push a commit; Vercel builds a production deployment from `main`.

## 6. Reminder clock: cron and external scheduler

- `GET /api/cron/tick` (also `POST`) runs `tickDueConversations(new Date())`: sends the single reminder for conversations due, hands off to ops for overdue reminders, queues voice callbacks. Responses: `{ ok, scanned, remindersSent, handoffs, conversations }`.
- `vercel.json` declares a **daily** Vercel Cron at `00:00 UTC` (`0 0 * * *`) because the Hobby plan only allows daily crons. That is enough for housekeeping, not for 30-minute reminders.
- **For 30–60 minute reminder SLAs choose one:**
  - **External scheduler (free, works with Hobby):** cron-job.org, GitHub Actions `schedule`, Upstash QStash, etc., calling `GET https://dellivery-ndr-rescue-six-zeta.vercel.app/api/cron/tick` every 5–15 minutes. Set `CRON_SECRET` in Vercel and send `Authorization: Bearer <secret>` (GitHub Actions: repository secret). Without `CRON_SECRET`, the endpoint is open — fine for a demo, not for production.
  - **Vercel Pro:** change the schedule in `vercel.json` to `*/10 * * * *` (or `*/15 * * * *`) and redeploy. Vercel Cron automatically sends `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is set.
  - **Pilot scale:** the desk's ops console polls the list; a lazy sweep can be added later. For deterministic evaluation, the eval hooks (`/api/eval/tick`, `/api/eval/conversations/{id}/reminder`) simulate the clock without waiting and without touching demo/seed conversations.

Set a cron secret (optional, recommended if using an external scheduler):

```bash
# generate a random secret and store it in Vercel
vercel env set CRON_SECRET=<random-32-bytes> -e production -e preview -e development --force
vercel deploy --prod --yes
```

## 7. Seeding the live desk

`scripts/seed-demo.ts` uses only public/documented endpoints:

```bash
# against production
npm run seed -- --base https://dellivery-ndr-rescue-six-zeta.vercel.app
# if OPS_PASSCODE is set: add --passcode <value>
```

It imports up to 6 open NDRs from the TMS feed using the server key, then drives six curated conversations through `/api/demo` and the eval reminder hook:

1. Re-attempt booked (English, confirm-before-write) → `reattempt_scheduled`
2. Switched to prepaid (Hinglish, COD not ready) → `prepaid_switched`
3. Address corrected (Hindi, serviceable pincode verified) → `address_updated`
4. Return confirmed (Tamil, customer refused) → `rto_confirmed`
5. STOP opt-out → `opted_out`
6. Waiting on confirmation → open (for manual play)

…plus an extra human-handoff, abuse, discount-request and takeover sample in local demo runs. If the TMS sandbox POST endpoints are down (see §9), seeding still imports open NDRs via GET, and conversations that hit a failed write are handed to ops instead of being marked rescued.

## 8. Verification commands

```bash
npm run typecheck                         # tsc --noEmit
npm run test                              # 47 tests
npm run eval                              # 300 gold conversations → data/eval_report.json
npm run build                             # Next.js production build

# live end-to-end smoke (18 checks)
BASE_URL=https://dellivery-ndr-rescue-six-zeta.vercel.app TMS_API_KEY=<key> npm run smoke

# smoke a local server
BASE_URL=http://localhost:3000 TMS_API_KEY=<key> npm run smoke
```

`scripts/live-smoke.ts` also accepts `--base`, `--key`, `--passcode` flags. The production smoke expects `eval_hooks_enabled=true`; if TMS POSTs are down, the single “eval outcome + idempotent TMS write” check will fail while the other 17 pass.

### Manual eval-hook check

```bash
BASE=https://dellivery-ndr-rescue-six-zeta.vercel.app
KEY=<sandbox-key>
AWB=$(curl -s "$TMS_BASE/v1/ndr?status=open&per_page=1" -H "Authorization: Bearer $KEY" | ...)  # or pick any open AWB

CID=$(curl -s -X POST "$BASE/api/eval/conversations" -H 'Content-Type: application/json' \
  -d "{\"awb\":\"$AWB\",\"tms_api_key\":\"$KEY\"}" | jq -r .conversation_id)
curl -s -X POST "$BASE/api/eval/conversations/$CID/messages" -H 'Content-Type: application/json' -d '{"text":"Tomorrow morning"}'
curl -s -X POST "$BASE/api/eval/conversations/$CID/messages" -H 'Content-Type: application/json' -d '{"text":"Yes"}'
curl -s -X POST "$BASE/api/eval/conversations/$CID/reminder" -H 'Content-Type: application/json' -d '{}'   # if waiting
curl -s -X POST "$BASE/api/eval/conversations/$CID/reminder" -H 'Content-Type: application/json' -d '{}'   # handoff
```

(`jq` optional; response fields are documented in `README.md`.)

## 9. TMS sandbox outage runbook (26 Dec 2026)

**Observed:** from at least 07:17 to 08:00+ UTC on 26 Dec 2026, `POST /v1/sandbox/ndr`, `POST /v1/sandbox/tenants` and `POST /v1/shipments/{awb}/*` returned HTTP 500 `{"error":{"code":"INTERNAL","message":"Unexpected error"}}` via CloudFront for both the primary and a freshly minted scratch key. `GET /v1/ndr`, `GET /v1/shipments/{awb}` and `GET /v1/pincodes/{pincode}` continued to work.

**How the app behaves:**

1. The write is persisted `pending` with its deterministic key.
2. `TmsClient` retries 500s up to 7 attempts with backoff/jitter inside the 30/min budget, then throws an `ambiguous` error.
3. The service calls `GET /v1/shipments/{awb}` to verify. During the outage the state is not applied, so the write-back becomes `failed` with the error, the conversation outcome becomes `handed_to_ops` / stage `handoff`, and a voice callback is queued (masked phone).
4. The customer gets a truthful message that ops will confirm the change — never a false “done”.
5. In the ops desk, the conversation appears under **Handoff** with a red **Retry write-back** button. Clicking it (or `POST /api/ops/conversations/{id}/retry`) resends the **same** idempotency key. No duplicate reschedule is possible even if the original call had actually applied.
6. If the customer sent STOP, opt-out is recorded locally immediately; the closing message is still sent once (the opt-out write-back shows as failed and can be retried; no further customer messages are ever generated).

**When the outage ends:** rerun `npm run smoke` (expect 18/18), reseed for a clean demo, and retry any failed write-backs from the desk. `GET /api/health` stays green throughout — health does not depend on TMS writes.

**Walkthrough guidance:** the deterministic harness (`npm run eval`) exercises the identical write-back + lost-response-verification code path against an in-memory TMS with 224 writes and 56 injected lost responses. Use that plus the Unit tests to demonstrate write-back correctness while the sandbox POSTs are unavailable.

## 10. Optional LLM fallback (Groq)

```dotenv
GROQ_API_KEY=gsk_...
GROQ_MODEL=openai/gpt-oss-120b
```

- Only called when deterministic NLU returns `unknown`.
- Prompt contains `language`, `stage`, `reason` and `redactForLLM(text)` — no name, phone, address, pincode, AWB or TMS key.
- Expects strict JSON `{intent, day_offset, slot, confidence}` validated against an allow-list. It **never** authors customer replies and never calls TMS.
- Without a key (or on API failure) the agent asks a clarifying question instead.

## 11. Security & operations checklist

- [ ] Rotate `TMS_API_KEY` and `GROQ_API_KEY` before sharing the repo publicly if they were ever pasted into logs (they live only in `.env.local` and Vercel env).
- [ ] Use a strong random `APP_SECRET`; rotating it invalidates stored conversation TMS keys (re-import via `POST /api/ops/import`).
- [ ] Set `OPS_PASSCODE` and `CRON_SECRET` for any deployment that is not an open evaluator demo; `/api/ops/*` is otherwise public.
- [ ] Limit `/api/eval/*` exposure with `EVAL_HOOKS_ENABLED=false` outside evaluation windows.
- [ ] Confirm `/api/health` → `store: "blob"` and `BLOB_READ_WRITE_TOKEN` is set in all Vercel environments (or configure Upstash and confirm `store: "upstash"`).
- [ ] Set up a 5–15 minute external cron hitting `/api/cron/tick` with the secret.
- [ ] Review `GET /api/ops/voice` queue periodically; tasks contain only masked phone numbers, first name, language, reason and AWB.
- [ ] Monitor failed write-backs and handoffs in the ops desk daily; retry with the same key.

## 12. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `/api/health` → `store: "memory"` on Vercel | No Blob or Upstash env | Set `BLOB_READ_WRITE_TOKEN` (attach a Blob store, §4) or Upstash env, then redeploy |
| Eval routes return `404 EVAL_HOOKS_DISABLED` | `EVAL_HOOKS_ENABLED` not `true` | `vercel env set EVAL_HOOKS_ENABLED=true ...` and redeploy |
| Deploy fails with Hobby cron error | Sub-daily cron expression | Keep `0 0 * * *` on Hobby or upgrade / use external scheduler |
| `vercel git connect` → `userActionRequired` | No GitHub Login Connection | Connect GitHub at Vercel account settings → Connections (§5) |
| Demo start returns TMS 500 | Sandbox POST outage | Wait/retry; seeding still imports via GET; write-backs hand off safely |
| Eval create returns 401/404 from TMS | Bad `tms_api_key` or no open AWB | Mint a key (`POST /v1/sandbox/tenants`) and use an open AWB from `GET /v1/ndr?status=open` |
| Conversations vanish on Vercel | Missing Blob/Upstash env → memory fallback | Confirm `store: "blob"` and `BLOB_READ_WRITE_TOKEN` in all environments (§4) |
| `costPerRescueInr` seems high | Small denominator (few rescues) or human messages counted | Expected; formula = (messaging + LLM) ÷ rescued. Eval baseline: ₹0.5377 |
