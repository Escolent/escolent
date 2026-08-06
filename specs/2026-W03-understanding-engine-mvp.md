# PRD — Understanding-Engine MVP
### (LTI embed + WhatsApp delegate surfaces, Peach Payments approval-gate)

---

## 1. Document control

| Field | Value |
|---|---|
| **Title** | Understanding-Engine MVP — LTI + WhatsApp surfaces, Peach Payments approval-gate |
| **Status** | v0.2 — restructured into full-PRD format, **same evidence base as v0.1**. Still written from founder/ADR reasoning, **not yet from a single customer conversation**. Every claim about a real school's pain is marked ⚠️ and must be confirmed or killed with real teachers/bursars before this is built at the size scoped here. This mirrors `PRD.md`'s own stated status ("written from research and founder judgement, NOT yet from customers") — the same discipline applies one level down. |
| **Doc type** | Feature PRD — a v1.5/v2 slice, sits below `PRD.md` (v1.00 record spine) |
| **Owner** | Architect (Tychique N'shole) — final decision authority per `CLAUDE.md` |
| **Author** | `product-manager` |
| **Date written** | 2026-08-06 (v0.1) · restructured 2026-08-06 (v0.2, no new facts added) |
| **Reviewers / stakeholders** | Architect (decides) → `product-designer` (flow/UI, next) → `fullstack-ai-engineer` (build) → `staff-reviewer` (Opus, mandatory two-pass attack per §10 Effort) |
| **Related docs** | `PRD.md` (v1.00 scope, §5 Scope OUT lists this work as v1.5/v2 — see §2 below); `DECISIONS.md` ADR-002 (AI gateway), ADR-003 (LMS: absorb before replacing), ADR-008 (LMS adaptive layer = primary differentiator), ADR-009 (empty stub — this PRD proposes scope for it, does not write it); `TEAM-OS.md` §4 (Definition of Done), §7 (data protection / no real student data in dev); `PROGRAM.md` (pricing lock 2026-07-24, phase plan); `lib/ai/evals/` (harness this PRD's eval plan is modeled on) and `lib/ai/evals/results/README.md` (real calibration history); `web/app/(app)/students/[studentId]/report/actions.ts` (`generateReport`, the real gap this PRD closes); `supabase/migrations/20260718120500_ai_content_state_machine.sql` (the approval-gate contract this PRD reuses); `web/app/(app)/attendance/actions.ts` / `web/lib/attendance/assistant.ts` / `web/app/(app)/attendance/ask-state.ts` (Pattern B, the rejected alternative, named in §9.5) |

---

## 2. Executive summary / TL;DR

Escolent's report-card AI writer today has exactly one content input: `teacher_notes`,
free text a teacher types. It never reads a mark, a rubric score, or anything a student
actually submitted — because there is no `assignments`/`submissions` schema yet
(confirmed: no such table exists in `supabase/migrations/` today). This means ADR-008's
named long-run differentiator — "an adaptive layer that tracks what a student actually
understands" — is currently a sentence in `DECISIONS.md`, not a system with a data
source to read from.

This PRD scopes the **first real design** of that layer: a single internal
understanding-engine service that reasons over a student's actual written submission
(one supported type only — open-ended prose, §8.2) plus its gradebook context, and
produces a draft, evidenced, human-approved diagnostic judgement — genuine understanding
vs. surface pattern-matching. That judgement becomes an optional additional input to
`report_card.comment` (alongside, never replacing, `teacher_notes`), and is exposed
through two new access surfaces (an LTI 1.3 embed for schools not yet migrated onto
Escolent's own gradebook, and a WhatsApp delegate for teachers and parents), plus one new
trigger source (a Peach Payments webhook feeding a payments-approval flow that shares the
same underlying approval-gate pattern).

**Why now:** not schedule pressure — no school has asked for this (⚠️ see §1's status
banner and §19). It is scoped now because ADR-008 names it as the defensibility bet and
`ADR-008`'s own "Revisit when" clause calls for real scoping when v2 planning begins.
This is that scoping exercise, done honestly, with every unproven claim flagged rather
than smoothed over.

**What this is not:** it is not a change to v1.00's IN list (`CLAUDE.md`'s "Current
phase" — the record spine ships as already planned). It is not a tutor that talks to
students (§8, Scope OUT). It is not a second payments processor, a finance/accounting
module, or an i18n effort. It is not yet placed on `PROGRAM.md`'s calendar — see §17. And
critically, it is not yet buildable at all: it is blocked on LMS-lite (`PRD.md`'s P2 item
9), which does not exist today (§3, §12).

---

## 3. Background & problem statement

Report-card generation exists and works today. `report_card.comment` is wired through
`web/app/(app)/students/[studentId]/report/actions.ts`'s `generateReport` action, backed
by a calibrated, locked eval harness at `lib/ai/evals/` — threshold **0.85**, earned over
four prompt-iteration rounds and one rubric fix (see `lib/ai/evals/results/README.md`).
But look at what that action actually sends the model:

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

This PRD closes that gap for a specific, scoped slice of student work (§8.2), gated the
same way everything else AI-generated is gated (non-negotiable #2), and gives it two new
ways to reach a teacher or parent (LTI embed, WhatsApp) plus one new trigger source (a
Peach Payments webhook), all sharing one internal service and one approval-gate pattern
(§8.3).

**⚠️ What is NOT grounded, and must not be presented as if it were:** the actual
day-to-day pain a teacher feels from *not* having this — how long it currently takes a
teacher to form a judgement about whether a student "gets it" vs. "got lucky," how often
that judgement is wrong, whether a Deputy Head or Head has ever asked for this — **no
school interview exists for any of this.** Unlike attendance (`<10 seconds on a phone`,
validated against a real workflow) or the migration agent (validated against real school
mess), this feature is scoped from ADR-008's internal reasoning about defensibility, not
from a bursar or teacher's mouth. Treat §6's job-to-be-done statements and §7's user
stories as hypotheses, not facts, until `research/` has entries for them.

---

## 4. Goals & objectives

### Business goals
- Give ADR-008's named long-run differentiator (the adaptive, understanding-tracking LMS
  layer) its first real data source and a shippable, scoped MVP — moving it from
  "designed, not built" toward built, deliberately, for one narrow slice of student work.
- Create two new access surfaces (LTI, WhatsApp) that let a school adopt the
  understanding-engine **before** migrating its record spine to Escolent (the Add-on
  tier, §16) — a possible wedge into schools not ready for a full migration. ⚠️ Unvalidated
  as a go-to-market motion; no school has confirmed this removes an adoption barrier.
- Give the Bursar persona a first AI-native payments feature that is honest about which
  part of it is actually AI (§8.6) — a defensible answer to "why does this cost more than
  a rules engine" that doesn't overclaim.

### User goals
- **Teacher:** see evidence drawn from a student's actual submitted work, not just their
  own memory, before writing a report comment — while remaining fully in control of what
  the comment says (§7.1).
- **Bursar:** see anomalous or ambiguous payment events explained in plain language and
  approve/edit/reject the proposed account action, instead of manually reconciling
  webhook payloads against a fee schedule (§7.3).
- **IT Manager:** be able to review a bounded, well-defined set of new external attack
  surfaces (LTI, WhatsApp Business Cloud API, Peach Payments webhooks) with a clear
  answer on data flow and tenant isolation before signing off (§10, §12).

### Non-goals (explicit — see §8 for the full ruthless list)
- This PRD does **not** build LMS-lite. It is a hard, blocking prerequisite (§12), not
  in scope here.
- This PRD does **not** build a tutor, remediation tool, or anything that talks to a
  student directly. Teacher and parent only, always mediated.
- This PRD does **not** resolve the pricing-tier conflict with `PROGRAM.md` (§16), write
  `ADR-009` (§19), or set a final eval pass threshold (§13). These are named as open
  decisions for the Architect, not silently resolved by this document.

---

## 5. Success metrics / KPIs

| Metric | Target | How measured | Owner |
|---|---|---|---|
| Understanding-engine eval pass rate | **Not set** — locked only after real calibration runs, per §13's methodology, the same way `0.85` was earned for report cards (four rounds, three stable real runs) | `lib/ai/evals`-style harness run against the human-labeled reference set | `fullstack-ai-engineer` builds the harness; `product-manager` owns the calibration process record |
| `diagnostic_agreement` axis (§13) | Strict individual gate, no exceptions — must match the human label | Tier 2 LLM-judge score vs. human-labeled reference set | Same as above |
| Real-world approve/edit/reject rate, per `(surface, suggestion_type)` | Tracked from week 1 of any pilot; **no floor invented without pilot data** | Rollup view over the new instrumentation columns (§14) | `product-manager` (quality review), `fullstack-ai-engineer` (pipeline) |
| AI content reaching a parent unapproved | **Zero, always** | Non-negotiable #2 architecture guarantee — same DB-trigger-enforced gate as report cards, verified in `staff-reviewer`'s pass | `staff-reviewer` |
| Funds held or processed by Escolent | **Zero, always** | Peach Payments remains sole custodian; architecture-review-verified before ship | `staff-reviewer`, Architect |
| AI cost per student per year, this feature | Inherits the existing `<$2/student/year, all-in` target (`PRD.md` §6) | Every call logged with cost via `ai_generations`, extended with `surface` (§14) | `product-manager` (worklog), per Definition of Done |
| At least one real school using ≥1 surface in production | **Not claimable by this PRD** | Depends on real sales/pilot progress tracked on `PROGRAM.md`'s scoreboard, not on this document | Architect / sales |

⚠️ No numeric target in this table that isn't explicitly marked "not set"/"TBD" is a
guess — every blank is blank on purpose, per the source doc's own discipline of not
inventing numbers a real calibration run hasn't earned yet.

---

## 6. Target users & personas

Pulled from `CLAUDE.md`'s six personas, scoped to which ones this MVP actually touches:

| Persona | Touches this MVP how |
|---|---|
| **Teacher** | Primary user of the understanding-engine's output. Approves/edits/rejects every suggestion (non-negotiable #2). Reaches it via native web, the LTI embed (Add-on-tier schools), or WhatsApp. |
| **Deputy Head** | Consumer of the aggregated signal at report-writing time. Likely champion for "this makes my teachers' judgements more consistent" — **unvalidated** (⚠️ §1, §19). |
| **Parent** | Read-only consumer of already-approved, already-published understanding summaries, via WhatsApp only. Never a draft, never unapproved AI content — non-negotiable #2 applies with zero exceptions on this surface. |
| **Bursar** | Owner of the payments-approval flow. Approves/edits/rejects every Peach-Payments-triggered proposed action. Economic buyer for the Payments commercial line (§16). |
| **IT Manager** | Reviews the three new external attack surfaces this feature adds (LTI, WhatsApp Business Cloud API, Peach Payments webhooks) before sign-off — see §10, §12. |
| **Head** | Not a direct user of this feature. Cares that it doesn't increase teacher burden or expose the school to a payments/security incident. Indirect stakeholder only. |

**Job-to-be-done statements (hypotheses, in the user's own words, unvalidated — ⚠️ §1):**

- *Teacher:* "Before I write a report comment, I want to know whether this student
  actually understood the topic or just got lucky/copied the pattern — right now I'm
  guessing from memory across 150 students."
- *Teacher/Parent, WhatsApp:* "I want to ask how a class or my child is doing on a topic
  without opening yet another app."
- *Bursar:* "I want a parent's payment to unlock the right thing automatically when it's
  obviously correct, but I want to see anything unusual before it happens, not after."

---

## 7. User stories / use cases

Grounded in §6's personas and the mechanics designed in §8–§9. Acceptance criteria are
stated only where the source design gives enough to state one honestly — where it
doesn't, that is flagged rather than invented.

### 7.1 Teacher — report-writing evidence (core surface, any tier)

> **As a** teacher, **I want to** see a structured, evidenced diagnostic suggestion about
> whether a student genuinely understood a topic or pattern-matched their way through it,
> **so that** my report comment reflects what actually happened, not just what I
> remember.

**Acceptance criteria:**
- Given a student has a supported submission (§8.2 — open-ended written prose only) and
  its gradebook mark/rubric context, the understanding-engine produces a draft suggestion
  containing: a genuine-vs-surface judgement, a confidence score, and an evidence
  citation drawn only from the submission text (§9, FR-UE-1).
- The suggestion never auto-populates or auto-submits `report_card.comment` — it is
  additional evidence a teacher can see and choose to draw on, exactly as `teacher_notes`
  is today (§9, FR-UE-2).
- The teacher can approve, edit, or reject the suggestion before it is considered
  "seen"/usable evidence, through the same state machine that gates `report_card.comment`
  today (§9, FR-CORE-2).
- No fabricated evidence: any specific claim (a quote, a described error, a cited phrase)
  that cannot be located in the actual submission text fails Tier 1 of the eval
  automatically and must not reach a teacher as a passing suggestion (§13).

### 7.2 Teacher/Parent — WhatsApp delegate

> **As a** teacher, **I want to** ask, conversationally on WhatsApp, for an
> understanding-engine summary of a class or a student, **so that** I don't have to open
> a separate app to get a quick read before a parent call or a report cycle.

> **As a** parent, **I want to** ask WhatsApp for my own child's already-published
> understanding summary, **so that** I get an update without downloading yet another app.

**Acceptance criteria:**
- A teacher's WhatsApp query can surface a **draft** suggestion, but that suggestion
  still must pass through the approval gate before it becomes "answerable" content a
  parent could ever see (§9, FR-WA-2).
- A parent's WhatsApp query can only ever return **already-published, already-approved**
  content — never a draft, never unapproved AI output, with zero exceptions (non-negotiable
  #2; §9, FR-WA-3).
- Only Utility-category WhatsApp template messages are used (query result / status
  update) — no proactive outbound campaigns, no marketing/broadcast messaging of any kind
  (§8, Scope OUT).
- ⚠️ Not specified in the source design and not invented here: exact conversational UX,
  identity-binding flow for a parent's phone number, or session/consent mechanics.
  These are `product-designer`'s and `fullstack-ai-engineer`'s to define against §15's UX
  requirements and §12's architecture requirements — this story states the guarantee the
  build must uphold, not the screen.

### 7.3 Bursar — payments approval

> **As a** Bursar, **I want to** see a Peach-Payments-triggered proposed account action
> — with the AI's plain-language reasoning attached when the case was ambiguous — **so
> that** I can approve, edit, or reject it before any student's access changes, instead
> of manually reconciling webhook payloads by hand.

**Acceptance criteria:**
- A webhook payload that maps 1:1 to exactly one open invoice for the exact amount owed
  is matched **deterministically, with no AI call**, and still routed through the same
  approval gate as every other proposed action (§9, FR-PAY-1 — the honest exception, see
  §8.6).
- An ambiguous or anomalous payment (partial payment, overpayment, unclear invoice
  reference, pattern deviation from this family's own history) triggers a genuine AI
  reasoning call that produces a plain-language explanation alongside the proposed action
  (§9, FR-PAY-2).
- The Bursar can edit the proposed action's parameters (e.g., a partial unlock instead of
  a full one, a different access-expiry date) before approving — this "edit" is
  represented identically to every other domain's edit-at-approval-time definition (§14).
- Escolent never holds or moves funds at any point in this flow — Peach Payments remains
  sole custodian, verified by `staff-reviewer` before ship (§5, §10).

### 7.4 IT Manager — security review (gating, not a feature)

> **As an** IT Manager, **I want to** understand exactly what new external systems can
> reach our school's data (LTI launches from a host LMS, WhatsApp Business Cloud API
> webhooks, Peach Payments webhooks) and how tenant isolation holds across all three,
> **so that** I can sign off without discovering a gap after go-live.

**Acceptance criteria:**
- Every new table in the student-understanding-record and payments-action domains has
  Row-Level Security, proven the same way Phase 0's "Hello School" gate was proven — not
  assumed (§10, non-negotiable #1).
- `staff-reviewer` (Opus) runs at minimum two dedicated passes — data/RLS, then
  integration/auth for the three new external attack surfaces — before this feature is
  considered done (§17, Definition of Done).
- ⚠️ Not answered here, flagged for real legal input: whether relaying Peach Payments
  webhook data, even without holding funds, makes Escolent a regulated party in any
  payments-facilitation sense (§19, item 7).

---

## 8. Scope

Everything below assumes §12's LMS-lite prerequisite is met.

### 8.1 Scope — IN

1. **The understanding-engine core service.** One internal service (mirroring `ai.run`'s
   own "one gateway" shape — §12) that, given a student's submission (of a supported
   type — §8.2) plus its gradebook mark/rubric context, produces a structured, evidenced
   suggestion: a genuine-understanding-vs-surface-pattern-matching judgement, a
   confidence score, and a short evidence citation drawn only from the submission itself.
   Always a **draft**. Never auto-applied.
2. **Feed into `report_card.comment` as an additional, optional structured input**,
   alongside (not replacing) `teacher_notes` — the teacher still writes and approves the
   final comment; the understanding-engine's output is evidence the teacher can see and
   choose to draw on, the same way `teacher_notes` is evidence today.
3. **A new, separately-scoped "student understanding record" data domain** — its own
   table(s), reusing the *pattern* of `ai_content`'s approval-gate state machine, not its
   rows (§12).
4. **LTI 1.3 embed**, built on `ltijs`, scoped to a **read-only launch + display** — a
   teacher (or, per host LMS role mapping, a student) launches into a view of an
   understanding-engine suggestion from inside their existing LMS. No grade passback
   (Assignment & Grades Service) in v1 — see Scope OUT.
5. **WhatsApp delegate**, built on Meta's WhatsApp Business Cloud API — a teacher can ask,
   conversationally, for an understanding-engine summary of a class or student; a parent
   can ask for their own child's **already-published** summary only. Every teacher-facing
   suggestion still routes through the same approval gate before it's "answerable"
   content a parent could ever see.
6. **Peach Payments webhook receiver → proposed action → approval gate.** Webhook events
   from Peach Payments (the only processor in v1) are reasoned over and turned into a
   proposed account action (e.g., unlock a student's access), which a Bursar/admin
   approves, edits, or rejects through the same gate. Escolent never holds or moves
   funds — Peach Payments remains the sole custodian of money at every step.
7. **Instrumentation**: approve/edit/reject rate, broken out by surface and suggestion
   type, tracked from the first suggestion shipped (§14).
8. **Eval harness v1** for the understanding-engine's diagnostic output — methodology,
   starting rubric axes, and a placeholder threshold explicitly marked as
   **not-yet-calibrated** (§13). Locking a final number is out of this PRD's authority,
   the same way `0.85` was earned by real runs, not decided in advance.

### 8.2 Explicit scope of student work this engine can reliably reason about

**In scope for v1, and only this: open-ended, digitally-submitted written prose** —
short-answer responses, reflection prompts, "explain your reasoning" answers where the
reasoning itself is written in sentences (not just a final numeric or symbolic answer).

**Explicitly not in scope, stated plainly rather than left implicit:**

- **Multiple-choice / auto-graded objective items.** "Genuine understanding vs. surface
  pattern-matching" on MCQ data is a **different, largely solved problem** —
  item-response theory, answer-distribution analysis, response-time signals — a
  statistical/psychometric method, not a language-reasoning one. Routing MCQ data through
  an LLM here would be exactly the failure mode `CLAUDE.md` non-negotiable #7 warns
  against: "if a feature would look the same without AI, it is not designed yet." A
  deterministic method would do this job as well or better, without a model call, a
  cost, or a hallucination risk. **The MVP's value proposition holds only where there is
  real prose for the model to reason over — say so explicitly rather than implying the
  engine is general-purpose.**
- **Handwritten/scanned work.** An OCR pipeline is its own project with its own error
  modes (a misread word looks exactly like a fabrication risk to the fabrication-proxy
  check in §13) — not attempted here.
- **Code submissions, symbolic-math-only work, images/diagrams.** Each is a genuinely
  different reasoning problem (execution/correctness for code; symbol manipulation for
  math without prose; visual reasoning for diagrams) that a prose-tuned diagnostic prompt
  cannot be assumed to generalize to safely. Any of these could become their own future
  slice, each needing its own eval axes — not a checkbox added to this one.

### 8.3 Scope — OUT (the most important section in this PRD — ruthless, and why)

- **Building LMS-lite itself.** Prerequisite, not in-scope here (§12).
- **Any assignment type other than open-ended, digitally-submitted written prose.** See
  §8.2 — this is not a simplification for convenience, it's the actual boundary of what
  the model can reliably reason about for this specific job.
- **LTI Assignment & Grades Service (two-way grade passback into the host LMS).** v1 is
  display-only. Writing a grade back into a school's Canvas/Moodle/Classroom instance is
  a materially bigger integration surface (per-host-LMS quirks, a second write path into
  a system we don't own) than this MVP earns yet.
- **LTI Dynamic Registration / a self-serve marketplace listing.** Registration is
  manual, per school, in v1 — `ltijs` supports dynamic registration, but building the
  onboarding flow around it is separate scope.
- **WhatsApp marketing/broadcast messaging of any kind.** Only Utility-category template
  messages (a query result, a status update) for teacher/parent-initiated conversations.
  No proactive outbound campaigns — this is a compliance and trust boundary, not a
  technical one Meta would even easily allow.
- **Any payment gateway other than Peach Payments.** Multi-provider abstraction is
  explicitly deferred — one processor, proven, before a second is considered.
- **Any reconciliation ledger, refund flow, or accounting feature.** The proposed action
  is narrowly "unlock/adjust access based on this payment event" — not a finance module.
  `PRD.md`'s "Deep finance & accounting" OUT-of-v1.00 line still holds.
- **The understanding-engine talking directly to a student**, on any surface. Teacher and
  parent only. A child receiving unmediated AI judgement about their own understanding,
  with no adult in the loop, is a materially different risk profile than anything
  Escolent has shipped, and nothing in this PRD's evidence base justifies it.
- **Auto-publishing any understanding-engine or payments suggestion.** Always a draft.
  Always human-approved. No "trusted after N correct suggestions" auto-apply mode in v1
  — see §19 item 8 for the one place this tension is explicitly flagged as an open
  question, not silently resolved either way.
- **Adaptive learning / an AI tutor that teaches or remediates.** The engine *diagnoses*,
  for a teacher's benefit; it does not intervene with the student. That remains the real
  v2/v3 boundary ADR-008 and `PRD.md` both already draw, and this PRD does not move it.
- **Cross-school benchmarking or analytics** ("how does this student compare to others").
  Single-school, single-student reasoning only.
- **i18n.** `PROGRAM.md`'s "Known gaps" entry on i18n is unresolved and out of scope
  here; this feature ships English-only, same as everything else today.

### 8.4 LMS-lite prerequisite (stated plainly, not glossed over)

See §12 — this is repeated here because it governs the entire scope table above: nothing
in §8.1 items 1–6 can be built against real data until LMS-lite (or an equivalent
submission-capture path) ships.

---

## 9. Functional requirements

Priority scheme: **P0** (blocks MVP ship), **P1** (should ship with MVP, degrades the
MVP meaningfully if missing), **P2** (explicitly deferrable without breaking the MVP's
core promise). Applied consistently across all four components below.

### 9.1 Understanding-Engine core

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-UE-1 | Given a supported submission (§8.2) plus gradebook mark/rubric context, the service produces a structured suggestion: genuine-vs-surface judgement, confidence score, evidence citation drawn only from the submission text. | P0 | Output validates against a fixed schema (Tier 1 check, §13); confidence is present and in range; evidence citation is locatable verbatim (or near-verbatim) in the source submission. |
| FR-UE-2 | Output is always a draft; it is never written into `report_card.comment` without a teacher approving it first, and it is additional evidence alongside — not a replacement for — `teacher_notes`. | P0 | `report_card.comment` generation continues to accept `teacher_notes` as today; the understanding-engine's suggestion is a separate, teacher-visible input the teacher may or may not draw on. |
| FR-UE-3 | The engine never names or references any student other than the one whose submission is being reasoned about. | P0 | Tier 1 deterministic check: no other student named (§13). |
| FR-UE-4 | The service is called identically by every surface (native web, LTI, WhatsApp) — no surface embeds its own copy of the reasoning, prompt-building, or evidence-citation logic. | P0 | Architecture review (`staff-reviewer`) confirms a single shared service; per §12 (ADR-002 pattern applied one layer up). |
| FR-UE-5 | Scope is hard-limited to open-ended written prose (§8.2); the service must not be invoked against MCQ, handwritten/scanned, code, symbolic-math-only, or image/diagram submissions in v1. | P0 | Input validation rejects unsupported submission types before any model call is made (cost + non-negotiable #7 discipline). |

### 9.2 LTI surface

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-LTI-1 | LTI 1.3 launch (via `ltijs`) resolves the launching user to a school + person identity, then calls the shared understanding-engine service (FR-UE-4) — the LTI handler contains no reasoning logic of its own. | P0 | Code review confirms the handler is a thin adapter. |
| FR-LTI-2 | Display-only: the launched view shows an existing (already-generated) suggestion; it does not trigger new grade passback (Assignment & Grades Service) to the host LMS. | P0 | No AGS calls exist in the LTI code path (§8.3 Scope OUT). |
| FR-LTI-3 | Registration is manual, per school, in v1 — no Dynamic Registration onboarding flow. | P1 | A school's LTI credentials are provisioned by a manual admin step, documented for `product-designer`/support. |
| FR-LTI-4 | ⚠️ **Unresolved dependency, not specified here as a requirement of this build** — whether a generic LTI 1.3 launch can carry real submission text into Escolent, or whether this requires host-LMS-specific API calls beyond what LTI itself guarantees. This is a technical spike prerequisite to FR-LTI-1–3, not yet answered (§19 item 4). | P0 (spike), blocks FR-LTI-1 | Spike output: a written answer, before Slice 5 engineering begins (§17). |

### 9.3 WhatsApp surface

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-WA-1 | A teacher's conversational WhatsApp query resolves to a school + teacher identity, then calls the shared understanding-engine service (FR-UE-4) — no reasoning logic duplicated in the WhatsApp handler. | P0 | Code review confirms thin adapter, same as FR-LTI-1. |
| FR-WA-2 | A teacher-facing suggestion surfaced via WhatsApp still requires approval through the shared gate before it is "answerable" content a parent could ever query. | P0 | State-machine check: a `draft` suggestion cannot be served to a parent's WhatsApp query. |
| FR-WA-3 | A parent's WhatsApp query can only ever return already-`published` content — never `draft`, `approved`-but-not-published, or any unapproved AI output. Zero exceptions. | P0 | Enforced at the query layer, not by convention; verified by `staff-reviewer`. |
| FR-WA-4 | Only Utility-category template messages are used; no marketing/broadcast messaging. | P0 | Meta template category audit as part of WhatsApp Business Account setup (§19 item 6). |
| FR-WA-5 | Phone-number-to-identity binding (which parent, which teacher) is a defined, auditable mechanism. | P1 | ⚠️ Mechanics not specified in the source design — `product-designer`/`fullstack-ai-engineer` to define against §15; this requirement states the guarantee (auditable, unambiguous binding), not the flow. |

### 9.4 Payments approval-gate

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-PAY-1 | Clean-match case: a webhook payload mapping 1:1 to exactly one open invoice for the exact amount owed is matched **deterministically — no AI call** — and still routed through the same approval gate as every other proposed action. | P0 | No `ai.run` call is made for this path; the proposed action still lands as a `draft` row requiring approval (§8.6 honest exception, documented not hidden). |
| FR-PAY-2 | Ambiguous/anomalous case (partial payment, overpayment, unclear invoice reference, sibling-mismatch, pattern deviation from this family's own history): the engine reasons over the school's fee schedule, this family's payment history, and the webhook payload, and produces a proposed reconciliation **with a plain-language explanation**. | P0 | Output includes a stated reasoning string, not just a bare threshold breach; goes through the same approval gate (FR-CORE-2). |
| FR-PAY-3 | Anomaly flagging on clean-looking payments (deviation from this family's own established pattern) is surfaced proactively, with reasoning stated in plain language. | P1 | A flagged case includes the specific deviation being cited (amount, method, or frequency vs. this family's history). |
| FR-PAY-4 | Escolent never holds or moves funds at any point; Peach Payments remains sole custodian. | P0 | Architecture-review-verified (`staff-reviewer`) before ship; no ledger/balance table exists for this feature (§8.3 Scope OUT). |
| FR-PAY-5 | "Edit" on a payments proposed action is defined concretely: the Bursar/admin changed the proposed action's parameters (e.g., partial vs. full unlock, a different access-expiry date) before approving — represented identically to the shared `body`/`edited_body`-at-approval pattern (§14), not a bespoke payments-only concept. | P0 | Same instrumentation columns/semantics as FR-CORE-3. |

### 9.5 Shared/core requirements (apply across all surfaces)

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-CORE-1 | **One reusable approval-gate pattern (Pattern A), not three bespoke ones.** The exact contract `ai_content_enforce_state_machine` already enforces — insert-always-draft; edit-after-approval forces redraft; approval attribution is trigger-owned and unforgeable, even against `service_role`; exactly four legal transitions (`draft→approved`, `draft→rejected`, `approved→published`, `approved→rejected`) — must be the same contract for the new student-understanding-record domain and the new payments-proposed-action domain. | P0 | Whether this is literally one generalized trigger function reused across tables, or separate trigger instances following an identically-documented contract, is `fullstack-ai-engineer`'s call — but the **contract itself must be written once and referenced, not reinvented per table.** |
| FR-CORE-2 | **Rejected alternative, named explicitly: Pattern B (attendance "Ask Escolent").** One-shot propose→apply, a discriminated `AskResult` (`mark_pending`/`ambiguous`/`submit_pending`→`applied`) that exists only transiently in server-action/client state — no persisted draft row, no separate approved/published stages, no persisted approver-attribution record, nothing to edit (`web/app/(app)/attendance/actions.ts`, `web/lib/attendance/assistant.ts`, `web/app/(app)/attendance/ask-state.ts`). **Rejected here because**: attendance marking is synchronous, fast, low-stakes (a teacher does it dozens of times a day, nothing to edit mid-flow); this feature's two new surfaces (LTI embedded in someone else's LMS, WhatsApp hours or days after an event) are asynchronous by construction and require state that persists between the moment the AI proposes something and the moment a human looks at it. Pattern B's one-continuous-synchronous-session assumption does not hold across either new surface. | P0 | Design/code review confirms no propose→apply-only flow exists anywhere in this feature; every suggestion/proposed action is a persisted, stateful row under Pattern A. |
| FR-CORE-3 | Edit is defined identically across every domain this feature touches: `body ≠ edited_body` **at the moment of approval**, not at any earlier edit-in-progress moment — reusing `ai_content`'s existing `body`/`edited_body` pair semantics. | P0 | Instrumentation query (§14) computes edit rate the same way for `understanding_suggestion`, `payments_unlock_action`, and (for comparison) `report_card.comment`. |
| FR-CORE-4 | A "student understanding record" data domain is its own table(s) — not rows bolted onto `ai_content`'s generic `body`/`status` columns, and not columns added to gradebook's mark tables. | P0 | Schema review confirms separate table(s); the generated report-card *comment* that draws on this data still lives in `ai_content` as today — the understanding record and the comment it feeds are two different rows in two different domains, linked, not merged. |

---

## 10. Non-negotiable requirements (`CLAUDE.md`, by number)

Each of `CLAUDE.md`'s seven non-negotiables, stated as a real requirement this feature
must satisfy — not just cited.

| # | Non-negotiable | Requirement for this feature |
|---|---|---|
| **1** | Row-Level Security, tenant isolation enforced by the database | Every new table in the student-understanding-record and payments-action domains gets RLS, no exceptions — proven the same way Phase 0's "Hello School" gate was proven (real School-A-cannot-read-School-B test), not assumed. |
| **2** | Teacher-in-the-loop; no AI-generated content about a child reaches a parent without human approval | No AI-generated understanding content reaches a parent without a human approving it. **Zero exceptions on the WhatsApp surface in particular**, where the temptation to let a parent's question get an instant AI answer is highest — parents only ever see already-published content (FR-WA-3). |
| **3** | Provider-agnostic AI gateway; every AI call through `ai.run(task, input)`; prompts versioned in the database | Every model call this feature makes — the understanding-engine's own generation call and the payments-reasoning call — goes through `ai.run(task, input)`. No new file imports an AI SDK directly. The eval judge stays Sonnet, fixed, for the same reason `judge.ts` already states (§13). |
| **4** | Log every AI call — input, output, model, tokens, cost, latency, human correction | Extended per §14 with `surface` and `suggestion_type` so the approve/edit/reject signal is queryable per surface × type, as this feature requires. |
| **5** | Data is never lost; migrations reversible; deletes soft; backups tested | New tables get soft deletes; migrations reversible; nothing about this feature is exempt from the existing backup/restore discipline. |
| **6** | Never train on customer data | Applies with particular weight here: the understanding-record domain is a **new, sensitive category** of data about a child's cognition, not just their attendance or grades — say this loudly in any security questionnaire this feature touches. |
| **7** | AI-native at the core; a feature that would look the same without AI is not designed yet | Addressed explicitly in §8.6/FR-PAY-1–3: genuine reasoning designed into the ambiguous-payments case; honestly **not** claimed for the clean-payments case, which is deterministic plumbing with a mandatory human checkpoint, not an AI feature. §8.2/FR-UE-5 draws the same line for MCQ data (a solved statistical problem, not a language-reasoning one — routing it through an LLM would be decoration). |

---

## 11. Data & architecture requirements

These are not proposals; they are `DECISIONS.md`'s existing ADR-002/ADR-008 precedent,
applied here as hard requirements this feature must be built to satisfy. (Restated from
§9.5/§10 for a single architecture-focused reading — `fullstack-ai-engineer` and
`staff-reviewer` should treat this section as the canonical list.)

1. **One internal service layer, called identically by every surface** (FR-UE-4). Exactly
   as ADR-002 requires "every AI call goes through one internal function... no other file
   imports an AI SDK," this feature requires **one internal understanding-engine service**
   that the LTI route handlers, the WhatsApp webhook handler, and any future surface (a
   native web view, say) all call the same way. A surface adapter's job is narrowly:
   authenticate/resolve the caller to a school + person identity, call the shared service,
   format its response for that channel. **No surface may embed its own copy of the
   reasoning, prompt-building, or evidence-citation logic.**
2. **One reusable approval-gate pattern, not three bespoke ones** (FR-CORE-1). Pattern A,
   not Pattern B (FR-CORE-2) — see §9.5 for the full contract and the named rejected
   alternative.
3. **A clean, separately-scoped "student understanding record" data domain** (FR-CORE-4).
   Its own table(s) — not rows bolted onto `ai_content`'s generic `body`/`status`
   columns, and not columns added to gradebook's mark tables. This data has a distinct
   shape (a per-submission diagnostic judgement, a confidence score, an evidence
   citation, and — over time — a real-world agreement outcome per §13's production check)
   that neither existing domain was designed to hold, and ADR-008 explicitly anticipates
   this domain compounding in value over time. It deserves to be modeled precisely from
   day one.

**Blocking technical prerequisite: LMS-lite.** The understanding-engine needs **real
submission content** to reason about. Today there is nowhere in the schema for that
content to live. Building `assignments`/`submissions` tables, a teacher-facing
submission-collection UI, and (for the LTI surface) a way to receive submission content
from a host LMS is **LMS-lite** — `PRD.md`'s own P2 item 9, not yet built, not yet
spec'd in detail. **This PRD does not include building LMS-lite.** Absorbing it here
would violate `TEAM-OS.md`'s "small, shippable increments" discipline and blur two
teams' scope into one unreviewable slab. Instead: **LMS-lite (or an equivalent
submission-capture path, including — for the Add-on tier specifically — a working answer
to FR-LTI-4's LTI launch-context question) is a hard, blocking prerequisite phase.**
Nothing in §8.1/§9 can be built against real data until it ships. `product-manager` will
write LMS-lite its own spec when the Architect sequences it; this PRD assumes that spec
exists and is done by the time engineering on this feature begins.

**`ltijs` MongoDB dependency risk** (see §18 risk register): `ltijs` defaults to MongoDB
for session/registration state. A community Postgres plugin exists (`ltijs-postgres` /
`ltijs-sequelize`), but its maintenance and security posture is unverified as of this
writing. `CLAUDE.md`'s "prefer boring technology... every new dependency is a debt"
applies directly here.

---

## 12. UX / design requirements

Hand-off brief for `product-designer`. This PRD specifies **what states and guarantees
are needed**, not the screens themselves — those belong in `design/`.

**States required per surface**, per `TEAM-OS.md` §4's Definition of Done ("all four
states: empty, loading, error, full"):

- **Native web (report-writing context):** empty (no suggestion generated yet — must not
  imply one is coming if the submission type is unsupported, per FR-UE-5), loading
  (generation in progress), error (generation failed — must not silently fall back to
  showing nothing with no explanation), full (suggestion + evidence citation +
  approve/edit/reject controls).
- **LTI embed:** empty (no suggestion available for this launch context), loading, error
  (including the specific case of a launch that cannot resolve to a supported submission
  — FR-LTI-4's unresolved dependency may make this the *default* state until the spike
  resolves it), full (display-only view of an already-approved suggestion).
- **WhatsApp (teacher):** empty (no suggestion exists for the query), loading (query
  understood, generating/fetching), error (query not understood, or the requested
  student/class has no supported submission), full (suggestion delivered as a template
  message, with a path to the approval action if still a draft).
- **WhatsApp (parent):** empty (nothing published yet for this child/topic — must read
  as reassuring, not alarming, given the audience), loading, error, full (published
  summary only — never a draft state is reachable here, by construction, not just by
  copy).
- **Bursar payments approval:** empty (no pending proposed actions), loading, error
  (webhook processing failure — must be visible to the Bursar or IT Manager, not silent),
  full (proposed action + reasoning text if ambiguous/anomalous + approve/edit/reject
  controls, per FR-PAY-2).

**Approval-gate UI requirement (all surfaces):** must support **edit-then-approve**, and
must be **race-guarded** — the report-card pattern's `expected_body` re-check against a
fresh read at approval time (closing the two-staff-viewing-the-same-draft race) is the
precedent to follow, not reinvent, per FR-CORE-1.

**Tone/voice notes:** ⚠️ the source design gives no explicit tone/voice guidance beyond
what's implied by non-negotiable #2 (a human is always the final voice — the AI's output
is evidence, never the delivered word to a parent) and the parent-WhatsApp empty-state
note above (reassuring, not alarming, when discussing a child's understanding). No
further copy guidance exists yet; `product-designer` should treat this as open, not
pre-decided.

**Explicitly NOT specified by this PRD** (deferred to `design/`): exact screen layouts,
navigation structure, WhatsApp conversational script/flow, LTI launch page visual design,
Bursar dashboard information architecture, phone-number-to-identity binding flow (FR-WA-5).

---

## 13. AI/model requirements & evaluation plan

The report-card harness (`lib/ai/evals/`) is the direct model, but **one thing is
structurally different and must not be glossed over**: report-card quality (warmth,
specificity, tone) has no external ground truth — a Sonnet judge's rubric opinion *is*
the standard. **Whether a student genuinely understood something has a real answer a
human teacher can label**, and the eval must be anchored to that, not just to an LLM
judge's unchecked opinion. Building this harness without a human-labeled reference set
would be building a harness that can confidently agree with itself while being wrong.

**Proposed methodology:**

1. **Build a human-labeled reference set first**, not last. A minimum of ~20–30 real
   submissions (per supported type — currently one, §8.2), each independently labeled by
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
   `lib/ai/evals/judge.ts` already states and this PRD adopts unchanged: the judge must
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
   runs — not guessed in advance (see `lib/ai/evals/results/README.md`: run 1 scored
   2/21, or 9.5%, against a `0.8` placeholder in `run.ts` before iteration began). This
   PRD proposes the **process** only: run the harness, iterate prompt and/or rubric,
   re-run until the pass rate is stable across at least three consecutive real runs (not
   a single lucky roll), and lock the number only then, with the full run history
   recorded exactly as `lib/ai/evals/results/README.md` already does. Until that
   calibration happens, treat any number written into code as an explicitly-labeled
   placeholder, the same way `run.ts` originally shipped with a `0.8` placeholder before
   real data replaced it.
6. **Production-level check beyond the offline eval**: because this is a diagnostic claim
   about a child, not a stylistic one, track real teacher approve/edit/reject behavior
   specifically on the *diagnostic call itself* (did the teacher's edit change the
   genuine/surface verdict, not just the wording?) as an ongoing signal once live — this
   is what §14's instrumentation is for, and it should be read alongside, not instead of,
   the offline eval's pass rate.

**Statement to hold the line on:** the pass threshold is **not** set in this PRD and
must be earned via real calibration runs, the same discipline `0.85` went through. Any
number appearing in code before that process completes is a placeholder, not a target.

---

## 14. Instrumentation & analytics plan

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
  new understanding-record and payments-action tables — this falls out for free if
  §11's shared approval-gate pattern is genuinely shared, which is itself an argument for
  sharing it rather than inventing per-domain semantics.
- **For payments specifically, define what "edit" means concretely** (FR-PAY-5): the
  Bursar/admin changed the proposed action's parameters before approving it (e.g., a
  partial unlock instead of a full one, a different access-expiry date) — represented the
  same way, as a difference between the AI's original proposed body and the human-edited
  body at approval time, not a bespoke payments-only concept.
- **A rollup (a view or scheduled aggregate)** computing approve/edit/reject percentage
  grouped by `(surface, suggestion_type, week)`. This is the artifact non-negotiable #4
  ("this table is the company's most valuable asset") is actually for, and it must exist
  from the first suggestion shipped, not be retrofitted after the fact once someone asks
  for a number. (The exact query/view is an engineering decision, not specified here.)

**Who consumes this, and for what:**

- **`product-manager` / quality review** — the primary consumer, weekly, to catch a
  diagnostic drift (§13's production-level check) before it compounds.
- **The Architect** — cost per student per year (§5), and the qualitative "does this
  feature actually get used, by whom, on which surface" read.
- **Investors** (per `ADR-002`'s own reasoning: "the call log + evals harness let us
  *test* an alternative against real work instead of guessing") — this is the same asset
  class as the existing `ai_generations` log, extended, not a new concept.

⚠️ No dashboard tool, cadence, or specific report format is specified here — that is an
engineering/ops decision, not fixed by this PRD.

---

## 15. Commercial model & packaging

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
ADR-008's named differentiator")**, and **Payments (1% of tuition collected, add-on
across any tier)**. The task that commissioned this PRD describes a two-tier
Add-on/Full-School-OS commercial framing that does not map 1:1 onto that already-locked
structure. Is "Add-on tier" = Advanced sold standalone, without Standard underneath? Is
"Full School-OS tier" = Standard + Advanced bundled? Where does the existing, locked
Payments 1%-of-tuition line sit relative to this PRD's Peach-Payments-approval-gate
feature — is it the same thing, priced the way `PROGRAM.md` already committed to, or a
different feature this PRD is naming twice? **This PRD does not invent a new pricing
scheme to answer that — it flags the conflict for the Architect to resolve** (see §19).

---

## 16. Rollout & launch plan

⚠️ **Every date and headcount in this section is an assumption, not a commitment** — no
phase has been placed on `PROGRAM.md`'s calendar for this feature (§17).

**Proposed phasing (shape, not dates):**

1. **Internal / synthetic-data dogfood.** Built and tested entirely against the Phase 0
   synthetic school generator (per `TEAM-OS.md` §7 — "real children's data NEVER touches
   a development environment. Ever. No exceptions"). This includes the eval harness's
   initial development and the first calibration attempts on synthetic-but-realistic
   submissions, before any real teacher labeling begins.
2. **Human-labeled reference set + calibration.** Requires real teacher time (§13, §19
   item 9) — whose, how many, from which pilot school, is unknown today. ⚠️ This likely
   requires at least one consenting pilot relationship to exist already, which is outside
   this PRD's control.
3. **One consenting pilot school**, staging environment only (`TEAM-OS.md` §7's three-
   environment model: dev = synthetic only, staging = synthetic + one consenting pilot
   school, production = real). Real student data enters this feature's data domains only
   under a signed DPA, per `TEAM-OS.md` §7.
4. **Broader rollout** — gated on pilot results, real approve/edit/reject rates (§14),
   and the Architect's go/no-go call.

**Feature-flag / kill-switch expectation:** given three new external attack surfaces
(LTI, WhatsApp Business API, Peach Payments webhooks) and a new sensitive data domain
(§10, non-negotiable #6), this feature should be flaggable per-school and per-surface
independently — ⚠️ not specified as a concrete mechanism here; `fullstack-ai-engineer`
to propose, `staff-reviewer` to attack.

**Go/no-go call:** the Architect, per `CLAUDE.md`'s "the Architect makes every final
decision" — informed by `staff-reviewer`'s mandatory two-pass review (§17) and real
calibration results (§13), not by a calendar date alone.

---

## 17. Timeline & sequencing

**Not yet slotted into `PROGRAM.md`.** `PROGRAM.md` currently has no phase slot for any
of this — Phase 4 lists LMS-lite but nothing about the understanding-engine, LTI,
WhatsApp, or payments-reasoning. This is net-new scope relative to the locked plan.
**This PRD does not resequence `PROGRAM.md`** — that placement (a new phase after 6
November, inside the Nov–Dec buffer, or after the January 2027 launch) is the Architect's
call, made with the tradeoffs below in view.

Per the 2-week rule (`CLAUDE.md`: "if it's more than 2 weeks for one person, split it"):
this cannot be sized as one unit. Rough, days-not-story-points slices (assumes §11's
LMS-lite prerequisite has already shipped):

| Slice | Scope | Rough size | Notes |
|---|---|---|---|
| 1 | Student-understanding-record schema + RLS + shared approval-gate pattern applied to it | 3–4 days | Blocked on §11's LMS-lite prerequisite |
| 2 | Understanding-engine core service + prompt + wiring into `report_card.comment` as an additional input + eval harness v0 (Tier 1 checks, first small labeled set) | 5–6 days | |
| 3 | Eval calibration (prompt/rubric rounds until 3 stable real runs) | 3–5+ days, open-ended | Report-card calibration took 4 rounds; no reason to assume fewer here, and this one additionally needs real teacher labeling time, not just engineering time |
| 4 | Instrumentation (surface/type columns, rollup, wired for both new domains) | 2 days | |
| 5 | LTI 1.3 embed (`ltijs`, launch flow, display-only view, datastore decision) | 5–7 days | Carries real unknowns — see §19 |
| 6 | WhatsApp delegate (Cloud API webhook, template-message flow, phone-number identity binding) | 5–7 days | Carries real unknowns outside engineering control — see §19 |
| 7 | Peach Payments webhook + proposed-action flow (deterministic + reasoning paths) | 5–7 days | Merchant/sandbox onboarding lead time outside engineering control |
| — | `staff-reviewer` (Opus) — at minimum two passes: data/RLS, then integration/auth (new external attack surfaces: LTI, Meta webhook, payment webhook) | not sized here | Per Definition of Done, mandatory, not optional |

**Total: roughly 6–8 weeks of solo-founder-pace engineering, minimum — not counting the
open-ended eval calibration or the two externally-gated lead times (Meta WhatsApp
Business verification/template approval; Peach Payments merchant onboarding), neither of
which engineering controls.**

---

## 18. Dependencies & risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| No school has validated any part of this (§1, §6) | High (certain, as of this writing) | High — could build a differentiator nobody asked for, the exact failure mode `product-manager` exists to prevent | Get in front of a real Deputy Head, teacher, and Bursar before committing engineering weeks (§19 item 3); `TEAM-OS.md`'s "schools spoken to" discipline applies |
| `ltijs` defaults to MongoDB; Postgres plugin's maintenance/security posture is unverified | Medium | Medium — could introduce a second datastore into a Postgres-only stack purely for LTI session state | Spike as part of Slice 5 (§17), not an assumption going in; Architect to knowingly accept or reject the dependency |
| Generic LTI 1.3 launch may not carry real submission text without host-LMS-specific API work | Medium–High (unknown until spiked) | High — could make the Add-on tier's viability depend on per-host-LMS work not scoped here | Technical spike before committing Slice 5's days (§19 item 4) |
| Meta WhatsApp Business Account verification and template-message approval are on Meta's timeline, not ours | Medium (external, but common) | Medium — delays WhatsApp surface launch independent of engineering readiness | Start business verification well before engineering needs it, if prioritized — a lead-time risk, not an engineering task (§19 item 6) |
| Peach Payments merchant/sandbox account setup lead time | Medium (external) | Medium — delays payments surface launch independent of engineering readiness | Same treatment as above; start early if prioritized (§19 item 7) |
| Unclear regulatory status: does relaying Peach Payments webhook data (without holding funds) make Escolent a regulated payments-facilitation party? | Unknown | High if yes — could require licensing/compliance work not scoped here at all | Needs real legal input, not a product-manager guess (§19 item 7) |
| Human teacher labelers may disagree with each other often on genuine-vs-surface judgements (§13) | Unknown until tested | High — if inter-rater agreement is low, the eval's ground truth itself is unsound and no threshold is meaningful | Run the inter-rater check first, before trusting any label set; treat low agreement as a finding, not noise to average away |
| Ambiguous/anomalous payment cases may be rare in practice, making the AI-reasoning portion of the payments feature low-volume | Unknown until pilot data exists | Low-medium — feature still valid for the cases it serves, but must not be oversold as the primary payments feature | Named explicitly in §8.6; track real volume via §14's instrumentation once live |
| Pricing-tier framing (Add-on/Full School-OS) does not map cleanly onto `PROGRAM.md`'s locked Core/Standard/Advanced/Payments structure (§15) | Certain, as of this writing | Medium — could cause confusion in sales/packaging if left unresolved | Architect to reconcile before go-to-market (§19 item 2) |
| This PRD is net-new scope with no `PROGRAM.md` phase slot (§17) | Certain | Medium — could silently displace planned v1.00 work if absorbed without explicit resequencing | This PRD explicitly does not resequence `PROGRAM.md`; Architect decides placement |

---

## 19. Open questions & decisions needed

For the Architect, flagged, not guessed at:

1. **`ADR-009` is needed.** Formally moving adaptive/understanding-tracking from OUT to
   IN, per ADR-008's own "Revisit when" clause, needs a real ADR entry, decided by the
   Architect — a companion action to this PRD, not something `product-manager` can write
   on its own authority.
2. **Pricing structure conflict (§15).** Reconcile this PRD's Add-on/Full-School-OS
   framing against `PROGRAM.md`'s already-locked Core/Standard/Advanced + Payments
   structure — which one governs, or how do they map?
3. **No school has been asked about any of this.** Per this PRD's own opening warning
   (§1), every job-to-be-done statement in §6 and every user story in §7 is a guess.
   Before committing real engineering weeks, get this in front of a real Deputy Head,
   teacher, and Bursar — `TEAM-OS.md`'s "Schools spoken to" discipline applies here as
   much as anywhere.
4. **LTI launch-context data sufficiency — a real technical unknown, not resolved here.**
   Can a generic LTI 1.3 launch actually carry real submission text into Escolent, or
   does that require host-LMS-specific integration beyond what LTI itself guarantees
   (e.g., a separate call back into the host LMS's own API)? If the latter, the Add-on
   tier's viability depends on per-host-LMS work this PRD has not scoped. Needs a
   technical spike before committing the days in §17's Slice 5.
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
   legal question this PRD cannot answer: **does relaying webhook payment data, even
   without holding funds, make Escolent a regulated party in any payments-facilitation
   sense?** Needs real legal input, not a product-manager guess.
8. **Should the clean, unambiguous payment-match case (FR-PAY-1) still require human
   approval in v1, or should the Architect want a deterministic auto-apply path (with
   after-the-fact audit only) for that case specifically, once trust is established?**
   This PRD defaults to "approval required, always, no exceptions" per the task's own
   framing — but that is a genuine product tradeoff (speed/friction vs. auditability)
   outside `product-manager`'s authority to relax unilaterally. Flagged, not decided.
9. **The human-labeled reference set for eval calibration (§13) needs real teacher
   time** — whose, how many teachers, from which pilot school, and how the inter-rater
   agreement check gets run, are all unknown today.

---

## 20. Appendix / glossary

**LTI 1.3** — Learning Tools Interoperability, version 1.3. An IMS Global (1EdTech)
standard that lets an external tool (Escolent, here) be launched securely from inside a
host LMS (Canvas, Moodle, Google Classroom, etc.), with the host LMS asserting the
launching user's identity and role. Includes an optional Assignment & Grades Service
(AGS) for writing grades back into the host — explicitly not used in this PRD's v1
(§8.3).

**`ltijs`** — an open-source Node.js library implementing the LTI 1.3 provider side
(the tool being launched into, i.e. Escolent). Defaults to MongoDB for session/
registration state storage; a community Postgres-backed plugin exists but its
maintenance/security posture is unverified as of this writing (§11, §19 item 5).

**WhatsApp Business Cloud API** — Meta's hosted API for building business messaging
integrations on WhatsApp. Requires a verified WhatsApp Business Account and pre-approved
message templates for business-initiated messages; "Utility" is one of Meta's template
categories (status updates, query results), distinct from "Marketing" templates, which
this PRD explicitly does not use (§8.3).

**Peach Payments** — a payments processor (the sole processor scoped for this PRD's v1,
§8.3) that holds and moves funds; Escolent integrates only via webhook events and never
holds or processes funds itself (FR-PAY-4).

**RLS (Row-Level Security)** — a Postgres feature that restricts which rows a query can
see/modify based on policies evaluated by the database itself, not by application code.
Escolent's non-negotiable #1: tenant (school) isolation must be enforced this way, with
no exceptions (§10).

**`ai_content` state machine** — the existing, DB-trigger-enforced approval-gate contract
(`ai_content_enforce_state_machine`, in
`supabase/migrations/20260718120500_ai_content_state_machine.sql`) governing all
AI-generated content today (e.g., `report_card.comment`): insert-always-`draft`;
edit-after-approval forces redraft; approval attribution is trigger-owned and
unforgeable, even against `service_role`; exactly four legal transitions
(`draft→approved`, `draft→rejected`, `approved→published`, `approved→rejected`). Referred
to throughout this PRD as **Pattern A**, and reused (not reinvented) for the new
understanding-record and payments-action domains (§9.5, §11).

**"Ask Escolent" / Pattern B** — the attendance assistant's one-shot propose→apply
pattern (`web/lib/attendance/assistant.ts`, `web/app/(app)/attendance/ask-state.ts`,
`web/app/(app)/attendance/actions.ts`): a discriminated `AskResult` that exists only
transiently in server-action/client state, with no persisted draft row or approver
record. Right for attendance (synchronous, fast, low-stakes); explicitly rejected for
this PRD's asynchronous, higher-stakes surfaces (§9.5/FR-CORE-2).

**References — every source file cited in this PRD:**

- `PRD.md` — v1.00 scope (§5 Scope OUT lists this work as v1.5/v2)
- `DECISIONS.md` — ADR-002 (AI gateway), ADR-003 (LMS: absorb before replacing), ADR-008
  (LMS adaptive layer = primary differentiator), ADR-009 (empty stub)
- `TEAM-OS.md` — §4 (Definition of Done), §7 (data protection / no real student data in
  dev)
- `PROGRAM.md` — pricing lock (2026-07-24), phase plan
- `CLAUDE.md` — the seven non-negotiables, the six personas, the "2-week rule"
- `lib/ai/evals/` — the eval harness this PRD's plan is modeled on
- `lib/ai/evals/checks/deterministic.ts` — Tier 1 deterministic checks precedent
- `lib/ai/evals/judge.ts` — Tier 2 LLM-judge precedent, fixed-Sonnet rationale
- `lib/ai/evals/results/README.md` — the real 0.85 calibration history (four rounds, one
  rubric fix, run 1 at 2/21 against a 0.8 placeholder)
- `web/app/(app)/students/[studentId]/report/actions.ts` — `generateReport`, the real
  `teacher_notes`-only input gap this PRD closes
- `supabase/migrations/20260718120500_ai_content_state_machine.sql` — the Pattern A
  approval-gate contract
- `web/app/(app)/attendance/actions.ts`, `web/lib/attendance/assistant.ts`,
  `web/app/(app)/attendance/ask-state.ts` — Pattern B, the named rejected alternative

---

*End of PRD. Nothing in this document authorizes engineering work to begin — §11's
LMS-lite prerequisite must ship first, and §19's open questions (particularly item 3: no
school has validated any of this) should be weighed by the Architect before this is
sequenced onto `PROGRAM.md`.*
