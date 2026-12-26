# Discovery: Dellivery NDR Rescue pilot

**Sources:** `pilot-pack/client_brief.md` (Ritu Malhotra, Head of Last-Mile Operations) and `pilot-pack/kickoff_transcript.md` (Ritu, Karan/TMS, Fatima/NDR desk). This document condenses what the pilot must achieve, the rules the desk actually enforces, and the boundaries of the build.

## 1. The problem

About **18% of cash-on-delivery (COD) shipments fail on the first attempt** — an NDR (non-delivery report). A 40-person NDR desk in Gurugram calls customers from a spreadsheet, reaches only **~35%** of them, and often calls after the courier has already marked the parcel for return-to-origin (RTO). Every RTO costs the brand **₹150–200** in two-way freight, and brands are leaving Dellivery over RTO rates.

The window to act is short: the failed attempt is the moment the customer is most reachable and the courier run can still be changed. The desk's tools today are calls and spreadsheets; the TMS has the feed and write endpoints; nobody connects the two quickly enough.

**4-week success criteria (from the brief):**

| Metric | Baseline | Target |
|---|---|---|
| RTO rate on pilot brands | 31% | **< 24%** |
| Re-attempt success | — | **> 70%** |
| Median time to resolve | desk calls, often after RTO | **< 2 hours** |

## 2. What the pilot must do

1. **Reach every NDR customer within 30 minutes** of the failed attempt, on chat, **in their language**.
2. **Fix what can be fixed:** a new delivery slot, a corrected address, or paying online (prepaid) instead of cash.
3. **Write the outcome into the TMS** so the courier app shows it on the next run.
4. **Let the desk see everything and take over any conversation.**

**Languages observed on the desk (kick-off, Fatima):** northern customers often reply in **Hinglish (Roman script)**; older customers in UP/Bihar write in **Hindi (Devanagari)**; Tamil Nadu customers mostly reply in **Tamil**; the remaining conversations are in **English**. Replies must sound human and brand-safe in all four.

## 3. Rules the desk and TMS actually enforce

| # | Rule | Source | Product consequence |
|---|---|---|---|
| R1 | **TMS is flaky** — returns 500s “a lot” and is slow | Karan / Ritu | Retry 5xx with backoff. Every request is rate-limited to **30 req/min per key** |
| R2 | **Never double-book a re-attempt** — a courier got the same shipment twice last quarter and couriers are penalised | Karan | Every write carries a deterministic `Idempotency-Key`; TMS dedupes on it. Verify after ambiguous failures before any retry |
| R3 | **NDR feed is paginated (50/page)**; webhooks drop events | Karan | Poll paginated feed; the webhook is optional, never the source of truth |
| R4 | **Re-attempts:** today to 3 days ahead (IST), **no Sundays**, slots **morning / afternoon / evening** | Brief | Validate dates before confirming; reject Sunday politely |
| R5 | **Address correction needs house number, landmark and pincode.** Pincodes are often wrong; TMS rejects unserviceable ones | Fatima / Karan | Parse full address, check `GET /v1/pincodes/{pin}` before writing, never send a rejected pincode |
| R6 | **COD not ready → switch to prepaid.** TMS sends the payment link. **Never offer discounts** (a 10% off promise got billed back to Dellivery) | Ritu / Karan | Prepaid flow only; incentive requests are politely refused; no refund/discount/free-delivery promises anywhere |
| R7 | **“I never ordered this”** — sometimes true, sometimes family ordered it. If the customer insists, mark RTO; don't fight | Ritu | Clarify once; on insistence confirm RTO |
| R8 | **No reply → one reminder, then the desk takes over.** “We don't spam” | Ritu / Fatima | One reminder after the delay; then hand off to ops. STOP cancels everything |
| R9 | **STOP is absolute.** Call the opt-out endpoint and never message again | Karan / Ritu | STOP honoured in every language/script; opt-out written to TMS; no reminder/handoff message ever follows |
| R10 | **No customer phone numbers or addresses in third-party AI logs** | Brief / Ritu / Fatima | PII masking + address redaction before any LLM call or log; templates author replies; raw phone never stored |
| R11 | **Desk needs visibility:** see every conversation, jump in, know how many were rescued | Ritu | Ops cockpit with live list, filters, timeline, takeover, rescued counts and **cost per rescued shipment** |
| R12 | **Finance needs a cost story:** cost per rescued shipment | Ritu | Cost per rescue = (messaging + LLM) / rescued shipments; target well under ₹10 |

## 4. Users and jobs to be done

| User | Job to be done | What “good” looks like |
|---|---|---|
| **Customer** (COD buyer) | Get the parcel on my terms, in my language, without being spammed or misled | Fast, natural replies; clear options; no empty promises; STOP works instantly |
| **NDR desk agent** (Fatima's team) | See every open conversation, take over the tricky ones, fix failed write-backs safely | Live queue with reason/language filters, full context, one-click takeover, safe retry |
| **Ops head** (Ritu) | Reduce RTO rate and prove the economics | Rescued count, RTO outcomes, median time to resolve, cost per rescue |
| **TMS engineer** (Karan) | No broken rate limits, no duplicate writes, clean idempotent API usage | 30/min respected, retries with backoff, zero double reschedules |
| **Brand / Legal** | No unauthorised promises, no PII leakage, no messages after STOP | Guarded copy, sanitised LLM payloads, opt-out recorded in TMS |

## 5. Scope and non-goals

**In scope (5-day pilot):** chat agent for the five NDR reason codes (`CUSTOMER_NOT_REACHABLE`, `COD_NOT_READY`, `CUSTOMER_REFUSED`, `FUTURE_DELIVERY_REQUESTED`, `ADDRESS_ISSUE`); four languages; TMS polling, pincode check and five write-backs (reattempt, address, prepaid, RTO, opt-out); reminder/handoff clock; ops cockpit; evaluation hooks and 300-conversation harness; voice-callback queue as a bonus; safety layer.

**Out of scope / deferred:** WhatsApp BSP onboarding and real telephony (the demo is a WhatsApp-style web client and the queue is provider-agnostic); refunds or returns beyond RTO; discount/promo engine (explicitly prohibited); multi-tenant admin/auth beyond an optional ops passcode; courier assignment logic (the TMS owns it).

**Assumptions:** the TMS sandbox mirrors the production contract described in the kick-off; one AWB maps to one NDR; the ops desk works in a browser; the four languages cover the pilot brands; a serviceable-pincode lookup is authoritative.

## 6. What we will measure

- **North star:** RTO rate on pilot brands (31% → < 24% in 4 weeks) and rescued shipments (re-attempt scheduled + address updated + prepaid switched).
- **Speed:** share of NDR conversations opened within 30 minutes; median time to resolve (< 2 h).
- **Agent quality:** outcome accuracy on the 300 gold conversations; reply/confirm handling; handoff rate; reminder recovery rate; opt-out handling.
- **Trust/safety:** duplicate reschedules (must be 0); rejected pincodes written (0); unsafe promises (0); raw phone numbers in messages/logs (0); messages after STOP (0); TMS 5xx handled (100%).
- **Economics:** cost per rescued shipment (messaging + LLM); share of conversations resolved without a human.

## 7. Key risks and mitigations

| Risk | Mitigation |
|---|---|
| TMS 5xx / lost write responses cause double reschedules | Deterministic idempotency keys, pending records persisted first, verify via GET, ops retry reuses the same key |
| PII reaches an LLM or logs | Local redaction, templates author replies, LLM classifies only, logs mask identifiers, encrypted TMS keys |
| Agent promises a discount/refund to save a return | System prompt + templates + regex refusal + `guardReply` post-check that replaces unsafe copy |
| Customer says STOP but clocks still fire | STOP sets `optedOut`, closes the conversation, writes opt-out, reminder/handoff tick skips it (tested) |
| Wrong address written / unserviceable pincode | Structured address parser, pincode serviceability check before write, confirm-before-write, rejected pincodes never written |
| Cellphone-free customers / abusive messages | Polite close on abuse, one clarification then RTO for “never ordered”, no spam |

## 8. Open questions for week 1

- Which TMS NDR feed fields are authoritative in production (vs the sandbox)?
- Is the 30 req/min limit per tenant key or per endpoint, and is the budget shared with the polling feed?
- What is the approved WhatsApp BSP template set for the four languages?
- Can the desk tolerate a shared queue, or should handoffs be assigned by brand/region?
- What is the true loaded cost per outbound message on the pilot brands?
