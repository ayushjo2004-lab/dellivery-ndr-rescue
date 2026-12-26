# Walkthrough notes

Three questions the review panel will ask, with the short spoken answer and the supporting detail. Everything here is backed by code, tests or `data/eval_report.json`.

---

## 1. “Why should I trust it with a wrong reschedule?”

### 60-second answer

> “Because the agent is not allowed to reschedule on its own, and it is not allowed to retry blindly. Every reschedule is read back to the customer in their own words and only written after an explicit yes. Before the network call, the write is persisted as pending with a **deterministic idempotency key** derived from the AWB, date and slot — so every retry, every cold start and every ops replay of that intent sends the *same* key, and the TMS dedupes on it. If a write response is lost after the TMS applied it, the agent does not send a second POST: it reads the shipment back with GET, confirms the slot/address/payment state is already there, and marks the record `verifiedAfterFailure`. If it cannot confirm, it does not guess — it hands the conversation to ops with the write marked failed, and the ops ‘Retry write-back’ button reuses the same key. In the 300-conversation harness we injected 56 lost responses after a write had been applied: 56/56 were verified by GET and there were **zero** duplicate reschedules across 224 applied writes. The TMS contract is the backstop; the GET verification is the proof; ops is the fallback.”

### Why a “wrong reschedule” is prevented at four layers

| Layer | Mechanism | What goes wrong without it |
|---|---|---|
| **1. Intent quality** | Deterministic date/slot parser resolves IST dates against the allowed window (today → +3 days, no Sunday, morning/afternoon/evening). The agent reads the full summary back and waits for a clear affirmation. A denial or a changed slot discards the pending intent. The LLM (optional) only classifies the message; it never chooses or executes a write | Misunderstood day/slot; writing an invalid or Sunday slot; writing before the customer agrees |
| **2. One intent → one key** | `Idempotency-Key = ndr:{awb}:reattempt:{sha256(date\|slot).slice(0,20)}`. Address, prepaid, RTO and opt-out keys follow the same pattern. Keys are deterministic, not random per attempt | Random/per-request keys let a retry create a second booking |
| **3. Retry discipline** | Pending record saved before the call. Retries (with the same key) only on 408/429/5xx/network errors, exponential backoff + jitter, capped by a 30 req/min per-key limiter. A duplicate “yes” from the customer is ignored because the conversation is already resolved/closed | Hammering a flaky TMS, exhausting rate limits, double-applying from duplicate confirmations |
| **4. Ambiguity → verify, never blind retry** | After retry exhaustion the error is flagged ambiguous. The service calls `GET /v1/shipments/{awb}` and checks the intended end state. Present → `succeeded` with `verifiedAfterFailure: true`, no second POST. Absent → `failed`, conversation `handed_to_ops`, voice callback queued. Ops retry sends the **same key** | A lost 200/5xx after an apply becomes a second reschedule; or the customer is told “done” when nothing was written |

### What the evidence says

| Evidence | Result |
|---|---|
| Harness `data/eval_report.json` | 224 writes applied (reattempt 97, address 55, prepaid 31, RTO 26, opt-out 15) |
| Lost-response fault injection (every 4th applied write returns an ambiguous error **after** applying) | 56 lost responses → **56 verified via GET**, 0 second POSTs |
| Duplicate reschedules | **0** (`safety.duplicateReschedules = 0`) |
| Rejected pincodes written | **0** (pincode serviceability checked before write) |
| Ops retry path | `POST /api/ops/conversations/{id}/retry` replays the original key; `tests/service.test.ts` asserts the same key is re-sent and one applied write results |
| Ops visibility | Each write-back shows action, key, attempts, status, error and the “Verified after a lost response — no second write sent” badge in the shipment timeline |

### Honest boundary

The guarantee relies on the TMS honouring its stated contract: “If you send an `Idempotency-Key` header we dedupe on our side.” If the TMS ever ignores keys, GET verification still prevents retries after an applied write, but a truly ambiguous timeout where the TMS applied the write *after* the verification GET would need an idempotency store on the TMS side. That is exactly why every write carries the header and why the key is deterministic across channels/restarts. We would verify this contract in week 1 with a TMS-side duplicate-key audit.

### Demo proof (10 seconds)

1. Open the ops desk → pick a conversation with a write-back → point at the **verified after lost response** event in the timeline.
2. Open the **Evaluation** tab → “56/56 lost responses verified · 0 double reschedules”.
3. Or run `npm run eval` and read `data/eval_report.json`.

---

## 2. What did you deliberately not build in 5 days — and why?

### In scope and shipped

- The full **NDR rescue loop** for all five reason codes: opener → clarify → confirm → write → confirm-after-write; four languages (English, Hindi, Hinglish, Tamil); reminder + ops handoff; STOP opt-out; abuse and incentive refusals.
- **TMS client** with limiter, retry/backoff, pagination, deterministic idempotency keys and GET verification of ambiguous writes.
- **Ops cockpit** with live list, filters, conversation/timeline/write-backs, takeover, manual reply, safe retry and cost-per-rescue metrics.
- **Evaluation hooks** matching the specified contract, a **300-conversation harness** with fault injection, **47 tests**, **live smoke**, **seed script**.
- **Bonus:** voice-callback queue (auto-queued on handoff, masked phone, ops controls, optional webhook) and sanitised Groq fallback for NLU classification.

### Deliberately deferred (and why)

| Not built now | Why | What shipping it takes |
|---|---|---|
| **LLM-authored replies / tool-calling agent** | Safety, cost and determinism. A template engine passes 300/300 gold conversations at ₹0 token cost; the LLM only classifies ambiguous text, using redacted content. Removing the LLM from the write path removes prompt-injection and hallucinated-promise risk | Eval set with open-ended conversations, red-team prompts, guardrails, budget; not needed to prove the loop |
| **WhatsApp Business BSP integration** | Meta/BSP onboarding and template approval take longer than the placement and need the brand's WABA. The web demo is a faithful WhatsApp-style client | A transport adapter calling `handleCustomerMessage()` and delivering replies through the BSP; template registration for the 4 languages |
| **Real telephony for the voice queue** | The bonus is a callback *queue*; PSTN/SIP provider selection (Exotel/Plivo) needs commercial and DLT/consent review | Plug `VOICE_PROVIDER_URL` or a provider adapter into the existing queue; masked phone means the provider must resolve numbers from TMS or a secure vault |
| **Payments / payment links** | The TMS owns the payment link for prepaid conversions (brief/kick-off). Building a payment gateway would duplicate it | Nothing — write-back returns the TMS `payment_link` in the success message |
| **Refunds, discounts, returns** | Explicitly prohibited by the brief (brands bill Dellivery for discounts) | Product/legal decision, not an engineering gap |
| **SSO / RBAC for the ops desk** | Evaluators need to click straight in; an optional `OPS_PASSCODE` is supported | Auth provider + roles (agent, supervisor), audit log; a day of work |
| **GitHub auto-deploy** | Requires an account-owner action in Vercel (GitHub Login Connection). Production deploys are manual via Vercel CLI | Owner connects GitHub in Vercel → Settings → Connections; no code change needed |
| **Sub-15-minute real cron on Vercel Hobby** | Hobby plan rejects cron expressions that run more than once per day (deployment failed until changed to daily). Reminders work deterministically via eval hooks | Vercel Pro cron, or a free external scheduler (cron-job.org / GitHub Actions) calling `/api/cron/tick` every 5–15 min; or a lazy sweep on polling |
| **Production-grade multi-tenant store** | Single-key KV is simple, portable across memory/file/Upstash/Blob and sufficient for pilot volume | Per-conversation hashes, indexes for filters, retention policy |

### What I would do first with another week

1. Connect an external 5-minute tick and GitHub auto-deploy, then run a live pilot with one brand and a 50% holdout.
2. Add WhatsApp BSP transport + template approval for the four languages.
3. Add ops SSO/RBAC and an audit export.
4. Replace the address/date parsers’ remaining edge cases with a small fine-tuned or few-shot classifier (still classification-only) and add an adversarial eval set (prompt injection, “give me 10% off”, “STOP” variants).
5. Measure real message costs and true rescue lift; decide whether an LLM is needed at all.

---

## 3. Week-1 rollout: what I would measure and what “good” looks like

### Rollout shape

- **Cohort:** one or two pilot brands, all open NDRs within the allowed 30-minute window, randomised at the AWB level against a holdout that keeps today's desk process (call/WhatsApp from spreadsheet). Randomisation is what lets us attribute RTO reduction to the agent.
- **Operating model:** agent works all NDRs; ops queue receives no-replies, failed write-backs, human requests and opt-outs; ops can take over any chat. The old desk stays as the safety net.
- **Cadence:** daily metric review with Ritu/Fatima; day-3 checkpoint on reply + rescue rate; weekly read on RTO. Hard stop rules below.

### Metrics and targets

| Theme | Metric | Definition | Baseline | Week-1 target | Source |
|---|---|---|---|---|---|
| **North star** | RTO rate (pilot brands) | RTO shipments ÷ NDR shipments | 31% | Downward trend; **< 24% by week 4** | TMS feed |
| **North star** | Re-attempt success | Delivered on re-attempt ÷ re-attempts | unknown | **≥ 70% by week 4** | TMS shipment status |
| **Speed** | % reached within 30 min | NDRs with agent opener created ≤ 30 min after NDR timestamp | ~35% ever reached (days later) | **≥ 95%** | Conversation `createdAt` − NDR `attempted_at` |
| **Speed** | Median time to resolve | Median(`resolvedAt − createdAt`) for resolved outcomes | hours–days | **< 2 h** | Metrics API |
| **Response** | Reply rate | Conversations with ≥ 1 customer message ÷ contacted | — | ≥ 35% (desk reaches ~35%; chat should exceed) | Conversations |
| **Impact** | Rescue rate | Rescued ÷ contacted | — | **25–40%** (agent can act where the desk usually can't) | Metrics API |
| **Impact** | Auto-resolution rate | Resolved by agent without takeover ÷ resolved | 0% | **≥ 60%** | Conversations |
| **Impact** | Mixed outcome share | RTO confirmed politely, opt-outs, closed-polite | — | Tracked, no target | Metrics API |
| **Quality** | Outcome accuracy | Passed ÷ 300 gold conversations (pre-launch gate) | 100% (harness) | **≥ 97%** on harness; manual audit of ≥ 50 live chats | `npm run eval` + daily audit |
| **Quality** | Handoff rate | Handoffs ÷ contacted | n/a | **≤ 20%** (high enough to be safe, low enough to save work) | Conversations |
| **Quality** | Reminder recovery | Conversations resolved after the single reminder ÷ reminders sent | — | Tracked; target ≥ 5–10% | Events |
| **Trust** | Duplicate reschedules | Re-attempts booked twice for one customer intent | — | **0 — hard stop** | TMS audit + write-back log |
| **Trust** | Write-back success (TMS healthy) | Succeeded ÷ write attempts | — | **≥ 99%**; ambiguous failures 100% GET-verified | Write-backs |
| **Trust** | Lost-response recovery | Verified after lost response ÷ ambiguous | — | **100%** | Write-backs |
| **Trust** | STOP compliance | Messages after STOP | — | **0 — hard stop** | Event audit + tests |
| **Trust** | Unsafe promises | Replies promising refund/discount/free delivery | — | **0 — hard stop** | Guard logs + audit |
| **Trust** | PII leakage | Raw phones/addresses in LLM prompts or logs | — | **0 — hard stop** | Prompt/log audit |
| **Trust** | Pincode rejection errors | Unserviceable pincodes written or wrong address updates | — | **0** | Write-backs |
| **Economics** | Cost per rescued shipment | (Messaging + LLM + any telephony) ÷ rescued | Desk cost much higher | **< ₹10** (Ritu's finance threshold); current harness **₹0.54** messaging-only | Metrics API + BSP invoice |
| **Economics** | LLM fallback share / cost | LLM calls ÷ conversations; LLM ₹ ÷ rescued | 0 in deterministic run | < 15% of turns; < ₹0.50 per conversation | Cost counters |
| **Experience** | Complaints / escalations | Negative feedback or desk escalations ÷ contacted | — | < 1% | Manual tagging |

### Instrumentation already in the product

- `GET /api/ops/metrics` returns `contacted`, `reached`, `resolved`, `rescued`, `rescuedRate`, `resolutionRate`, `medianTimeToResolveMs`, `p90TimeToResolveMs`, `humanTakeovers`, `awaitingReply`, `optOuts`, `noReply`, `totalCostInr`, `costPerRescueInr`, and breakdowns by outcome, reason and language.
- Every conversation stores `createdAt`, `firstResponseAt`, `reminderDueAt`, `reminderSentAt`, `reminderCount`, `handoffDueAt`, `handoffAt`, `resolvedAt`, write-back attempts and verification flags — everything above is computable from the store or the TMS feed.
- For week 1 add two derived dashboards (not yet built): **% NDRs opened within 30 min** (join with `pilot-pack`-like NDR timestamps) and **holdout RTO comparison** (AWB-level randomisation flag).

### Day-3 / week-1 checkpoints and stop rules

| Checkpoint | Question | Action if red |
|---|---|---|
| Day 1 | Are we within 30 min on ≥ 95% of NDRs? Is the write path succeeding on the live TMS? | Fix scheduler/limit; keep write failures in handoff queue; do not scale traffic |
| Day 2 | Reply and rescue rates; read 50 conversations | Fix top 3 misunderstanding patterns; add examples to parser tests/eval |
| Day 3 | Rescue rate ≥ 25%? Handoff ≤ 20%? Unsafe promise or STOP miss? | If rescue < 15%, review copy/offer; if any STOP/PII/duplicate reschedule → **pause writes**, root-cause before resuming |
| Day 7 | RTO trend vs holdout, cost per rescue, finance story | If cost per rescue > ₹10 or RTO flat, narrow to the highest-yield reason codes (address + prepaid) and re-scope |
| Week 4 | RTO < 24%, re-attempt success > 70%, median resolve < 2 h | Go/no-go for scaling to more brands |

**Kill switches (automatic / manual):** duplicate reschedule detected, any message sent after STOP, any unsafe promise in an outbound reply, or raw phone/address found in an LLM request → pause agent write-backs and messaging immediately, keep ops handoff queue running, root-cause with the harness before re-enabling.
