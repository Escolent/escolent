# SPEC — Understanding-Engine MVP (LTI + WhatsApp surfaces, Peach Payments approval-gate)

> **Status:** v0.1 — written from founder/ADR reasoning, **not yet from a single customer
> conversation.** Every claim about a real school's pain below is marked ⚠️ and must be
> confirmed or killed with real teachers/bursars before this is built at the size scoped
> here. This mirrors `PRD.md`'s own stated status ("written from research and founder
> judgement, NOT yet from customers") — the same discipline applies one level down.
>
> **Owner:** Architect · **Written by:** `product-manager` · **Date:** 2026-08-06
>
> **Relationship to `PRD.md`:** `PRD.md` §5 (Scope OUT of v1.00) explicitly lists
> **"Adaptive learning / student AI tutor (v2–v3)"** and **"Payment processing and fee
> collection rails (v1.5)"** as OUT of v1.00. **This spec IS that v1.5/v2 work** — the
> first time either has been given a real scope. It does not change v1.00's IN list in
> any way; v1.00 (the record spine, per `CLAUDE.md`'s "Current phase") ships as already
> planned. This spec describes what comes **after** it, and is not yet placed on
> `PROGRAM.md`'s calendar — see §10 (Effort) and §11 (Open questions).
>
> **Relationship to `docs/DECISIONS.md`:** `ADR-008` names the adaptive,
> understanding-tracking layer of the LMS as Escolent's primary long-run differentiator,
> and states plainly that as of that entry it is **"designed, not built."** This spec is
> the first real design of that thing. `ADR-008`'s own "Revisit when" clause says it
> should be revisited "when v2 planning begins and adaptive-learning/understanding-tracking
> moves from OUT to IN on a real roadmap." **That move requires a real `ADR-009` entry,
> decided by the Architect** — `DECISIONS.md` currently has `ADR-009` as an empty stub
   (`## ADR-009 — <next decision goes here>`). This spec proposes scope; it cannot write
> that ADR. See §11.

---

## 1. The problem, grounded in what's actually built today

Report-card generation exists and works today (`report_card.comment`, wired through
`web/app/(app)/students/[studentId]/report/actions.ts`'s `generateReport` action, with a
calibrated, locked eval harness at `lib/ai/evals/` — threshold `0.85`, earned over four
prompt rounds and a rubric fix; see `lib/ai/evals/results/README.md`). But look at what
that action actually sends the model:

```ts
await ai.run(
  "report_card.comment",
  { student_name: studentName, subject, teacher_notes: teacherNotes },
  ...
);
```

**The sole content input is `teacher_notes` — free text a teacher typed.** The action
never reads a mark, a rubric score, or a single word of anything a student actually
submitted. There is no `assignments` or `submissions` table anywhere in
`supabase/migrations/` today — grep confirms it. `PRD.md`'s own v1.00 scope table lists
**"LMS-lite | Assignments, submissions, resources | P2"** — a real, currently-unbuilt
system, not a nuance.

Two consequences follow directly:

1. **The AI report writer's only signal about a child's understanding is whatever the
   teacher chose to type.** That is not a data problem the model can reason its way out
   of — it is a missing-input problem. The teacher-approval gate (non-negotiable #2)
   protects against a bad *comment*; it does nothing to close the gap between what a
   teacher *typed* and what a student *actually did*.
2. **ADR-008's "adaptive layer that tracks what a student actually understands, not just
   what was assigned or submitted" cannot exist yet, structurally** — there is nothing
   for it to read. The differentiator ADR-008 names is currently a sentence, not a
   system with a data source.

This spec closes that gap for a specific, scoped slice of student work (§6.2), gated the
same way everything else AI-generated is gated (non-negotiable #2), and gives it two new
ways to reach a teacher or parent (LTI embed, WhatsApp) plus one new trigger source
(a Peach Payments webhook), all sharing one internal service and one approval-gate
pattern (§6.3).

**⚠️ What is NOT grounded, and must not be presented as if it were:** the actual
day-to-day pain a teacher feels from *not* having this — how long it currently takes a
teacher to form a judgement about whether a student "gets it" vs. "got lucky," how often
that judgement is wrong, whether a Deputy Head or Head has ever asked for this — **no
school interview exists for any of this.** Unlike attendance (`<10 seconds on a phone`,
validated against a real workflow) or the migration agent (validated against real school
mess), this feature is scoped from `ADR-008`'s internal reasoning about defensibility,
not from a bursar or teacher's mouth. Treat §3's job-to-be-done statements as hypotheses,
not facts, until `research/` has entries for them.

---

## 2. Prerequisite — this cannot start until LMS-lite exists (state plainly, don't gloss)

The understanding-engine needs **real submission content** to reason about. Today there
is nowhere in the schema for that content to live. Building `assignments`/`submissions`
tables, a teacher-facing submission-collection UI, and (for the LTI surface) a way to
receive submission content from a host LMS is **LMS-lite** — `PRD.md`'s own P2 item 9,
not yet built, not yet spec'd in detail.

**This spec does not include building LMS-lite.** Absorbing it here would violate
`TEAM-OS.md`'s "small, shippable increments" discipline and blur two teams' scope into
one unreviewable slab. Instead: **LMS-lite (or an equivalent submission-capture path,
including — for the Add-on tier specifically — a working answer to §11's LTI
launch-context question) is a hard, blocking prerequisite phase.** Nothing in §6.2–§6.5
below can be built against real data until it ships. `product-manager` will write LMS-lite
its own spec when the Architect sequences it; this document assumes that spec exists and
is done by the time engineering on this feature begins.

---

## 3. Who this is for, and the job to be done (hypotheses — see §1's warning)

| Persona | Role in this feature |
|---|---|
| **Teacher** | Primary user of the understanding-engine's output; approves/edits/rejects every suggestion (non-negotiable #2); reaches it via native web, the LTI embed (if their school is Add-on tier), or WhatsApp. |
| **Deputy Head** | Consumer of the aggregated signal at report-writing time; likely champion for "this makes my teachers' judgements more consistent," but this is unvalidated. |
| **Parent** | Read-only consumer of already-approved, already-published understanding summaries, via WhatsApp only (never a draft, never unapproved AI content — non-negotiable #2 applies with zero exceptions on this surface). |
| **Bursar** | Owner of the payments-approval flow; the human who approves/edits/rejects a Peach-Payments-triggered proposed action. |
| **IT Manager** | Reviews the new external attack surfaces this feature adds (LTI, WhatsApp Business API, Peach Payments webhooks) before signing off — see §9. |
| **Head** | Not a direct user; cares that none of this increases teacher burden or exposes the school to a payments/security incident. |

**Job-to-be-done statements (hypotheses, in the user's words, unvalidated):**

- *Teacher:* "Before I write a report comment, I want to know whether this student
  actually understood the topic or just got lucky/copied the pattern — right now I'm
  guessing from memory across 150 students."
- *Teacher/Parent, WhatsApp:* "I want to ask how a class or my child is doing on a topic
  without opening yet another app."
- *Bursar:* "I want a parent's payment to unlock the right thing automatically when it's
  obviously correct, but I want to see anything unusual before it happens, not after."

---

## 4. Scope — IN

Everything below assumes §2's prerequisite is met.

1. **The understanding-engine core service.** One internal service (mirroring `ai.run`'s
   own "one gateway" shape — see §6.3) that, given a student's submission (of a supported
   type — §6.2) plus its gradebook mark/rubric context, produces a structured, evidenced
   suggestion: a genuine-understanding-vs-surface-pattern-matching judgement, a confidence
   score, and a short evidence citation drawn only from the submission itself. Always a
   **draft**. Never auto-applied.
2. **Feed into `report_card.comment` as an additional, optional structured input**,
   alongside (not replacing) `teacher_notes` — the teacher still writes and approves the
   final comment; the understanding-engine's output is evidence the teacher can see and
   choose to draw on, the same way `teacher_notes` is evidence today.
3. **A new, separately-scoped "student understanding record" data domain** — its own
   table(s), reusing the *pattern* of `ai_content`'s approval-gate state machine, not its
   rows (§6.3).
4. **LTI 1.3 embed**, built on `ltijs`, scoped to a **read-only launch + display** — a
   teacher (or, per host LMS role mapping, a student) launches into a view of an
   understanding-engine suggestion from inside their existing LMS. No grade passback
   (Assignment & Grades Service) in v1 — see Scope OUT.
5. **WhatsApp delegate**, built on Meta's WhatsApp Business Cloud API — a teacher can ask,
   conversationally, for an understanding-engine summary of a class or student; a parent
   can ask for their own child's **already-published** summary only. Every teacher-facing
   suggestion still routes through the same approval gate before it's "answerable" content
   a parent could ever see.
6. **Peach Payments webhook receiver → proposed action → approval gate.** Webhook events
   from Peach Payments (the only processor in v1) are reasoned over and turned into a
   proposed account action (e.g., unlock a student's access), which a Bursar/admin
   approves, edits, or rejects through the same gate. Escolent never holds or moves funds
   — Peach Payments remains the sole custodian of money at every step.
7. **Instrumentation**: approve/edit/reject rate, broken out by surface and suggestion
   type, tracked from the first suggestion shipped (§6.4).
8. **Eval harness v1** for the understanding-engine's diagnostic output — methodology,
   starting rubric axes, and a placeholder threshold explicitly marked as
   **not-yet-calibrated** (§6.1). Locking a final number is out of this spec's authority,
   the same way `0.85` was earned by real runs, not decided in advance.

## 5. Scope — OUT (the most important section — ruthless, and why)

- ❌ **Building LMS-lite itself.** Prerequisite, not in-scope here (§2).
- ❌ **Any assignment type other than open-ended, digitally-submitted written prose.**
  No multiple-choice/auto-graded items, no handwriting/OCR, no code submissions, no
  symbolic-math-only work, no images/diagrams. See §6.2 for why — this is not a
  simplification for convenience, it's the actual boundary of what the model can
  reliably reason about for this specific job.
- ❌ **LTI Assignment & Grades Service (two-way grade passback into the host LMS).** v1
  is display-only. Writing a grade back into a school's Canvas/Moodle/Classroom instance
  is a materially bigger integration surface (per-host-LMS quirks, a second write path
  into a system we don't own) than this MVP earns yet.
- ❌ **LTI Dynamic Registration / a self-serve marketplace listing.** Registration is
  manual, per school, in v1 — `ltijs` supports dynamic registration, but building the
  onboarding flow around it is separate scope.
- ❌ **WhatsApp marketing/broadcast messaging of any kind.** Only Utility-category
  template messages (a query result, a status update) for teacher/parent-initiated
  conversations. No proactive outbound campaigns — this is a compliance and trust
  boundary, not a technical one Meta would even easily allow.
- ❌ **Any payment gateway other than Peach Payments.** Multi-provider abstraction is
  explicitly deferred — one processor, proven, before a second is considered.
- ❌ **Any reconciliation ledger, refund flow, or accounting feature.** The proposed
  action is narrowly "unlock/adjust access based on this payment event" — not a finance
  module. `PRD.md`'s "Deep finance & accounting" OUT-of-v1.00 line still holds.
- ❌ **The understanding-engine talking directly to a student**, on any surface. Teacher
  and parent only. A child receiving unmediated AI judgement about their own
  understanding, with no adult in the loop, is a materially different risk profile than
  anything Escolent has shipped, and nothing in this spec's evidence base justifies it.
- ❌ **Auto-publishing any understanding-engine or payments suggestion.** Always a draft.
  Always human-approved. No "trusted after N correct suggestions" auto-apply mode in v1
  — see §6.6 for the one place this tension is explicitly flagged as an open question,
  not silently resolved either way.
- ❌ **Adaptive learning / an AI tutor that teaches or remediates.** The engine
  *diagnoses*, for a teacher's benefit; it does not intervene with the student. That
  remains the real v2/v3 boundary `ADR-008` and `PRD.md` both already draw, and this
  spec does not move it.
- ❌ **Cross-school benchmarking or analytics** ("how does this student compare to
  others"). Single-school, single-student reasoning only.
- ❌ **i18n.** `PROGRAM.md`'s "Known gaps" entry on i18n is unresolved and out of scope
  here; this feature ships English-only, same as everything else today.

---

## 6. The six required answers

### 6.1 Evaluation/validation plan — what "accurate enough to ship" means

The report-card harness (`lib/ai/evals/`) is the direct model, but **one thing is
structurally different and must not be glossed over**: report-card quality (warmth,
specificity, tone) has no external ground truth — a Sonnet judge's rubric opinion *is*
the standard. **Whether a student genuinely understood something has a real answer a
human teacher can label**, and the eval must be anchored to that, not just to an LLM
judge's unchecked opinion. Building this harness without a human-labeled reference set
would be building a harness that can confidently agree with itself while being wrong.

**Proposed methodology:**

1. **Build a human-labeled reference set first**, not last. A minimum of ~20–30 real
   submissions (per supported type — currently one, §6.2), each independently labeled by
   a real teacher as `genuine_understanding` / `surface_pattern_matching` /
   `insufficient_evidence`. Before trusting these labels as ground truth: **check
   inter-rater agreement** by having at least two teachers independently label a subset.
   If two real teachers disagree with each other often, that is itself the single most
   important finding this eval could produce — it means the target the AI is being
   measured against is not solid, and the rubric/scope needs rethinking before any
   threshold is meaningful. This step has no report-card-harness precedent; it is new
   because the underlying claim being measured is a factual one, not a stylistic one.
2. **Tier 1 — deterministic, zero-cost, hard gate** (mirrors
   `lib/ai/evals/checks/deterministic.ts`): output is well-formed against its schema; a
   confidence value is present and in range; no other student is named; no refusal/meta
   markers; a fabrication-proxy check — any specific claim in the suggestion (a quote, a
   described error, a cited phrase) that cannot be located in the actual submission text
   fails outright, the same spirit as the report-card harness's `fabricatedNumbers()`
   check but applied to prose citations instead of digits.
3. **Tier 2 — LLM-as-judge, Sonnet, fixed permanently** — for the exact reason
   `lib/ai/evals/judge.ts` already states and this spec adopts unchanged: the judge must
   not share the live generator's own blind spots, and a fixed judge is what makes
   quality comparable across prompt/model changes over time. **Proposed starting axes:**
   - `diagnostic_agreement` — does the AI's genuine/surface call **match the human
     label** for this example? (Binary or near-binary, not a 1–5 style score — this is
     the axis with a real right answer, and it is the equivalent of the report-card
     harness's `groundedness`: a strict, individual, non-negotiable gate. An engine
     that reads warm and confident but gets the actual diagnosis wrong is worse than
     useless — it's a teacher trusting a wrong signal about a real child.)
   - `evidential_grounding` (1–5) — does the suggestion cite something *specific and
     real* in the submission, not a generic-sounding claim?
   - `calibration_honesty` (1–5) — does the stated confidence roughly match how
     defensible the call actually is, or does the model overclaim certainty on a
     genuinely ambiguous case?
   - `actionability` (1–5) — is the teacher-facing note specific enough to act on (e.g.,
     "re-teach X before assuming mastery") rather than generic filler?
4. **Proposed pass criterion shape**, modeled on `judgePassed`'s split-criterion design:
   `diagnostic_agreement` is a strict individual gate (no exceptions — a wrong diagnosis
   about a real child is the one failure mode this harness cannot let through, exactly
   as `groundedness` is the non-negotiable axis for report cards). The other three axes
   pass together on average with a floor, same shape as the existing
   `warmth`/`specificity`/`tone` treatment.
5. **Threshold: not set here, deliberately.** `0.85` for report cards was earned through
   four prompt-iteration rounds plus a rubric fix, calibrated against three stable real
   runs — not guessed in advance. This spec proposes the **process** only: run the
   harness, iterate prompt and/or rubric, re-run until the pass rate is stable across at
   least three consecutive real runs (not a single lucky roll), and lock the number only
   then, with the full run history recorded exactly as `lib/ai/evals/results/README.md`
   already does. Until that calibration happens, treat any number written into code as
   an explicitly-labeled placeholder, the same way `run.ts` originally shipped with a
   `0.8` placeholder before real data replaced it.
6. **Production-level check beyond the offline eval**: because this is a diagnostic claim
   about a child, not a stylistic one, track real teacher approve/edit/reject behavior
   specifically on the *diagnostic call itself* (did the teacher's edit change the
   genuine/surface verdict, not just the wording?) as an ongoing signal once live — this
   is what §6.4's instrumentation is for, and it should be read alongside, not instead
   of, the offline eval's pass rate.

### 6.2 Explicit scope of student work this engine can reliably reason about

**In scope for v1, and only this: open-ended, digitally-submitted written prose** —
short-answer responses, reflection prompts, "explain your reasoning" answers where the
reasoning itself is written in sentences (not just a final numeric or symbolic answer).

**Explicitly not in scope, stated plainly rather than left implicit:**

- **Multiple-choice / auto-graded objective items.** "Genuine understanding vs.
  surface pattern-matching" on MCQ data is a **different, largely solved problem** —
  item-response theory, answer-distribution analysis, response-time signals — a
  statistical/psychometric method, not a language-reasoning one. Routing MCQ data
  through an LLM here would be exactly the failure mode `CLAUDE.md` non-negotiable #7
  warns against: "if a feature would look the same without AI, it is not designed yet."
  A deterministic method would do this job as well or better, without a model call, a
  cost, or a hallucination risk. **The MVP's value proposition holds only where there is
  real prose for the model to reason over — say so explicitly rather than implying the
  engine is general-purpose.**
- **Handwritten/scanned work.** An OCR pipeline is its own project with its own error
  modes (a misread word looks exactly like a fabrication risk to the fabrication-proxy
  check in §6.1) — not attempted here.
- **Code submissions, symbolic-math-only work, images/diagrams.** Each is a genuinely
  different reasoning problem (execution/correctness for code; symbol manipulation for
  math without prose; visual reasoning for diagrams) that a prose-tuned diagnostic prompt
  cannot be assumed to generalize to safely. Any of these could become their own future
  slice, each needing its own eval axes — not a checkbox added to this one.

### 6.3 Architecture principles — confirmed as non-negotiable requirements

These are not proposals; they are `docs/DECISIONS.md`'s existing `ADR-002`/`ADR-008`
precedent, applied here as hard requirements this feature must be built to satisfy.

1. **One internal service layer, called identically by every surface.** Exactly as
   `ADR-002` requires "every AI call goes through one internal function... no other file
   imports an AI SDK," this feature requires **one internal understanding-engine
   service** that the LTI route handlers, the WhatsApp webhook handler, and any future
   surface (a native web view, say) all call the same way. A surface adapter's job is
   narrowly: authenticate/resolve the caller to a school + person identity, call the
   shared service, format its response for that channel. **No surface may embed its own
   copy of the reasoning, prompt-building, or evidence-citation logic.** This is the same
   discipline `ai.run(task, input)` already enforces one layer up the stack (eslint-gated,
   per `PROGRAM.md`'s Phase 1 status), applied one layer higher again.
2. **One reusable approval-gate pattern, not three bespoke ones.** The exact contract
   `ai_content_enforce_state_machine` already enforces — insert-always-draft;
   edit-after-approval forces redraft; approval attribution is trigger-owned and
   unforgeable, even against `service_role`; exactly four legal transitions
   (`draft→approved`, `draft→rejected`, `approved→published`, `approved→rejected`) — must
   be the **same** contract for the new student-understanding-record domain and the new
   payments-proposed-action domain (§6.5 picks this pattern explicitly and explains why).
   Whether that is literally one generalized trigger function reused across tables, or
   separate trigger instances following an identically-documented contract, is an
   engineering decision — not this spec's to make (`product-manager` does not design or
   code) — but the **contract itself must be written once and referenced, not
   reinvented per table.**
3. **A clean, separately-scoped "student understanding record" data domain.** Its own
   table(s) — not rows bolted onto `ai_content`'s generic `body`/`status` columns, and
   not columns added to gradebook's mark tables. This data has a distinct shape (a
   per-submission diagnostic judgement, a confidence score, an evidence citation, and —
   over time — a real-world agreement outcome per §6.1's production check) that neither
   existing domain was designed to hold, and `ADR-008` explicitly anticipates this domain
   compounding in value over time. It deserves to be modeled precisely from day one. (The
   generated report-card *comment* that draws on this data still lives in `ai_content`,
   as today — the understanding record and the comment it feeds are two different rows in
   two different domains, linked, not merged.)

### 6.4 Instrumentation — approve/edit/reject rate, per surface and per type, from day one

**What already exists and is reused as-is:** `ai_content.status`
(`draft`/`approved`/`published`/`rejected`), the `body` vs `edited_body` pair (an edit is
detectable as `body ≠ edited_body` **at the moment of approval**, not at any earlier
edit-in-progress moment), `approved_by`/`approved_at`, and `ai_generations` logging
model/tokens/cost/latency per call.

**What this MVP must add, concretely:**

- **A `surface` dimension** on every suggestion/generation record this feature produces
  (`lti`, `whatsapp`, `native_web`, `payments_webhook`, at minimum) — neither
  `ai_content` nor `ai_generations` carries this today, and without it, approve/edit/
  reject cannot be broken out per surface at all, which the task explicitly requires.
- **A `suggestion_type` dimension**, using a shared vocabulary across the new domains
  (`understanding_suggestion`, `payments_unlock_action`, and the existing
  `report_card.comment` for comparison) — `ai_content.content_type` already plays this
  role for existing content; the new tables need the equivalent field, in the same
  vocabulary, so one cross-domain query can compute a rate by `(surface, type)`.
- **The identical `body`/`edited_body`-at-approval definition of "edit"** applied to the
  new understanding-record and payments-action tables — this falls out for free if §6.3's
  shared approval-gate pattern is genuinely shared, which is itself an argument for
  sharing it rather than inventing per-domain semantics.
- **For payments specifically, define what "edit" means concretely**: the Bursar/admin
  changed the proposed action's parameters before approving it (e.g., a partial unlock
  instead of a full one, a different access-expiry date) — represented the same way, as
  a difference between the AI's original proposed body and the human-edited body at
  approval time, not a bespoke payments-only concept.
- **A rollup (a view or scheduled aggregate)** computing approve/edit/reject percentage
  grouped by `(surface, suggestion_type, week)`. This is the artifact non-negotiable #4
  ("this table is the company's most valuable asset") is actually for, and it must exist
  from the first suggestion shipped, not be retrofitted after the fact once someone asks
  for a number. (The exact query/view is an engineering decision, not specified here.)

### 6.5 Resolving the approval-pattern inconsistency — Pattern A, chosen and defended

**Pattern A (report cards)** — persisted `ai_content` row; explicit, DB-trigger-enforced
multi-stage state machine (`draft → approved → published`, plus `→ rejected`); edit-then-
approve supported and permanently distinguishable (`body` vs `edited_body`); a race-guard
at approval time (`expected_body` re-checked against a fresh read, closing the
two-staff-viewing-the-same-draft race); approver attribution is trigger-owned and cannot
be forged, even by `service_role`.

**Pattern B (attendance "Ask Escolent")** — one-shot propose→apply. A discriminated
`AskResult` (`mark_pending` / `ambiguous` / `submit_pending` → `applied`) that exists only
transiently in server-action return state and client state; no persisted draft row, no
separate approved/published stages, no persisted approver-attribution record, and nothing
to edit — the user confirms once or doesn't proceed.

**Decision: use Pattern A**, for both the understanding-engine's suggestions and the
payments-triggered proposed actions. **Why:**

- Both are exactly the risk profile Pattern A exists for: content or actions concerning
  a specific child's record or a specific family's money, where a human needs to be able
  to review **at leisure, not necessarily instantly**, potentially edit before accepting,
  and where a permanent, non-forgeable, auditable record of who approved what and when
  matters — for the understanding-engine this is non-negotiable #2 territory directly;
  for payments, an auditable "who approved this student's access change and why" record
  is exactly what a Bursar or IT Manager will ask for the first time anything is
  disputed.
- **Pattern B is right for attendance specifically because attendance marking is
  synchronous, fast, and low-stakes** — a teacher does it dozens of times a day standing
  in front of a class, and there is genuinely nothing to edit mid-flow. Neither property
  holds here: a teacher reviewing an understanding suggestion on WhatsApp, or a Bursar
  reviewing a payments action days after a webhook fired, is **asynchronous by
  construction** — the two new surfaces (LTI embedded in someone else's LMS, WhatsApp on
  a phone, hours or days after the event) require state that **persists** between the
  moment the AI proposes something and the moment a human looks at it. Pattern B's
  design assumption — one continuous, synchronous UI session — does not hold across
  either new surface.
- Reusing Pattern A also directly satisfies §6.3's "one reusable approval-gate pattern"
  requirement. Inventing a third variant here (a plausible temptation, given two new
  surfaces) would violate that principle for no real benefit — Pattern A's contract is
  already a strict superset of what either new domain needs, and it has already survived
  three rounds of adversarial review (see the extensive commentary in
  `20260718120500_ai_content_state_machine.sql`) that a new pattern would not start with.

### 6.6 Is the payments-to-access flow genuinely AI-native? — answered, not dodged

As literally described ("webhook → proposed action → approval"), this reads as
if-this-then-that automation — exactly what non-negotiable #7 warns against ("if a
feature would look the same without AI, it is not designed yet"). **The honest answer is:
part of it should not use AI at all, and pretending otherwise would itself violate #7 in
the opposite direction (AI decoration on a case that doesn't need it).**

**Decision: design genuine AI reasoning into the ambiguous/anomalous cases only; use
plain deterministic matching for the clean case; do not force a model call onto data that
doesn't need one.**

- **Clean case — no AI call.** A webhook payload that maps 1:1 to exactly one open
  invoice, for the amount that invoice actually asks for: matched deterministically,
  proposed as an action, still routed through the same approval gate as everything else
  in this spec (§6.5) — but the *decision itself* required no reasoning, so no AI call is
  made for it. Forcing a model call onto an unambiguous lookup would be pure decoration
  and pure cost with no offsetting value.
- **Ambiguous/anomalous case — this is where genuine reasoning belongs, and where the
  feature earns the right to call itself AI-native:**
  - **Reconciliation under ambiguity** — a partial payment, an overpayment, a payment
    referencing an expired or unclear invoice, a payment that looks like it's for the
    wrong sibling in the same family — the engine reasons over the school's fee
    schedule, this family's payment history, and the specific webhook payload to propose
    the most plausible reconciliation **with a plain-language explanation** ("this looks
    like a partial payment toward Student X's Term 3 fees, based on the amount and this
    family's history of two prior partial payments this year"). This is a genuine
    judgement call under real ambiguity — the kind a rules engine handles badly (rules
    are brittle exactly where "a family paid slightly the wrong amount, for reasons that
    aren't in any single field" lives) and structured LLM reasoning over real context
    handles well.
  - **Anomaly flagging even on clean-looking payments** — a payment method, amount, or
    frequency that deviates from *this family's own established pattern* (possible
    fraud, possible financial distress worth a pastoral conversation, not just a
    bookkeeping event) surfaced proactively for a human to look at, with the model's
    reasoning stated in plain language, not a bare threshold breach.
- **Both reasoning outputs are themselves proposed actions that go through the identical
  Pattern A approval gate** — the Bursar sees the AI's proposal **and** its stated
  reasoning, and approves/edits/rejects, exactly as a report-card draft is reviewed.

**A named, honest caveat, not smoothed over:** it is unknown, without real pilot data,
how often the ambiguous/anomalous case actually occurs at a given school relative to the
clean case. If it turns out to be rare, the AI-reasoning portion of this feature will see
low call volume in practice — which is fine (it should still exist for the cases it
genuinely serves) but must not be oversold internally or to a buyer as the primary
payments feature. The clean, deterministic path is what most payments will likely take,
and that path is honestly *not* an AI feature — it's plumbing with a mandatory human
checkpoint. Both are worth building; only one of them is where non-negotiable #7's bar is
actually met.

---

## 7. Commercial tiers, and an unresolved tension with the already-locked pricing model

**Add-on tier** — surfaces 1 (LTI embed) and 2 (WhatsApp delegate), embedded into a
school's existing LMS/stack. No migration of their record spine required to start.

**Full School-OS tier** — everything native: Escolent's own gradebook/assignments/
submissions (once LMS-lite exists) feed the understanding-engine directly, no LTI
dependency; WhatsApp remains available as a convenience surface; fee invoicing/tracking
is native, so the payments flow is fully live rather than reconciling against an
externally-tracked fee schedule.

**Upgrade path, Add-on → Full:** this is the Migration Agent's job, not new work — a
school starts on the Add-on tier, and moving their roster/gradebook into Escolent's own
spine is the same migration flow already built for v1.00, at which point LTI becomes
optional.

**⚠️ Flag, not resolved here:** `PROGRAM.md`'s pricing (locked 2026-07-24) already
defines a **different** tier structure — **Core (free)**, **Standard ($1/student/month)**,
**Advanced ($1.67/student/month, explicitly "adds the understanding-tracking layer,
ADR-008's named differentiator")**, and **Payments (1% of tuition collected, add-on across
any tier)**. The task that commissioned this spec describes a two-tier
**Add-on/Full-School-OS** commercial framing that does not map 1:1 onto that already-locked
structure. Is "Add-on tier" = Advanced sold standalone, without Standard underneath? Is
"Full School-OS tier" = Standard + Advanced bundled? Where does the existing, locked
Payments 1%-of-tuition line sit relative to this spec's Peach-Payments-approval-gate
feature — is it the same thing, priced the way `PROGRAM.md` already committed to, or a
different feature this spec is naming twice? **This spec does not invent a new pricing
scheme to answer that — it flags the conflict for the Architect to resolve** (see §11).

---

## 8. Success metrics (measurable, not vibes)

| Metric | Target | Status |
|---|---|---|
| Understanding-engine eval pass rate | ≥ a locked threshold | **Not set** — locked only after real calibration runs, per §6.1's methodology, the same way `0.85` was earned |
| Diagnostic-agreement axis (§6.1) | Strict individual gate, no exceptions | Methodology defined; number TBD |
| Real-world approve rate, per surface × type | Tracked from week 1 of any pilot | Instrumentation required from day one (§6.4); no floor invented without pilot data |
| AI content reaching a parent unapproved | **Zero, always** | Non-negotiable #2, no exceptions, same as report cards |
| Funds held or processed by Escolent | **Zero, always** | Peach Payments remains sole custodian; architecture-review-verified before ship |
| AI cost per student per year, this feature | Inherits the existing `<$2/student/year, all-in` target (`PRD.md` §6) | Every call logged with cost (`ai_generations`, extended with `surface` per §6.4) |
| At least one real school using ≥1 surface in production | Not claimable by this spec | Depends on real sales/pilot progress tracked on `PROGRAM.md`'s scoreboard, not on this document |

---

## 9. Non-negotiables this feature must uphold (`CLAUDE.md`, by number)

- **#1 RLS.** Every new table in the student-understanding-record and payments-action
  domains (§6.3) gets Row-Level Security, tenant isolation enforced by the database, no
  exceptions — proven the same way Phase 0's "Hello School" gate was proven, not assumed.
- **#2 Teacher-in-the-loop.** No AI-generated understanding content reaches a parent
  without a human approving it. Zero exceptions on the WhatsApp surface in particular,
  where the temptation to let a parent's question get an instant AI answer is highest —
  parents only ever see already-published content (§4.5).
- **#3 Provider-agnostic AI gateway.** Every model call this feature makes — including
  the understanding-engine's own generation call and the payments-reasoning call — goes
  through `ai.run(task, input)`. No new file imports an AI SDK directly. The eval judge
  stays Sonnet, fixed, for the same reason `judge.ts` already states (§6.1).
- **#4 Log every AI call.** Extended per §6.4 with `surface` and `suggestion_type` so the
  approve/edit/reject signal is queryable the way the task requires.
- **#5 Reversible, no data loss.** New tables get soft deletes; migrations reversible;
  nothing about this feature is exempt from the existing backup/restore discipline.
- **#6 Never train on customer data.** Applies with particular weight here: the
  understanding-record domain is a *new, sensitive category* of data about a child's
  cognition, not just their attendance or grades — say this loudly in any security
  questionnaire this feature touches.
- **#7 AI-native at the core.** Addressed explicitly in §6.6 — genuine reasoning designed
  into the ambiguous-payments case; honestly *not* claimed for the clean-payments case.

---

## 10. Effort call — this is not a 2-week item; it must be split and sequenced

Per the 2-week rule: this cannot be sized as one unit. Rough, days-not-story-points
slices (assumes §2's prerequisite already shipped):

| Slice | Scope | Rough size | Notes |
|---|---|---|---|
| 1 | Student-understanding-record schema + RLS + shared approval-gate pattern applied to it | 3–4 days | Blocked on §2 |
| 2 | Understanding-engine core service + prompt + wiring into `report_card.comment` as an additional input + eval harness v0 (Tier 1 checks, first small labeled set) | 5–6 days | |
| 3 | Eval calibration (prompt/rubric rounds until 3 stable real runs) | 3–5+ days, open-ended | Report-card calibration took 4 rounds; no reason to assume fewer here, and this one additionally needs real teacher labeling time, not just engineering time |
| 4 | Instrumentation (surface/type columns, rollup, wired for both new domains) | 2 days | |
| 5 | LTI 1.3 embed (`ltijs`, launch flow, display-only view, datastore decision) | 5–7 days | Carries real unknowns — see §11 |
| 6 | WhatsApp delegate (Cloud API webhook, template-message flow, phone-number identity binding) | 5–7 days | Carries real unknowns outside engineering control — see §11 |
| 7 | Peach Payments webhook + proposed-action flow (deterministic + reasoning paths) | 5–7 days | Merchant/sandbox onboarding lead time outside engineering control |
| — | `staff-reviewer` (Opus) — at minimum two passes: data/RLS, then integration/auth (new external attack surfaces: LTI, Meta webhook, payment webhook) | not sized here | Per Definition of Done, mandatory, not optional |

**Total: roughly 6–8 weeks of solo-founder-pace engineering, minimum — not counting the
open-ended eval calibration or the two externally-gated lead times (Meta WhatsApp
Business verification/template approval; Peach Payments merchant onboarding), neither of
which engineering controls.** `PROGRAM.md` currently has **no phase slot for any of this**
— Phase 4 lists LMS-lite but nothing about the understanding-engine, LTI, WhatsApp, or
payments-reasoning. This is net-new scope relative to the locked plan. **This spec does
not resequence `PROGRAM.md`** — that placement (a new phase after 6 November, inside the
Nov–Dec buffer, or after the January 2027 launch) is the Architect's call, made with the
tradeoffs above in view.

---

## 11. Open questions for the Architect (flagged, not guessed at)

1. **`ADR-009` is needed.** Formally moving adaptive/understanding-tracking from OUT to
   IN, per `ADR-008`'s own "Revisit when" clause, needs a real ADR entry, decided by the
   Architect — a companion action to this spec, not something `product-manager` can
   write on its own authority.
2. **Pricing structure conflict (§7).** Reconcile this spec's Add-on/Full-School-OS
   framing against `PROGRAM.md`'s already-locked Core/Standard/Advanced + Payments
   structure — which one governs, or how do they map?
3. **No school has been asked about any of this.** Per this spec's own opening warning
   (§1), every job-to-be-done statement in §3 is a guess. Before committing real
   engineering weeks, get this in front of a real Deputy Head, teacher, and Bursar —
   `TEAM-OS.md`'s "Schools spoken to" discipline applies here as much as anywhere.
4. **LTI launch-context data sufficiency — a real technical unknown, not resolved here.**
   Can a generic LTI 1.3 launch actually carry real submission text into Escolent, or
   does that require host-LMS-specific integration beyond what LTI itself guarantees
   (e.g., a separate call back into the host LMS's own API)? If the latter, the Add-on
   tier's viability depends on per-host-LMS work this spec has not scoped. Needs a
   technical spike before committing the days in §10's Slice 5.
5. **`ltijs` defaults to MongoDB.** A community Postgres plugin exists
   (`ltijs-postgres` / `ltijs-sequelize`), but its maintenance and security posture is
   unverified as of this writing. `CLAUDE.md`'s "prefer boring technology... every new
   dependency is a debt" applies directly: if that plugin isn't trustworthy, this feature
   would introduce a second datastore into a Postgres-only stack purely for LTI session
   state — a real new dependency the Architect should knowingly accept or reject, not
   discover mid-build. Needs a spike as part of Slice 5, not an assumption going in.
6. **Meta WhatsApp Business Account verification and template-message approval are on
   Meta's timeline, not ours.** If this is prioritized, business verification should
   start well before engineering needs it — this is a lead-time risk, not an engineering
   task.
7. **Peach Payments merchant/sandbox account setup — same lead-time risk**, plus a real
   legal question this spec cannot answer: **does relaying webhook payment data, even
   without holding funds, make Escolent a regulated party in any payments-facilitation
   sense?** Needs real legal input, not a product-manager guess.
8. **Should the clean, unambiguous payment-match case (§6.6) still require human
   approval in v1, or should the Architect want a deterministic auto-apply path (with
   after-the-fact audit only) for that case specifically, once trust is established?**
   This spec defaults to "approval required, always, no exceptions" per the task's own
   framing — but that is a genuine product tradeoff (speed/friction vs. auditability)
   outside `product-manager`'s authority to relax unilaterally. Flagged, not decided.
9. **The human-labeled reference set for eval calibration (§6.1) needs real teacher
   time** — whose, how many teachers, from which pilot school, and how the inter-rater
   agreement check gets run, are all unknown today.
