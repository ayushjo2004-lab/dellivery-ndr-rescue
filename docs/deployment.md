# Deployment & operations runbook

## 1. Current deployment state

| Item | Value |
|---|---|
| Vercel team / project | `aj-team15` / `dellivery-ndr-rescue` (`prj_MiHFSlJGu6PeFiIZ4hIeimnO4i7L`) |
| Production alias | **https://dellivery-ndr-rescue-six-zeta.vercel.app** |
| Vercel CLI auth | `ayushjo2004-3086` (logged in via device flow) |
| GitHub repo | https://github.com/ayushjo2004-lab/dellivery-ndr-rescue (public, `main`) |
| Runtime | Next.js 16.5.3 on Vercel Functions (Node), `maxDuration = 60` |
| Store driver | **`postgres`** — Neon Postgres resource `dellivery-ndr-db` via Vercel Marketplace, tables `ndr_kv` / `ndr_kv_set`, durable across lambdas and cold starts (see §3) |
| Eval hooks | Enabled (`EVAL_HOOKS_ENABLED=true`) |
| LLM fallback | Enabled server-side if `GROQ_API_KEY` is set (deterministic path works without it) |
| Cron | Daily 00:00 UTC in `vercel.json` due to Hobby plan limit (see §5) |
| GitHub auto-deploy | Not connected — needs a GitHub Login Connection on the Vercel account (see §4) |
| TMS sandbox | Recovered 29 Dec 2026; live demo, confirmed write-back, import and 18/18 smoke pass (historical outage: see §8) |

Verify at any time:

```bash
curl -s https://dellivery-ndr-rescue-six-zeta.vercel.app/api/health
# {"ok":true,...,"store":"postgres","eval_hooks_enabled":true,...}
```

## 2. Vercel deployment (already provisioned)

The project is linked locally (`.vercel/project.json`, gitignored) and all production/preview/development env vars are set:

`TMS_BASE_URL`, `TMS_API_KEY`, `EVAL_HOOKS_ENABLED`, `GROQ_API_KEY`, `GROQ_MODEL`, `APP_SECRET`, `REMINDER_DELAY_MINUTES`, `HANDOFF_DELAY_MINUTES`, `MESSAGING_COST_PER_MESSAGE_INR`, `NEXT_PUBLIC_APP_URL` (`https://dellivery-ndr-rescue-six-zeta.vercel.app`), plus the Neon integration variables `DATABASE_URL`, `POSTGRES_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_URL_NO_SSL`, `POSTGRES_URL_PRISMA_URL`, `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `POSTGRES_HOST`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DATABASE`, `NEON_PROJECT_ID`, `NEON_DATA_API_URL`. The legacy `BLOB_READ_WRITE_TOKEN` remains in env but is ignored while `DATABASE_URL`/`POSTGRES_URL` are present.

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
vercel install neon --name dellivery-ndr-db --json   # provisions Neon and injects DATABASE_URL / POSTGRES_URL
# add the app env vars (vercel env set --file values.env -e production -e preview -e development --force)
vercel deploy --prod --yes
```

> First attempt in this project failed with: *“Hobby accounts are limited to daily cron jobs. This cron expression (`*/15 * * * *`) would run more than once per day.”* `vercel.json` now uses `0 0 * * *` so Hobby accepts the build.

## 3. Durable store — Neon Postgres (attached and verified)

**Why:** Vercel Functions have ephemeral filesystems and run as multiple lambdas. Without a shared store, cold starts or parallel lambdas can lose or split state. Production therefore uses the **Neon Postgres** driver via the Vercel Marketplace integration.

**History:** Production originally used a private Vercel Blob store (`dellivery-ndr-kv`, id `store_a0vJsEBi5HZAX0sC`). On 26 Dec 2026 the team-level Blob store was suspended (`limits-exceeded-suspended`, `usageQuotaExceeded: true`, team feature block until 25 Jan 2027), so `POST /api/demo/start` and `POST /api/ops/import` returned 500 while reads silently returned empty state. Upstash Redis was evaluated, but installing `upstash/upstash-kv` requires accepting Upstash Marketplace terms in the Vercel dashboard (`integration_terms_acceptance_required`) and the CLI refuses non-interactive acceptance. On 29 Dec 2026 the Neon integration was installed instead; its terms accept via CLI, it runs on the free tier, and it provisions in under a minute.

**Current status:** Neon resource `dellivery-ndr-db` (id `store_OzjRKgn0TBzdvwrC`, integration `neon`) is connected to `dellivery-ndr-rescue` in `aj-team15`. The integration added `DATABASE_URL`, `POSTGRES_URL` and the related `PG*`/`POSTGRES_*` variables to Production, Preview and Development. `GET /api/health` reports `"store":"postgres"`.

**How the driver works (`src/lib/store/kv.ts` → `PostgresKvDriver`, `@neondatabase/serverless` 1.2.2):**

- Queries go over Neon's stateless HTTP SQL endpoint (`neon(connectionString)`), so serverless lambdas need no TCP connection pool and each query is an independent HTTPS round trip.
- Two tables implement the KV contract: `ndr_kv (key text primary key, value text not null)` for strings and `ndr_kv_set (key text not null, member text not null, primary key (key, member))` for sets. Schema is created lazily with `CREATE TABLE IF NOT EXISTS` on the first query per process.
- Conversation records still live under one logical key (`ndr:conversations:v1`) as a JSON array, updated with the existing read-modify-write retry loop; Postgres replaces the single-blob backing store.
- Driver selection order: `STORE_DRIVER=memory` → `STORE_DRIVER=file` → Upstash REST env (`UPSTASH_REDIS_REST_*` / `KV_REST_API_*`) → Postgres (`DATABASE_URL` / `POSTGRES_URL`) → Vercel Blob (`BLOB_READ_WRITE_TOKEN`) → warm-lambda memory fallback on Vercel → local `.data/kv.json`. Unit tests force memory.
- Verified live 29 Dec 2026: `/api/health` → `store: "postgres"`; `POST /api/demo/start` (201) → two customer messages → confirmed re-attempt write-back `succeeded` on attempt 1; `POST /api/ops/import` created 8 conversations; ops list/detail/metrics, voice queue, eval report and cron all returned 200; `npm run smoke` passed 18/18 checks.

**Optional alternatives:**

- **Upstash Redis REST:** set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`); the driver switches to `upstash` automatically on the next deploy, before Postgres is considered. To provision through Vercel Marketplace, the account owner must first accept Upstash's terms at `https://vercel.com/aj-team15/~/integrations/accept-terms/upstash?source=cli` while logged in as the team owner.
- **Vercel Blob:** `BLOB_READ_WRITE_TOKEN` is still checked after Postgres. The old `dellivery-ndr-kv` store remains suspended and should not be relied on.

**Check:**

```bash
curl -s https://dellivery-ndr-rescue-six-zeta.vercel.app/api/health
# → "store":"postgres"
vercel env ls | Select-String -Pattern 'DATABASE_URL|POSTGRES_URL|UPSTASH|BLOB'
```

**Local development note:** `vercel env pull .env.local` downloads `DATABASE_URL`, so local dev would otherwise talk to the production Neon database. Add `STORE_DRIVER=file` to `.env.development.local` (local-only, gitignored) so `npm run dev` uses `.data/kv.json` instead; this machine already has that file. If your local DNS cannot resolve `*.neon.tech`, `STORE_DRIVER=file` also avoids `fetch failed` errors; production is unaffected.

## 4. GitHub auto-deploy (action needed)

The local repo pushes to `https://github.com/ayushjo2004-lab/dellivery-ndr-rescue` (public, branch `main`). Vercel CLI deployment works independently of GitHub. To make every push auto-deploy:

1. Add a GitHub login connection to the Vercel account: open **https://vercel.com/account/settings/connections** (opened in the default browser) → connect GitHub (`ayushjo2004-lab`) and authorise the Vercel GitHub app for the repo.
2. Link the Git repo to the project:

   ```bash
   vercel git connect https://github.com/ayushjo2004-lab/dellivery-ndr-rescue --yes
   ```

   Earlier this failed with `userActionRequired: Failed to link ayushjo2004-lab/dellivery-ndr-rescue. You need to add a Login Connection to your GitHub account first.` — step 1 resolves that.
3. Push a commit; Vercel builds a production deployment from `main`.

## 5. Reminder clock: cron and external scheduler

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

## 6. Seeding the live desk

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

…plus an extra human-handoff, abuse, discount-request and takeover sample in local demo runs. If the TMS sandbox POST endpoints are down (see §8), seeding still imports open NDRs via GET, and conversations that hit a failed write are handed to ops instead of being marked rescued.

## 7. Verification commands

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

`scripts/live-smoke.ts` also accepts `--base`, `--key`, `--passcode` flags. The production smoke expects `eval_hooks_enabled=true`; latest run on 29 Dec 2026 passed **18/18** checks (including confirmed, idempotent TMS write-back). If TMS POSTs are down again, the “eval outcome + idempotent TMS write” check will fail while the other 17 pass.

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

## 8. TMS sandbox outage runbook (26 Dec 2026, recovered 29 Dec 2026)

**Status:** the sandbox recovered by 29 Dec 2026. Live verification that day passed `npm run smoke` **18/18** (including `POST /v1/sandbox/ndr` and a confirmed re-attempt write-back), `POST /api/demo/start`, and `POST /api/ops/import`. The playbook below remains the procedure for any future upstream write outage.

**Observed:** from at least 07:17 to 08:00+ UTC on 26 Dec 2026, `POST /v1/sandbox/ndr`, `POST /v1/sandbox/tenants` and `POST /v1/shipments/{awb}/*` returned HTTP 500 `{"error":{"code":"INTERNAL","message":"Unexpected error"}}` via CloudFront for both the primary and a freshly minted scratch key. `GET /v1/ndr`, `GET /v1/shipments/{awb}` and `GET /v1/pincodes/{pincode}` continued to work.

**How the app behaves:**

1. The write is persisted `pending` with its deterministic key.
2. `TmsClient` retries 500s up to 7 attempts with backoff/jitter inside the 30/min budget, then throws an `ambiguous` error.
3. The service calls `GET /v1/shipments/{awb}` to verify. During the outage the state is not applied, so the write-back becomes `failed` with the error, the conversation outcome becomes `handed_to_ops` / stage `handoff`, and a voice callback is queued (masked phone).
4. The customer gets a truthful message that ops will confirm the change — never a false “done”.
5. In the ops desk, the conversation appears under **Handoff** with a red **Retry write-back** button. Clicking it (or `POST /api/ops/conversations/{id}/retry`) resends the **same** idempotency key. No duplicate reschedule is possible even if the original call had actually applied.
6. If the customer sent STOP, opt-out is recorded locally immediately; the closing message is still sent once (the opt-out write-back shows as failed and can be retried; no further customer messages are ever generated).

**When the outage ends:** rerun `npm run smoke` (expect 18/18), reseed for a clean demo, and retry any failed write-backs from the desk. `GET /api/health` stays green throughout — health does not depend on TMS writes.

**Verification guidance:** the deterministic harness (`npm run eval`) exercises the identical write-back + lost-response-verification code path against an in-memory TMS with 224 writes and 56 injected lost responses. Use that plus the Unit tests to demonstrate write-back correctness while the sandbox POSTs are unavailable.

## 9. Optional LLM fallback (Groq)

```dotenv
GROQ_API_KEY=gsk_...
GROQ_MODEL=openai/gpt-oss-120b
```

- Only called when deterministic NLU returns `unknown`.
- Prompt contains `language`, `stage`, `reason` and `redactForLLM(text)` — no name, phone, address, pincode, AWB or TMS key.
- Expects strict JSON `{intent, day_offset, slot, confidence}` validated against an allow-list. It **never** authors customer replies and never calls TMS.
- Without a key (or on API failure) the agent asks a clarifying question instead.

## 10. Security & operations checklist

- [ ] Rotate `TMS_API_KEY` and `GROQ_API_KEY` before sharing the repo publicly if they were ever pasted into logs (they live only in `.env.local` and Vercel env).
- [ ] Use a strong random `APP_SECRET`; rotating it invalidates stored conversation TMS keys (re-import via `POST /api/ops/import`).
- [ ] Set `OPS_PASSCODE` and `CRON_SECRET` for any deployment that is not an open evaluator demo; `/api/ops/*` is otherwise public.
- [ ] Limit `/api/eval/*` exposure with `EVAL_HOOKS_ENABLED=false` outside evaluation windows.
- [ ] Confirm `/api/health` → `store: "postgres"` and `DATABASE_URL`/`POSTGRES_URL` are set in all Vercel environments (or configure Upstash and confirm `store: "upstash"`).
- [ ] Set up a 5–15 minute external cron hitting `/api/cron/tick` with the secret.
- [ ] Review `GET /api/ops/voice` queue periodically; tasks contain only masked phone numbers, first name, language, reason and AWB.
- [ ] Monitor failed write-backs and handoffs in the ops desk daily; retry with the same key.

## 11. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `/api/health` → `store: "memory"` on Vercel | No Postgres, Upstash or Blob env | Attach Neon (`vercel install neon --name dellivery-ndr-db --json`, §3) or set Upstash env, then redeploy |
| `/api/health` → `store: "blob"` and writes return 500 `store has been suspended` | Postgres/Upstash env missing, so driver fell back to the suspended Blob store | Attach Neon and redeploy; confirm `store: "postgres"` (§3) |
| Local API calls fail with `fetch failed` / `ENOTFOUND *.neon.tech` | Local DNS cannot resolve the Neon endpoint | Run locally with `STORE_DRIVER=file` (`.env.development.local`) or use a network that resolves `neon.tech` |
| Eval routes return `404 EVAL_HOOKS_DISABLED` | `EVAL_HOOKS_ENABLED` not `true` | `vercel env set EVAL_HOOKS_ENABLED=true ...` and redeploy |
| Deploy fails with Hobby cron error | Sub-daily cron expression | Keep `0 0 * * *` on Hobby or upgrade / use external scheduler |
| `vercel git connect` → `userActionRequired` | No GitHub Login Connection | Connect GitHub at Vercel account settings → Connections (§4) |
| Demo start returns TMS 500 | Sandbox POST outage | Wait/retry; seeding still imports via GET; write-backs hand off safely (§8) |
| Eval create returns 401/404 from TMS | Bad `tms_api_key` or no open AWB | Mint a key (`POST /v1/sandbox/tenants`) and use an open AWB from `GET /v1/ndr?status=open` |
| Conversations vanish on Vercel | Missing Postgres/Upstash/Blob env → memory fallback | Confirm `store: "postgres"` and `DATABASE_URL`/`POSTGRES_URL` in all environments (§3) |
| `costPerRescueInr` seems high | Small denominator (few rescues) or human messages counted | Expected; formula = (messaging + LLM) ÷ rescued. Eval baseline: ₹0.5377 |
