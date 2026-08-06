# PRD — Understanding-Engine MVP
### (LTI embed + WhatsApp delegate surfaces, Peach Payments approval-gate)

---

## 1. Document control

| Field | Value |
|---|---|
| **Title** | Understanding-Engine MVP — LTI + WhatsApp surfaces, Peach Payments approval-gate |
| **Status** | **v0.3 — revised against a full adversarial `staff-reviewer` (Opus) pass.** Every factual claim about the repository has been re-grepped and re-read against the actual file contents, not against memory of the last draft. See revision note below. Still written from founder/ADR reasoning, **not yet from a single customer conversation** — that gap is now the subject of its own recommendation in §3, not just a caveat. |
| **Doc type** | Feature PRD — a v1.5/v2 slice, sits below `PRD.md` (v1.00 record spine) |
| **Owner** | Architect (Tychique N'shole) — final decision authority per `CLAUDE.md` |
| **Author** | `product-manager` |
| **Date written** | 2026-08-06 (v0.1) · restructured 2026-08-06 (v0.2) · **revised 2026-08-06 (v0.3, post-review)** |
| **Reviewers / stakeholders** | Architect (decides) → `product-designer` (flow/UI, next — but see §3, only for the scope §3 recommends shipping first) → `fullstack-ai-engineer` (build) → `staff-reviewer` (Opus, mandatory two-pass attack, per §18) |
| **Related docs** | `PRD.md` (v1.00 scope); `DECISIONS.md` (ADR-002, ADR-003, ADR-008 — **stale relative to shipped code, see §20 item 1 / W3**); `TEAM-OS.md` §4 (Definition of Done), §7 (data protection); `PROGRAM.md` (pricing lock 2026-07-24, phase plan); `lib/ai/evals/` and `lib/ai/evals/results/README.md`; `web/app/(app)/students/[studentId]/report/actions.ts`; `supabase/migrations/20260718120500_ai_content_state_machine.sql`; `supabase/migrations/20260727120000_gradebook.sql` (**the migration that ships `terms`/`assignments`/`submissions` — see revision note**); `supabase/migrations/20260721100000_ai_log_idempotency_keys.sql`; `supabase/migrations/20260718120200_rls_helpers.sql`; `web/lib/attendance/assistant.ts` (Pattern B, `matchStudentByName`) |

### Revision note — v0.2 → v0.3

This revision responds point-by-point to `reviews/2026-W03-understanding-engine-mvp.md` (`staff-reviewer`, Opus; 8 CRITICAL, 13 SERIOUS, 9 WARNING findings, verdict "do not hand this to design/engineering as-is"). Before writing a single new sentence, every migration in `supabase/migrations/` was re-grepped by **content**, not filename, and re-read in full where cited. A finding-by-finding checklist of what changed is provided to the Architect alongside this file; the highlights:

- **C1 — corrected the schema-state claim.** `supabase/migrations/20260727120000_gradebook.sql` (shipped 2026-07-27, ten days before v0.1 was written) already creates `public.terms`, `public.assignments`, and `public.submissions`, with RLS enabled and forced, composite FKs, and policies in the same migration. The v0.2 claim that no such tables exist ("grep confirms it") was false — the earlier research grepped filenames, not contents, and a migration named `gradebook.sql` doesn't match a filename search for "assignment". §4 (was §3), §9.4 (was §11's prerequisite), and §18 (was §17) are rewritten against the real schema. The real, much smaller gap: `submissions` carries `score`/`grade_label`/`state`/`turned_in_at` but has no column for the student's actual written work, and there is no rubric/skill-tag table. Slice sizing is corrected accordingly (§18).
- **C2/C3 — identity resolution given its own slice and its own FRs.** New §10.6 (FR-SEC-1/2/3) and a rewritten, promoted-to-P0 FR-WA-5 specify how LTI, WhatsApp, and the Payments webhook each resolve to a real, session-scoped identity or an explicit, narrowly-scoped `service_role` exception — never an application-code filter trusting a caller-supplied value.
- **C4 — the student-access contradiction is deleted**, not reconciled. No LTI launch ever reaches a student account, full stop, enforced by an Escolent-side allowlist (FR-LTI-5).
- **C5 — FR-CORE-1 now mandates one generalized trigger function**, watched-column sets enumerated per domain, re-implementation explicitly forbidden.
- **C6 — payments gets its own state machine extension** (`applied`/`apply_failed`), a snapshot-fingerprint staleness re-check at apply time, and webhook signature verification + idempotent persistence (FR-PAY-6/7).
- **C7 — WhatsApp reply can never constitute approval** (FR-CORE-6); approval always requires an authenticated session.
- **C8 — a real position is taken**: the eval reference corpus is synthetic prose, written by teachers, by default (§14 item 1). Real-student-data labelling is named as a fallback requiring its own DPA-covered path, not the default plan.
- **§3 is new** — a direct, owned recommendation on sequencing, per the review's structural conclusion (C1's fix, S4, S13, the review's closing Recommendation): ship the understanding-engine core + native web + instrumentation + evals first, alone; hold LTI, WhatsApp, and Payments as three separately-sequenced follow-ons, each gated on its own prerequisite. This document stays as one file, as instructed — physically splitting it is the Architect's call, not exercised here.
- Every SERIOUS and WARNING finding (S1–S13, W1–W9) is addressed in place, not just acknowledged; see the finding-by-finding checklist delivered alongside this file. Section numbering shifted by one throughout (a new §3 was inserted) — every internal `§N` cross-reference in this document has been re-verified against the section it actually points to (the v0.2 review found several that didn't — W2).

---

## 2. Executive summary / TL;DR

Escolent's report-card AI writer today has exactly one content input: `teacher_notes`, free text a teacher types. `generateReport` (`web/app/(app)/students/[studentId]/report/actions.ts`) never reads a mark, a rubric score, or anything a student actually submitted — **not because the schema doesn't exist, but because nothing wires a submission's content into that call.** `supabase/migrations/20260727120000_gradebook.sql` already ships `terms`, `assignments`, and `submissions` — with RLS, composite FKs, and a real submission lifecycle (`state` in `new/created/turned_in/returned/reclaimed`). What's genuinely missing, and confirmed by re-reading that migration column by column, is narrower than "LMS-lite": **`submissions` has no column for the student's actual written work**, and no rubric/skill-tag table exists anywhere. ADR-008's named long-run differentiator — "an adaptive layer that tracks what a student actually understands" — is currently a sentence in `DECISIONS.md`, blocked behind that one specific, small gap, not an entire unbuilt phase.

This PRD scopes the **first real design** of that layer: a single internal understanding-engine service that reasons over a student's actual written submission (one supported type only — open-ended prose, §9.2) plus its gradebook mark, and produces a draft, evidenced, human-approved diagnostic judgement — genuine understanding vs. surface pattern-matching. That judgement becomes an optional additional input to `report_card.comment`, and (subject to §3's sequencing recommendation) is designed to eventually be exposed through two new access surfaces (an LTI 1.3 embed, a WhatsApp delegate) plus one new trigger source (a Peach Payments webhook feeding a payments-approval flow sharing the same underlying approval-gate pattern, extended for real-world side effects).

**Why now:** not schedule pressure — no school has asked for this (⚠️ see §1's status banner and §20). It is scoped now because ADR-008 names it as the defensibility bet and calls for real scoping when v2 planning begins. **§3 states this document's own recommendation on how much of that scoping should actually become committed engineering time before real validation exists — read it before reading anything else.**

**What this is not:** it is not a change to v1.00's IN list. It is not a tutor that talks to students (§9.3, Scope OUT). It is not a second payments processor or a finance/accounting module. It is not yet placed on `PROGRAM.md`'s calendar (§18). And it is not yet buildable at real scale: it is blocked on a small, specific, named prerequisite (§9.4) — not the phantom "LMS-lite" blocker v0.2 asserted.

---

## 3. Recommended sequencing (Architect decision required)

*(New in v0.3 — direct response to `staff-reviewer`'s structural conclusion: C1's fix, S4, S13, and the review's closing Recommendation.)*

This document describes four different products wearing one PRD:

1. **The understanding-engine core + native web surface + instrumentation + evals** (§10.1, §9.4's prerequisite, §15, §14) — one coherent feature, testable end-to-end without opening a single new external attack surface, with a real ADR-008 justification.
2. **An LTI 1.3 tool-provider** (§10.2) — gated on a technical spike (FR-LTI-4) whose honest expected answer, per §19's analysis, is negative.
3. **A WhatsApp conversational surface** (§10.3) — gated on Meta business verification/template approval, an authentication mechanism that is now fully specified (FR-WA-5) but not yet built, and its own per-message COGS line that is currently unverified (§14).
4. **A Peach Payments webhook reconciliation system** (§10.4) — gated on merchant onboarding, an unresolved legal question about regulated-party status (§20), and a materially more complex approval-gate contract than the other three, because it has real-world side effects (§10.5, C6).

**My recommendation:** ship (1) first, alone, as a standalone increment. Hold (2), (3), and (4) as three separately-sequenced follow-on specs, each unsequenced until its own prerequisite clears. Concretely:

- **Build Slices 1–4 only** (§18) — roughly 12–17 engineering days, ~2.5–3.5 weeks at solo-founder pace. This gives ADR-008's differentiator a real, working, teacher-facing data source, testable against one real teacher, with zero new external attack surfaces and zero new regulatory exposure.
- **Do not place Slices 5–8** (identity bridge, LTI, WhatsApp, Payments) on `PROGRAM.md`'s calendar in this pass. Each needs its own prerequisite cleared first — see the Prerequisites list in §18 — most importantly, **`research/` currently has zero entries.** §20 item 3 rates "no school has validated any of this" High-likelihood/High-impact, in the document's own words, "the exact failure mode `product-manager` exists to prevent." I am not willing to turn that into 20+ committed engineering days on top of an unvalidated hypothesis.
- **Run the LTI spike (FR-LTI-4) standalone, before anything else in this list**, 1–2 days, and go in expecting the negative answer (S4, §19): a generic LTI 1.3 launch does not carry submission text, and retrieving it very likely requires per-host-LMS API work this PRD has not scoped. If that's what the spike finds, the Add-on commercial tier (§16) built on it needs to be re-scoped or dropped, not quietly kept on the roadmap.
- **When each surface's prerequisite clears, `product-manager` writes it its own PRD**, sized and reviewed on its own — not silently re-absorbed into this document's scope later.

**Why I'm not resolving this unilaterally, and why it stays one file for now.** Physically splitting this document into four is a real scope and calendar decision, not a documentation-formatting one — it changes what gets reviewed when and what `PROGRAM.md` commits to. That is the Architect's call to trigger explicitly. This document therefore stays as **one file**, with every surface's requirements still fully specified below (§10.2–§10.4) so nothing has to be re-derived when a surface is eventually sequenced — but §18's slice table and §16's commercial text now say, in their own words, which parts are held and why, rather than presenting all eight slices as one committed program of work.

---

## 4. Background & problem statement

`report_card.comment` generation exists and works today, backed by a calibrated, locked eval harness at `lib/ai/evals/` — threshold **0.85**, earned over four prompt-iteration rounds and one rubric fix (`lib/ai/evals/results/README.md`). Look at what `generateReport` actually sends the model:

```ts
await ai.run(
  "report_card.comment",
  { student_name: studentName, subject, teacher_notes: teacherNotes },
  ...
);
```

**The sole content input is `teacher_notes` — free text a teacher typed.** The action never reads a mark or a word of anything a student actually submitted, and this is where v0.2 got the reason wrong. It is **not** because `assignments`/`submissions` don't exist — `supabase/migrations/20260727120000_gradebook.sql` (2026-07-27) creates both, with real columns: `submissions.score`, `grade_label`, `grade_status`, `graded_by`, `graded_at`, `state` (`new`/`created`/`turned_in`/`returned`/`reclaimed`), `turned_in_at`. The gradebook already reads and writes this table today. **The gap is that `submissions` has no column for the student's own written text**, and nothing wires whatever the student wrote into `generateReport`'s call. That is a small, specific, nameable gap (§9.4) — not an entire unbuilt "LMS-lite" phase, and this PRD corrects that overclaim from v0.2 throughout.

Two consequences follow from the real gap:

1. **The AI report writer's only signal about a child's understanding is whatever the teacher chose to type.** The teacher-approval gate (non-negotiable #2) protects against a bad *comment*; it does nothing to close the gap between what a teacher *typed* and what a student *actually did*.
2. **ADR-008's "adaptive layer that tracks what a student actually understands" cannot exist yet, structurally** — the marks exist, but the prose the mark was given *for* has nowhere to live yet, and there is no representation of the assessment's criteria (no rubric/skill-tag table anywhere in the schema — confirmed by reading `assignments`' full column list: `title`, `instructions`, `kind`, `points_possible`, `due_at`, `learning_tags jsonb` — explicitly reserved, unused today).

This PRD closes the submission-content gap for a specific, scoped slice of student work (§9.2), gated the same way everything else AI-generated is gated (non-negotiable #2), and designs — but per §3, does not yet commit engineering time to — two new ways to reach a teacher or parent plus one new trigger source.

**What was true in v0.2 and remains true, re-verified line by line:** `generateReport`'s content input really is `teacher_notes` alone (`web/app/(app)/students/[studentId]/report/actions.ts`, lines 87–99); the eval calibration history is reported accurately in `lib/ai/evals/results/README.md`; the fixed-Sonnet-judge rationale in `lib/ai/evals/judge.ts` is quoted correctly; `PROGRAM.md` genuinely has no phase slot for this feature.

**⚠️ What is still NOT grounded, and must not be presented as if it were:** the actual day-to-day pain a teacher feels from *not* having this — how long it currently takes a teacher to form a judgement about whether a student "gets it" vs. "got lucky," how often that judgement is wrong, whether a Deputy Head or Head has ever asked for this. **No school interview exists for any of this.** `research/` (the folder `INDEX.md` and `TEAM-OS.md` §2 both specify) does not currently exist in the repository. Treat §7's job-to-be-done statements and §8's user stories as hypotheses, not facts, until that changes — see §3's recommendation.

---

## 5. Goals & objectives

### Business goals
- Give ADR-008's named long-run differentiator its first real data source and a shippable, scoped MVP — moving it from "designed, not built" toward built, deliberately, for one narrow slice of student work.
- **(Held, per §3.)** Create two new access surfaces (LTI, WhatsApp) that let a school adopt the understanding-engine before migrating its record spine to Escolent — a possible wedge into schools not ready for a full migration. ⚠️ Unvalidated as a go-to-market motion; no school has confirmed this removes an adoption barrier, and §19/S4 rates the LTI spike's likely outcome as negative for exactly this goal.
- **(Held, per §3.)** Give the Bursar persona a first AI-native payments feature that is honest about which part of it is actually AI (§9.5) — a defensible answer to "why does this cost more than a rules engine."

### User goals
- **Teacher:** see evidence drawn from a student's actual submitted work, not just their own memory, before writing a report comment — while remaining fully in control of what the comment says (§8.1).
- **Bursar (held surface):** see anomalous or ambiguous payment events explained in plain language and approve/edit/reject the proposed account action (§8.3).
- **IT Manager:** be able to review a bounded, well-defined set of new external attack surfaces, with a clear answer on data flow and tenant isolation, before signing off (§11, §12, §13).

### Non-goals (explicit — see §9 for the full ruthless list)
- This PRD does **not** build the rest of LMS-lite (student-facing self-serve submission portal, resources, full assignment authoring). §9.4 names the one small piece that is in scope.
- This PRD does **not** build a tutor, remediation tool, or anything that talks to a student directly. Teacher and parent only, always mediated, enforced at the database level (FR-LTI-5).
- This PRD does **not** resolve the pricing-tier conflict with `PROGRAM.md` (§16), write a new ADR (§20 — and note it would be numbered **ADR-012 or later**, not ADR-009, per W3), or set a final eval pass threshold (§14). These are named as open decisions for the Architect.

---

## 6. Success metrics / KPIs

| Metric | Target | How measured | Owner |
|---|---|---|---|
| Understanding-engine eval pass rate | **Not set** — locked only after real calibration runs, per §14's methodology and its stated kill criterion | `lib/ai/evals`-style harness against the synthetic-by-construction reference set (§14 item 1) | `fullstack-ai-engineer` builds the harness; `product-manager` owns the calibration record |
| `diagnostic_agreement` axis | Strict deterministic gate — **Tier 1**, not Tier 2 (S7 fix) — must match the stored reference label exactly | Deterministic string comparison, human label withheld from the judge's context for every other axis | Same as above |
| Inter-rater kill criterion | If Cohen's κ between two independent teacher labellers is below **0.6** on the first 30 constructed items, the diagnostic framing is not measurable and this feature **stops** (S7d) | Computed once, before any threshold is set | `product-manager` |
| Real-world approve/edit/reject rate, per `(surface, suggestion_type)` | Tracked from week 1 of any pilot; no floor invented without pilot data | Rollup view over §15's instrumentation | `product-manager`, `fullstack-ai-engineer` |
| AI content reaching a parent unapproved | **Zero, always** | Non-negotiable #2 architecture guarantee; `staff-reviewer`-verified | `staff-reviewer` |
| **Understanding-engine content shown to a student account** | **Zero, always** (C4) | FR-LTI-5's server-side role allowlist enforced against `staff-reviewer`'s attack | `staff-reviewer` |
| **AI content about a child approved without an authenticated session** | **Zero, always** (C7) | FR-CORE-6, enforced identically on every surface including WhatsApp | `staff-reviewer` |
| Funds held or processed by Escolent | **Zero, always** | Peach Payments remains sole custodian; architecture-review-verified | `staff-reviewer`, Architect |
| AI cost per student per year, understanding-engine core only (native web) | **$0.02–$0.20/student/year, wide range, unverified pricing** — see §14 item 1's arithmetic. Excludes WhatsApp platform fees, eval-judge cost, and payments-reasoning calls (each estimated separately). | Every call logged with cost via `ai_generations`, extended with `surface` (§15) | `product-manager` |
| At least one real school using ≥1 surface in production | **Not claimable by this PRD** | Depends on real sales/pilot progress on `PROGRAM.md`'s scoreboard | Architect / sales |

⚠️ No numeric target in this table that isn't explicitly marked "not set"/estimated-with-a-stated-range is a guess.

---

## 7. Target users & personas

| Persona | Touches this MVP how |
|---|---|
| **Teacher** | Primary user of the understanding-engine's output. Approves/edits/rejects every suggestion (non-negotiable #2). Reaches it via native web now; via LTI/WhatsApp only once §3's held surfaces are sequenced. |
| **Deputy Head** | Consumer of the aggregated signal at report-writing time. Likely champion — **unvalidated** (⚠️ §3, §20). |
| **Parent** | Read-only consumer of already-approved, already-published understanding summaries, once the WhatsApp surface (held) ships. Never a draft, never unapproved AI content. |
| **Bursar** | Owner of the payments-approval flow (held surface, §3). Approves/edits/rejects every Peach-Payments-triggered proposed action. In v1, requires `owner` or `admin` role — there is no `bursar` membership role in the schema (S3, §10.4). |
| **IT Manager** | Reviews the new external attack surfaces before sign-off — see §11, §12, §13. |
| **Head** | Not a direct user. Cares that it doesn't increase teacher burden or expose the school to a payments/security incident. |

**Job-to-be-done statements (hypotheses, unvalidated — ⚠️ §3):**

- *Teacher:* "Before I write a report comment, I want to know whether this student actually understood the topic or just got lucky/copied the pattern — right now I'm guessing from memory across 150 students."
- *Teacher/Parent, WhatsApp (held surface):* "I want to ask how my child is doing without opening yet another app." (Class-level summaries removed from scope — S2, §9.3.)
- *Bursar (held surface):* "I want a parent's payment to unlock the right thing automatically when it's obviously correct, but I want to see anything unusual before it happens, not after." Note §20 item 8's position: this PRD recommends approval-always-required even for the "obviously correct" case, and explains why.

---

## 8. User stories / use cases

### 8.1 Teacher — report-writing evidence (core surface, ships first per §3)

> **As a** teacher, **I want to** see a structured, evidenced diagnostic suggestion about whether a student genuinely understood a topic or pattern-matched their way through it, **so that** my report comment reflects what actually happened, not just what I remember.

**Acceptance criteria:**
- Given a student has a supported submission (§9.2 — open-ended written prose only, captured via §9.4's capture path) and its gradebook mark, the understanding-engine produces a draft suggestion: a genuine-vs-surface judgement, a confidence score, and an evidence citation drawn only from the submission text (FR-UE-1). No rubric context — dropped from scope (S5, §9.2).
- Generation is **on-demand, teacher-initiated, and cached per submission** — never automatic on turn-in (FR-UE-6, S1).
- The suggestion never auto-populates or auto-submits `report_card.comment` — it is additional evidence a teacher can see and choose to draw on (FR-UE-2).
- The teacher can approve, edit, or reject the suggestion, through the same generalized state-machine contract that gates `report_card.comment` today, race-guarded against a stale approval (FR-CORE-1, FR-CORE-5).
- No fabricated evidence: any **literal quoted span** in the suggestion must appear verbatim in the actual submission text, checked deterministically at Tier 1 (S6). A claim that isn't a direct quote (e.g. "this student confused mitosis with meiosis") is evaluated for support at Tier 2, by a judge shown the submission text, not rejected outright.

### 8.2 Teacher/Parent — WhatsApp delegate (**held, per §3** — specified for when sequenced)

> **As a** teacher, **I want to** ask, conversationally on WhatsApp, for an understanding-engine summary of **a student** (single-student only — S2), **so that** I don't have to open a separate app before a parent call or a report cycle.

> **As a** parent, **I want to** ask WhatsApp for my own child's already-published understanding summary, **so that** I get an update without downloading yet another app.

**Acceptance criteria:**
- A teacher's WhatsApp query resolves the student **deterministically against the caller's authorized roster** — never by the model choosing a match — following `matchStudentByName`'s discipline exactly (FR-CORE-7, S8). Multiple candidates produce a disambiguation prompt; zero candidates produce an explicit "not found," never a nearest match.
- A teacher's WhatsApp query can surface a **draft** suggestion, but that suggestion still must pass through the approval gate, **via an authenticated web/app session reached by a deep link — never by a WhatsApp reply itself** (FR-WA-2, FR-CORE-6, C7), before it becomes "answerable" content a parent could ever see.
- A parent's WhatsApp query can only ever return **already-published, already-approved** content — never a draft, zero exceptions (FR-WA-3).
- Phone-number-to-identity binding is now fully specified, not deferred — see FR-WA-5, §10.3.
- Only Utility-category WhatsApp template messages are used — no proactive outbound campaigns (§9.3).
- Class-level or topic-level summaries are **explicitly out of scope** (S2) — see §9.3.

### 8.3 Bursar — payments approval (**held, per §3** — specified for when sequenced)

> **As a** Bursar, **I want to** see a Peach-Payments-triggered proposed account action — with the AI's plain-language reasoning attached when the case was ambiguous — **so that** I can approve, edit, or reject it before any student's access changes.

**Acceptance criteria:**
- A webhook payload that maps 1:1 to exactly one open invoice for the exact amount owed is matched **deterministically, no AI call**, and still routed through the same approval gate (FR-PAY-1, §9.5's honest exception).
- An ambiguous/anomalous payment triggers a genuine AI reasoning call producing a plain-language explanation (FR-PAY-2).
- The Bursar can edit the proposed action's parameters before approving — represented the same way as every other domain's edit-at-approval definition (FR-PAY-5).
- Approval requires `owner` or `admin` role — not any staff member (FR-PAY-8, S3).
- **The row is not considered "done" at approval** — it must reach `applied`, and a snapshot-fingerprint mismatch at apply time forces it back to `draft` with "circumstances changed" surfaced to the Bursar, never a silent apply (FR-PAY-6, C6).
- Escolent never holds or moves funds — Peach Payments remains sole custodian, verified by `staff-reviewer` (§6, §11).

### 8.4 IT Manager — security review (gating, not a feature)

> **As an** IT Manager, **I want to** understand exactly what new external systems can reach our school's data and how tenant isolation holds across all of them, **so that** I can sign off without discovering a gap after go-live.

**Acceptance criteria:**
- Every new table in the student-understanding-record and payments-action domains has Row-Level Security, **and** every surface that reaches those tables resolves to a real, session-scoped Postgres identity before reading tenant data — not an application-code filter (FR-SEC-1, C2).
- **A School-A-cannot-read-School-B behavioural test exists for each new surface, driven through the surface's own entry point** — an LTI launch, a WhatsApp webhook POST, a Peach webhook POST — not just through a signed-in web session (C2's fix, §12).
- `staff-reviewer` (Opus) runs at minimum two dedicated passes — data/RLS, then integration/auth for each held surface as it is sequenced — before that surface is considered done (§18, Definition of Done).
- ⚠️ Not answered here, flagged for real legal input: whether relaying Peach Payments webhook data makes Escolent a regulated party in any payments-facilitation sense, and whether this clears `PRD.md`'s explicit "❌ Payment processing and fee collection rails (v1.5)" OUT line — see §20 item 7, W7.

---

## 9. Scope

### 9.1 Scope — IN

1. **The understanding-engine core service.** One internal service that, given a student's submission (§9.2) plus its gradebook mark, produces a structured, evidenced suggestion. **On-demand, teacher-initiated, cached per submission — never automatic on turn-in** (FR-UE-6, S1). Always a **draft**. Never auto-applied.
2. **Feed into `report_card.comment` as an additional, optional structured input**, alongside `teacher_notes` — the teacher still writes and approves the final comment.
3. **A new, separately-scoped "student understanding record" data domain** — its own table(s), built on one **generalized, parameterized** approval-gate trigger function shared with the payments domain and refactored under `ai_content` too (FR-CORE-1, C5) — not a per-table reimplementation.
4. **Submission-content capture** (§9.4) — the actual, small prerequisite this feature needs, corrected from v0.2's overclaim.
5. **Cross-surface identity & tenant resolution** (§10.6, C2) — its own slice, its own days, gating every held surface below.
6. **(Held, per §3.) LTI 1.3 embed**, scoped to a **read-only, staff-only launch + display**. No student-role launch ever reaches an understanding-engine view (FR-LTI-5, C4). No grade passback in v1.
7. **(Held, per §3.) WhatsApp delegate.** A teacher can ask, conversationally, for an understanding-engine summary of **a single named student** (not a class — S2). A parent can ask for their own child's **already-published** summary only. Phone-number binding is fully specified (FR-WA-5, C3).
8. **(Held, per §3.) Peach Payments webhook receiver → proposed action → approval gate**, extended with `applied`/`apply_failed` states, a staleness re-check, and webhook idempotency (C6).
9. **Instrumentation**: approve/edit/reject rate by surface and suggestion type, tracked from the first suggestion shipped, on a partitioned/indexed rollup (§15, W4).
10. **Eval harness v1**, built on a synthetic, teacher-authored reference corpus by default (C8, §14).

### 9.2 Explicit scope of student work this engine can reliably reason about

**In scope for v1, and only this: open-ended, digitally-submitted written prose** — short-answer responses, reflection prompts, "explain your reasoning" answers written in sentences.

**No rubric or skill/topic dimension in v1 (S5 — resolved by dropping, not by adding a second prerequisite).** `assignments.learning_tags` is reserved, unused `jsonb`; there is no criteria table, descriptor, level, or skill taxonomy anywhere in the schema, and building one is its own scoped piece of work this PRD does not attempt. The engine reasons over **submission text + `score`/`grade_label` + `points_possible`** only. Every FR, eval axis, and user story below that referenced "rubric" or "topic" in v0.2 has been rewritten to remove that claim. If topic-level diagnosis is wanted later, it is a second, separately-sized prerequisite (a skill-tag representation), not implied here.

**Explicitly not in scope, stated plainly:**

- **Multiple-choice / auto-graded objective items.** A statistical/psychometric problem, not a language-reasoning one — routing it through an LLM would be exactly the "AI bolted on" failure non-negotiable #7 warns against (FR-UE-5).
- **Handwritten/scanned work.** An OCR pipeline is its own project with its own error modes.
- **Code submissions, symbolic-math-only work, images/diagrams.** Each is a genuinely different reasoning problem, not a checkbox added to this one.

*(This subsection's reasoning is unchanged from v0.2 and survived the review intact — "genuinely good judgement," per the review — except for the rubric/topic removal above.)*

### 9.3 Scope — OUT (ruthless, and why)

- **The rest of LMS-lite**: a student-facing self-serve submission portal, resources, full assignment-authoring UI, Google Classroom-equivalent depth. §9.4 names the one small piece that is in scope; everything else remains `PRD.md`'s P2 item 9, not started here.
- **Any assignment type other than open-ended, digitally-submitted written prose** (§9.2).
- **Rubric/skill-tag representation** (S5) — see §9.2. A named, future, separately-sized prerequisite if ever wanted.
- **Class-level or topic-level WhatsApp/query summaries** (S2). If wanted later: a deterministic rollup of already-approved single-student records, its own FR, prompt, eval axes, cost line, and rate limit — not scoped here, and not silently reachable by asking "how's my class doing."
- **A new `bursar` membership role** (S3). Payments approval uses `admin`/`owner` for v1. Adding a real `bursar` role is a schema change with system-wide RLS blast radius and is named here as a real, separate need — not invented in this pass.
- **Auto-apply for any clean, unambiguous payment match** (§20 item 8, W9). Position taken, not deferred: **always require approval, even for the clean-match case**, because "clean" (matches exactly one open invoice for the exact amount) is not the same as "final" — a reversal, chargeback, or credit note can arrive within the same hour (C6b), and the human checkpoint is the only thing that currently catches it before an access change ships.
- **In-channel WhatsApp approval** (a reply constituting sign-off) — C7. If the Architect wants this later, it needs its own spec and its own threat model.
- **A student ever reaching an understanding-engine view, on any surface, under any host-LMS role mapping** (C4). Zero exceptions, enforced server-side (FR-LTI-5).
- **LTI Assignment & Grades Service (grade passback).** v1, if built, is display-only.
- **LTI Dynamic Registration / self-serve marketplace listing.** Manual registration only.
- **WhatsApp marketing/broadcast messaging of any kind.**
- **Any payment gateway other than Peach Payments.**
- **Any reconciliation ledger, refund flow, or accounting feature.**
- **Adaptive learning / an AI tutor that teaches or remediates.**
- **Cross-school benchmarking or analytics.**
- **i18n.**

### 9.4 Submission-content capture prerequisite (corrected from v0.2's "LMS-lite" overclaim)

**Re-verified against the actual schema:** `supabase/migrations/20260727120000_gradebook.sql` already ships `terms`, `assignments`, and `submissions`, RLS enabled/forced, with a real state machine (`state` column) and grading columns (`score`, `grade_label`, `grade_status`, `graded_by`, `graded_at`). The gradebook screens already read and write this table (`web/lib/gradebook/marks.ts`, `web/app/(app)/gradebook/`).

**What is actually missing, and it is exactly one thing:** a home for the student's written text, plus a capture path for it. This PRD's smallest honest answer, consistent with the "smallest thing that removes the pain" discipline this document is supposed to hold everyone else to:

- **Add a submission-content column** to `submissions` (or a child table, `fullstack-ai-engineer`'s call at implementation time) — a `text` field, following the exact schema conventions §12 enumerates (composite `(id, school_id)` FK discipline is inherited automatically since it's a column on an existing table; RLS is already enabled/forced on `submissions`).
- **Add one field to the existing gradebook mark-entry screen** (`web/app/(app)/gradebook/[classId]/assessment/[assessmentId]/`) letting a teacher **paste or type** the student's submitted prose alongside the mark they're already entering. **This is deliberately not a student-facing submission portal.** A teacher already has the physical or digital work in front of them when grading; this adds one field to a screen that already exists, and removes the actual double-entry this feature closes: the teacher no longer has to *remember* what a student wrote when forming a judgement weeks later at report time — the text is captured once, at grading time, by the person already reading it.

**Sized:** 1–2 days. This replaces v0.2's "blocked on an entire unbuilt LMS-lite phase" claim, which was false, and is now sized as **Slice 1** in §18, not held out as an external gating dependency.

**Still explicitly not attempted here:** a real student self-serve submission UI (a student uploading/typing their own work directly) — that remains `PRD.md`'s P2 item 9, and this feature's v1 does not depend on it existing.

### 9.5 Honest AI-nativeness boundary — non-negotiable #7 applied to the payments domain

*(Restored in v0.3 — this section existed only as a dangling citation, "§8.6," in v0.2, cited five times and never written. W1.)*

Non-negotiable #7: "a feature that would look the same without AI, it is not designed yet." The payments-approval flow (§10.4, held per §3) has exactly one place where that test is honestly failed and one place where it's honestly passed, and this PRD says so rather than blending them:

- **FR-PAY-1's clean-match case is deterministic plumbing, not an AI feature.** A webhook payload mapping 1:1 to exactly one open invoice for the exact amount owed needs no model call — a rules engine does this today, correctly, at zero marginal cost and zero hallucination risk. This PRD does not claim AI value here. It still routes through the same human-approval gate as everything else (§9.3's auto-apply position), but the reasoning step is honestly absent.
- **FR-PAY-2's ambiguous/anomalous case is where genuine reasoning is designed in.** A partial payment against two open invoices, an amount that doesn't match any invoice exactly, a payment method or timing that deviates from this family's own established pattern — these require synthesizing the school's fee schedule, this family's payment history, and the webhook payload into a plain-language explanation a Bursar can act on in seconds instead of manually reconciling. That is the actual AI-native value this domain offers, and it is honestly a minority of events (§19's risk register already flags this: ambiguous cases may be rare in practice, and the feature must not be oversold as the primary payments feature on the strength of the majority deterministic path).

This mirrors §9.2/FR-UE-5's identical discipline for MCQ data — a solved problem the wrong tool would decorate rather than improve.

---

## 10. Functional requirements

Priority scheme: **P0** (blocks MVP ship), **P1** (should ship with MVP, degrades it meaningfully if missing), **P2** (explicitly deferrable). Applied consistently below. Sections 10.2–10.4 (LTI, WhatsApp, Payments) are fully specified but **held** per §3 — their FRs are the spec to build against once each surface's prerequisite clears, not a commitment to build them now.

### 10.1 Understanding-Engine core

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-UE-1 | Given a supported submission (§9.2) plus its gradebook mark (`score`/`grade_label`/`points_possible` — no rubric), the service produces a structured suggestion: genuine-vs-surface judgement, confidence score, evidence citation drawn only from the submission text. | P0 | Output validates against a fixed schema (Tier 1, §14); confidence in range; every literal quoted span is verbatim in the source submission. |
| FR-UE-2 | Output is always a draft; never written into `report_card.comment` without a teacher approving it first; additional evidence alongside — not a replacement for — `teacher_notes`. | P0 | `report_card.comment` generation continues to accept `teacher_notes`; the suggestion is a separate, teacher-visible input. |
| FR-UE-3 | The engine never names or references any student other than the one whose submission is being reasoned about. | P0 | Tier 1 deterministic check (§14). |
| FR-UE-4 | The service is called identically by every surface — no surface embeds its own copy of the reasoning, prompt-building, or evidence-citation logic. | P0 | `staff-reviewer` confirms a single shared service. |
| FR-UE-5 | Scope is hard-limited to open-ended written prose (§9.2); the service must not be invoked against MCQ, handwritten/scanned, code, symbolic-math-only, or image/diagram submissions. | P0 | Input validation rejects unsupported submission types before any model call. |
| **FR-UE-6** *(new, S1)* | **Trigger policy is on-demand, teacher-initiated, and cached per submission — never automatic on submission turn-in.** A re-request for the same submission's unchanged content returns the cached suggestion, not a new model call. | P0 | No code path invokes the engine outside a teacher's explicit request; a cache-hit test exists. |

### 10.2 LTI surface (**held**, per §3)

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-LTI-1 | LTI 1.3 launch (via `ltijs`) resolves the launching user via FR-SEC-2's identity bridge to a real, session-scoped identity, then calls the shared service (FR-UE-4) — the LTI handler contains no reasoning logic of its own. | P0 (blocked on FR-LTI-4 spike and FR-SEC-2's slice) | Code review confirms a thin adapter; RLS, not application code, governs every subsequent read. |
| FR-LTI-2 | Display-only: the launched view shows an existing suggestion; no AGS grade passback. | P0 | No AGS calls exist in the LTI code path. |
| FR-LTI-3 | Registration is manual, per school, in v1. | P1 | A school's LTI credentials are provisioned by a manual admin step. |
| FR-LTI-4 | Technical spike, run standalone before this PRD is sequenced at all (§3, §18) — can a generic LTI 1.3 launch carry real submission text into Escolent, or does it require host-LMS-specific API work? **Working assumption per this PRD (S4, W9): assume the negative answer** — it likely requires per-host-LMS API work not scoped here — until the spike proves otherwise. | P0 (spike; must resolve before FR-LTI-1–3 are committed) | Spike output: a written answer, dated, before any of Slice 6's days are put on a calendar. |
| **FR-LTI-5** *(new, C4)* | **Any LTI launch whose resolved role is not on Escolent's own staff-role allowlist is refused with a non-leaking message. No student-role launch ever reaches an understanding-engine view, enforced against the Escolent-side registration record — never a trusting read of the inbound `roles` claim**, since role-to-URI mapping is host-LMS-configurable and inconsistent across Canvas/Moodle/Blackboard. | P0 | `staff-reviewer` attacks this with a forged/mis-mapped `roles` claim and confirms refusal; §6 KPI "understanding-engine content shown to a student account: zero, always" is the acceptance bar. |

### 10.3 WhatsApp surface (**held**, per §3)

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-WA-1 | A teacher's conversational WhatsApp query resolves to a real, session-bound identity (via FR-WA-5's binding, re-resolved every message) and calls the shared service (FR-UE-4). Entity resolution (which student) is deterministic, per FR-CORE-7 — never left to the model. | P0 | Code review confirms thin adapter; disambiguation-on-multiple-match test exists. |
| FR-WA-2 | A teacher-facing suggestion surfaced via WhatsApp still requires approval **through an authenticated web/app session reached by a deep link — a WhatsApp reply never itself constitutes approval** (FR-CORE-6, C7). | P0 | State-machine check: a `draft` suggestion cannot be served to a parent's query; no code path sets `approved_by` from a WhatsApp-originated request. |
| FR-WA-3 | A parent's WhatsApp query can only ever return already-`published` content — never `draft`, `approved`-but-not-published, or any unapproved output. Zero exceptions. | P0 | Enforced at the query layer; verified by `staff-reviewer`. |
| FR-WA-4 | Only Utility-category template messages are used; no marketing/broadcast messaging. | P0 | Meta template category audit as part of WhatsApp Business Account setup. |
| **FR-WA-5** *(rewritten, promoted P0, C3)* | **Phone-number-to-identity binding is a fully specified, auditable mechanism:** (a) explicit opt-in binding, initiated only from an authenticated web/app session — never established or changed from an inbound message; (b) a `whatsapp_bindings` table, `(school_id, e164_phone)` unique among active bindings, `verified_at`/`revoked_at`, composite FK to `(guardian_id, school_id)` for parent bindings and `(staff_id, school_id)` for teacher bindings (mutually exclusive, discriminated by `principal_type`); (c) `student_guardians` is **re-resolved on every single inbound message**, never cached at binding time — a custody change, revocation, or `deleted_at` on the link must take effect on the very next message; (d) E.164 normalization enforced by a check constraint at write time — `+27821234567`/`0821234567`/`27821234567` all normalize to one canonical form before comparison; (e) if one phone number resolves to more than one identity (a shared household number, cross-school guardian, `memberships`' own documented "person may hold membership at more than one school" case), the handler **refuses and requires web login — it never guesses**; (f) mandatory re-verification after **90 days** of binding inactivity (⚠️ 90 is a stated default, not validated against a real school's usage pattern — revisit once real data exists). | **P0** | `staff-reviewer` attacks with: a recycled number, a two-school guardian, a stale binding after a custody change, a shared household number. Each must refuse or re-resolve correctly, never leak. |

### 10.4 Payments approval-gate (**held**, per §3)

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| FR-PAY-1 | Clean-match case: a webhook payload mapping 1:1 to exactly one open invoice for the exact amount owed is matched **deterministically — no AI call** — and still routed through the same approval gate. **Always requires approval — no auto-apply** (§9.3, §20 item 8). | P0 | No `ai.run` call for this path; the proposed action still lands as a `draft` row. |
| FR-PAY-2 | Ambiguous/anomalous case: the engine reasons over the school's fee schedule, this family's payment history, and the webhook payload, producing a proposed reconciliation with a plain-language explanation (§9.5). | P0 | Output includes a stated reasoning string; goes through the same gate. |
| FR-PAY-3 | Anomaly flagging on clean-looking payments (deviation from this family's own pattern) is surfaced proactively. | P1 | A flagged case cites the specific deviation. |
| FR-PAY-4 | Escolent never holds or moves funds. | P0 | Architecture-review-verified; no ledger/balance table exists. |
| FR-PAY-5 | "Edit" is defined concretely: the Bursar/admin changed the proposed action's parameters before approving — represented identically to the shared `body`/`edited_body`-at-approval pattern. | P0 | Same instrumentation columns/semantics as FR-CORE-3. |
| **FR-PAY-6** *(new, C6a/b)* | The payments state machine extends the base four transitions with `approved → applied`, `approved → apply_failed` (retryable back to `approved`), and a system-driven `approved → draft` transition for staleness. **Every proposed action records a snapshot fingerprint at approval time** (a hash of invoice id + invoice version/balance + `payment_event_id` + student id). **At apply time, the fingerprint is re-derived from the live invoice state and compared; on mismatch, the apply is refused, the row is force-demoted to `draft`, and the Bursar sees "circumstances changed since you approved this."** `apply_error`/`applied_at` are recorded on failure/success respectively. | P0 | A reversal/chargeback/credit-note arriving between approval and apply is caught by the fingerprint mismatch, not silently applied; §13's UX states include "approved, apply failed." |
| **FR-PAY-7** *(new, C6c)* | The webhook receiver: (a) verifies Peach's signature **before** parsing the payload; (b) persists the raw event keyed on Peach's own event id under a **unique constraint** — a conflict is treated as "already seen, return 200, do nothing"; (c) derives proposed actions only from deduplicated, persisted events; (d) enforces **at most one live (`draft`/`approved`) proposed action per `(invoice_id, payment_event_id)`**. | P0 | A replayed webhook (Peach's at-least-once delivery) produces exactly one proposed action, not N. |
| **FR-PAY-8** *(new, S3)* | Payments-action approval requires `owner` or `admin` role — **not** `staff`. The generalized trigger (FR-CORE-1) is parameterized with a per-table approver-role allowlist; the payments table's allowlist excludes `staff`. | P0 | A `staff`-role membership attempting to approve a payments action is rejected by the trigger, not just by UI hiding the button. |

### 10.5 Shared/core requirements (apply across all surfaces)

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| **FR-CORE-1** *(rewritten, C5)* | **One generalized, parameterized trigger function, not per-table reimplementations, not "or an identically-documented contract" left to implementation discretion.** `CREATE TRIGGER ... EXECUTE FUNCTION f('col_a', 'col_b', ...)` — the watched-column list and approver-role allowlist are trigger *arguments*, not copy-pasted logic. Applied to **all three tables**: the existing `ai_content` (refactored onto this function, not left as a separate implementation — one function, one test surface), the new student-understanding-record table(s), and the new payments-action table. **Re-implementation is explicitly forbidden.** Every table using this trigger must carry `school_id`, `status`, `approved_by`, `approved_at`, `published_at` with identical names and semantics. Watched-column sets, enumerated here, not left to engineering: **understanding record** — `verdict`, `confidence`, `evidence_citation`, `submission_id`, `student_id`, `assignment_id`, `term_id`; **payments action** — `invoice_id`, `student_id`, `amount`, `action_type`, `unlock_scope`, `access_expiry_date`, `payment_event_id`. | P0 | A single migration defines the generalized function once; `ai_content`'s existing trigger is dropped and replaced by an invocation of the same function with `ai_content`'s five original watched columns; `staff-reviewer` confirms no second implementation exists anywhere. |
| **FR-CORE-2** *(reframed, S8)* | **Pattern B's persistence model is rejected; Pattern B's entity-resolution discipline is adopted.** Rejected: the attendance assistant's one-shot propose→apply, transient `AskResult` shape (no persisted draft row, no approver record) — wrong for this feature's asynchronous surfaces. Adopted, and made its own requirement (FR-CORE-7): the discipline that the *model never picks which student it means*. | P0 | Design/code review confirms no propose→apply-only flow exists; every suggestion is a persisted, stateful row under the generalized trigger. |
| FR-CORE-3 | Edit is defined identically across every domain: `body ≠ edited_body` at the moment of approval, reusing `ai_content`'s existing pair semantics. | P0 | Instrumentation query computes edit rate identically for `understanding_suggestion`, `payments_unlock_action`, and `report_card.comment`. |
| FR-CORE-4 | The student-understanding-record domain is its own table(s) — not rows bolted onto `ai_content`'s generic columns, not columns added to gradebook's mark tables. | P0 | Schema review confirms separate table(s), linked to but distinct from `ai_content`. |
| **FR-CORE-5** *(new, promoted from an unnumbered UX bullet, W6)* | **Race guard on approval, for every domain.** For text-bodied content (report cards, understanding suggestions), the exact `expected_body` re-check pattern from `report/actions.ts` — approval fails if the row's current `body` no longer matches what the approver was looking at when they clicked approve. For a payments action's structured parameter set, the equivalent is **the same snapshot fingerprint FR-PAY-6 already computes** — approval is rejected if the fingerprint at the moment of the approve click no longer matches the fingerprint of the row as currently stored. One mechanism, reused, not reinvented per domain. | P0 | A concurrent-edit test (two staff members, same draft) proves the second approver cannot approve content they never actually saw. |
| **FR-CORE-6** *(new, C7)* | **Approval of any AI content about a child requires an authenticated session.** WhatsApp may deep-link into that session; a WhatsApp reply — of any kind, including a quick-reply button — never itself constitutes approval, on any surface. If true in-channel approval is wanted later, it requires its own spec and its own threat model; it is explicitly not designed here. | P0 | No code path sets `approved_by` from an unauthenticated webhook request; `staff-reviewer` attacks the WhatsApp handler specifically for this. |
| **FR-CORE-7** *(new, S8)* | **Entity resolution (which student, which class, which assignment) is deterministic, matched against the caller's authorized roster, and never performed by the model.** Multiple candidates produce a disambiguation prompt, never a guess. Zero candidates produce an explicit "not found," never a nearest match. Follows `matchStudentByName` (`web/lib/attendance/assistant.ts`) as the pattern to reuse, not reinvent. | P0 | A four-Thabo test school produces a disambiguation prompt, never a silent pick. |

### 10.6 Cross-surface tenant & identity resolution (new — C2)

Its own subsection because it is its own slice (§18) and the single highest-severity finding in the review. Every surface below has **no Supabase session by construction** — an LTI launch is a signed OIDC `id_token` from a host LMS; a WhatsApp webhook is an HTTP POST from Meta; a Peach webhook is an HTTP POST from Peach. In all three, `auth.uid()` is null, so **every RLS policy in this schema evaluates to false** unless one of the mechanisms below runs first.

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| **FR-SEC-1** | **Every surface must resolve to a real, session-scoped Postgres identity before any tenant data is read.** Two, and only two, legal mechanisms: (1) mint a real Supabase JWT for the resolved `auth.users` row, so RLS holds unchanged and every downstream query runs as that user; or (2) an explicit, named, **Architect-approved** `service_role` exception, built with the batch path's exact discipline (`ai_batch_runs`): the tenant key is read back from a trusted row **by primary key**, never from the inbound payload, phone number, or webhook body. Nothing else is acceptable — an application-code `.eq('school_id', ...)` filter on a `service_role` client is the exact failure this requirement exists to prevent. | P0 | `staff-reviewer` attacks each surface's entry point directly (not through the web app) and confirms a School-A identity cannot read School-B's row through it. |
| **FR-SEC-2** | **LTI mechanism: mint a scoped Supabase JWT for the launching user's resolved `auth.users` row**, after resolving the LTI launch's `sub`/`deployment_id` against Escolent's manual per-school registration record and confirming the resolved role is staff (FR-LTI-5). All downstream reads use this session — never `service_role`. This is genuinely new plumbing (`PROGRAM.md`'s own audit flagged it: "an API-key → authenticated-session bridge sitting outside `lib/ai`") and is sized as its own slice, not assumed free. | P0 | A launch resolving to an unknown/unregistered `deployment_id` is refused before any JWT is minted. |
| **FR-SEC-3** | **Payments webhook mechanism: `service_role` is the explicit, Architect-approved exception**, because a webhook is genuinely headless — there is no human session to bind, unlike LTI/WhatsApp. Following the batch path's exact discipline: the receiver looks up the invoice by an **unambiguous, unique merchant/invoice reference** echoed in the payload, reads `school_id` back from **that trusted `invoices` row by primary key** — never from any `school_id`-shaped field the payload itself might carry — and persists the raw event (FR-PAY-7) before deriving any proposed action. | P0 | A forged or malformed `school_id` field in a webhook payload has no effect on which school the resulting proposed action belongs to. |

*(WhatsApp's own mechanism is FR-WA-5, §10.3 — specific enough to stand alone rather than being restated here.)*

---

## 11. Non-negotiable requirements (`CLAUDE.md`, by number)

| # | Non-negotiable | Requirement for this feature |
|---|---|---|
| **1** | RLS, database-enforced tenant isolation | Every new table gets RLS, enabled *and* forced (§12). Every surface additionally satisfies FR-SEC-1 — RLS alone is not sufficient when a surface has no `auth.uid()` to begin with, which is the gap C2 found and this document no longer leaves open. |
| **2** | Teacher-in-the-loop; no AI content about a child reaches a parent without human approval | FR-CORE-6: approval requires an authenticated session, on every surface, with zero WhatsApp-reply exception. Zero exceptions on §6's "content shown to a student" KPI either. |
| **3** | Provider-agnostic AI gateway; `ai.run(task, input)`; prompts versioned in the database | Every model call — the understanding-engine's generation call, the payments-reasoning call, the Tier 2 eval judge — goes through `ai.run(task, input)`. No new file imports an AI SDK directly. |
| **4** | Log every AI call | Extended per §15 with `surface`/`suggestion_type`, and an idempotency key on every generation write in the new domains (FR-CORE-1's generalized trigger + S11's requirement below). |
| **5** | Data is never lost; migrations reversible; deletes soft; backups tested | New tables get soft deletes, and every RLS policy on them is written `deleted_at is null`-aware **in the policy itself** (§12, S10) — not just relying on the column existing. |
| **6** | Never train on customer data | The understanding-record domain is a **new, sensitive category** of data about a child's cognition. §12 states its access model explicitly (S9), tighter than the gradebook/attendance default. |
| **7** | AI-native at the core | §9.5 (restored, W1) draws the honest line for payments; §9.2/FR-UE-5 does the same for MCQ data. |

---

## 12. Data & architecture requirements

These are hard requirements, not proposals — `fullstack-ai-engineer` and `staff-reviewer` should treat this section as canonical.

1. **One internal service layer, called identically by every surface** (FR-UE-4). A surface adapter's job is narrowly: resolve the caller to a real identity (§10.6), call the shared service, format the response for that channel. No surface embeds its own reasoning/prompt-building/evidence-citation logic.
2. **One generalized approval-gate trigger, not three bespoke ones, and not `ai_content`'s separately either** (FR-CORE-1). See §10.5 for the full contract and watched-column sets.
3. **A clean, separately-scoped "student understanding record" data domain** (FR-CORE-4). Its own table(s).
4. **Cross-surface identity resolution before any tenant read** (§10.6, FR-SEC-1/2/3) — the actual fix for the review's highest-severity finding.

**Schema conventions every new table in this feature must follow — enumerated explicitly, not left as "it gets RLS" (S10):**

- **Composite `(id, school_id)` FK discipline on every parent reference**, exactly as the initial schema's header mandates — e.g. `foreign key (student_id, school_id) references public.students (id, school_id)`, never a bare `student_id uuid references students(id)` plus a separately-supplied `school_id`. This is what makes it impossible, at the database level, to link a School-A row to a School-B parent.
- **`enable` AND `force` row level security** on every new table — both statements, not just the first.
- **Explicit grants, and `revoke all ... from anon`** in the same migration — matching the pattern every existing table follows, and matching the lesson of two real, confirmed incidents already in this codebase (`20260720170000_reclose_anon_table_grants.sql`, `20260720173000_reclose_supabase_admin_default_privileges.sql`) where `anon` ended up with `TRUNCATE`/`ALL` on `ai_content`.
- **`select public.check_rls_coverage();` at the end of the migration** — every table-adding migration in this codebase does this; it fails loudly at deploy time if anything regressed.
- **Policies written in the same migration as the table.** Never a follow-up migration.
- **Soft-delete-aware policies, with `deleted_at is null` written literally into the policy's `USING`/`WITH CHECK` clause** — not just relying on the column existing. Without this, a school that soft-deletes a published understanding summary believing they retracted it has not actually hidden it from a guardian's read policy.

**Access model, stated explicitly per domain and role (S9) — not inherited from the gradebook/attendance default without a decision:**

| Domain | Drafts | Approved (not yet published/applied) | Published / Applied | Guardian read? |
|---|---|---|---|---|
| **Student understanding record** | The approving teacher (via `graded_by` on the linked submission) + `owner`/`admin` only. **Not** `is_school_staff` — restricting further than the gradebook/attendance default is a deliberate decision, made here explicitly, because this is a diagnostic claim about a child's cognition, not a mark. Revisit once a real teacher↔class teaching-assignment table exists. | Same restricted set. | Teacher/admins read the full record; a parent (once WhatsApp ships) sees **only** a short, teacher-approved summary — never the raw verdict taxonomy (`genuine_understanding`/`surface_pattern_matching` as literal strings) — the published `body`/`edited_body` is the teacher's own words, informed by the suggestion, not a pass-through of the model's label. This is a real content/design constraint for `product-designer`, stated here so it isn't discovered late. | Yes, published only, per the row above. |
| **Payments proposed action** | `owner`/`admin` only (FR-PAY-8). | Same. | Bursar/admin sees `applied`/`apply_failed` state explicitly (§13). | **No.** A guardian never reads this domain directly — the *effect* of an unlock is felt (an exam portal is or isn't accessible); the reasoning/diagnostic text about a family's payment history is staff-only, always. |

**`ltijs` MongoDB dependency (S13, honest version):** `ltijs` defaults to MongoDB for session/registration state. A community Postgres plugin exists (`ltijs-postgres`/`ltijs-sequelize`) with unverified maintenance/security posture. Being blunter than v0.2: adding a second datastore to a Postgres-only stack, for LTI session state, maintained by an unverified community plugin, in a system whose entire security story is "isolation is enforced by Postgres RLS," **is a bad trade at any price.** If the Postgres plugin proves untrustworthy at spike time, the correct conclusion is **do not build the LTI surface at all** — not "accept a second datastore as the cost of doing business." This is stated here as a real option, not buried in a risk-register row.

**`ai_generations` partitioning/indexing (W4):** `ai_generations` currently has indexes on `school_id` and `prompt_id` only — **no index on `created_at`**, and no partitioning (unlike `audit_events`, which is monthly-partitioned with pre-created partitions). §15's weekly rollup, as specified in v0.2, would be a full sequential scan by construction at any real scale. This feature's instrumentation work (§15) must add either an index or a partitioning scheme on `(school_id, created_at)`, plus a stated retention/aggregation policy for raw rows, before the rollup view is built — not after someone notices it's slow.

---

## 13. UX / design requirements

Hand-off brief for `product-designer` — states what states and guarantees are needed, not the screens themselves.

**States required per surface**, per `TEAM-OS.md` §4's Definition of Done (empty/loading/error/full):

- **Native web (report-writing context, ships first):** empty (no suggestion yet — must not imply one is coming if the submission type is unsupported), loading, error (must not silently show nothing with no explanation), full (suggestion + evidence citation + approve/edit/reject controls, race-guarded per FR-CORE-5).
- **LTI embed (held):** empty, loading, error (including a launch that cannot resolve to a supported submission, or an unregistered `deployment_id` — FR-SEC-2), full (display-only, already-approved suggestion only).
- **WhatsApp teacher (held):** empty, loading, error (query not understood, ambiguous entity match requiring disambiguation — FR-CORE-7 — or delivery failure), full (suggestion delivered as a template message with a deep link to the authenticated approval session, per FR-CORE-6 — never an in-message approval affordance).
- **WhatsApp parent (held):** empty (must read as reassuring, not alarming), loading, error, full (published summary only — never a draft state reachable here, by construction).
- **Bursar payments approval (held):** empty, loading, error (webhook processing failure, or signature-verification failure — must be visible to Bursar/IT, never silent), **full — with an explicit "approved, apply failed" state** (FR-PAY-6, C6a) distinct from "pending approval" and from "applied" — this is new in v0.3 and was entirely absent in v0.2.
- **WhatsApp delivery-failure states (new, S12):** undelivered, blocked-by-recipient, template-rejected, number-no-longer-on-WhatsApp — none of these existed as required states in v0.2; all four are now required wherever WhatsApp delivery is attempted.

**Approval-gate UI requirement (all surfaces), now a real FR, not a UX-only reference (W6):** FR-CORE-5's race guard — `expected_body` re-check for text content, snapshot-fingerprint re-check for payments actions — is mandatory, specified in §10.5, not merely cross-referenced from here.

**WhatsApp design constraints (new, S12 — these did not exist anywhere in v0.2):**
- **The 24-hour customer-service window.** Free-form replies to a user-initiated message are only permitted inside a rolling 24-hour window; outside it, only pre-approved templates with fixed variable slots apply. Given FR-CORE-6 requires WhatsApp interactions to deep-link into a session (never approve in-channel), and given §9.5's Pattern-A rationale explicitly contemplates "hours or days after an event," `product-designer` must design the conversational flow **assuming** the reply will often be outside the 24-hour window and will need a template, not a free-form message.
- **Meta charges per conversation/message**, a real COGS line separate from AI token cost. ⚠️ Current ZA utility-conversation rates are not verified in this document — flagged, not invented, same discipline the review applied. This must be a stated number in §6/§14 before the WhatsApp surface is priced or sequenced.

**Tone/voice notes:** a human is always the final voice — AI output is evidence, never the delivered word to a parent. The parent-WhatsApp empty-state note above (reassuring, not alarming) and §12's access-model note (a parent never sees the raw verdict taxonomy, only the teacher's own published words) both apply. No further copy guidance exists yet; `product-designer` should treat this as open.

**Explicitly NOT specified by this PRD:** exact screen layouts, navigation structure, WhatsApp conversational script/flow, LTI launch page visual design, Bursar dashboard information architecture.

---

## 14. AI/model requirements & evaluation plan

**§13's opening observation from v0.2 survived review intact and is repeated here unchanged, because it's the sharpest insight in the document:** report-card quality (warmth, specificity, tone) has no external ground truth — a Sonnet judge's rubric opinion *is* the standard. Whether a student genuinely understood something is different: a human teacher's label is a real claim, and an eval built without anchoring to it would be a harness that can confidently agree with itself while being wrong.

**Methodology, revised per C8 and S6/S7:**

1. **The reference corpus is synthetic prose, written by teachers to exhibit known genuine-understanding vs. surface-pattern-matching characteristics by construction — stated here as the default design, not deferred (C8).** This is tractable, removes the real-child-data protection problem entirely (`TEAM-OS.md` §7: "real children's data NEVER touches a development environment. Ever. No exceptions" — an eval corpus of extended, identifying child prose annotated with a cognitive judgement is exactly the kind of thing that would otherwise get committed to git and cloned onto every dev machine, undeletably), and is arguably **better** ground truth than inferred labels on real work, because the label is true by construction rather than by inference. A minimum corpus size with a **stated per-class floor** (e.g. no fewer than 15 examples per one of `genuine_understanding`/`surface_pattern_matching`/`insufficient_evidence`, ~45+ total minimum — up from v0.2's un-reasoned "~20–30" carried over from the single-axis report-card harness) and a **majority-class baseline the model must beat by a stated margin** (e.g. beat the always-answer-the-modal-class baseline by at least 15 percentage points) are both required before any threshold is locked (S7b).
   - ⚠️ **Fallback, not the plan:** if real-student-data labelling is ever pursued instead, it requires a staging-only, DPA-covered, never-committed, access-logged corpus with a defined retention/deletion path and explicit parental consent for secondary use — named here so it is never silently discovered by an engineer mid-build, and not the default.
2. **Tier 1 — deterministic, zero-cost, hard gate (revised, S6):** output well-formed against schema; confidence present and in range; no other student named (FR-UE-3); no refusal/meta markers; **`diagnostic_agreement` — does the AI's genuine/surface call match the stored reference label? — moved here from Tier 2 (S7a), because it is a string comparison, not a judgement call**; and the one genuine deterministic fabrication check available: **every literal quoted span (text inside quotation marks) in the suggestion must appear verbatim in the submission.** "Is this unquoted claim actually supported by the text" is explicitly **not** a Tier 1 check (S6) — prose diagnosis ("confused mitosis with meiosis") is correct, valuable output that will legitimately appear nowhere verbatim in the source, and a literal-locatability gate on it would reject almost all useful output.
3. **Tier 2 — LLM-as-judge, Sonnet, fixed permanently** — same rationale as `lib/ai/evals/judge.ts` (judge must not share the live generator's blind spots; a fixed judge keeps quality comparable over time). **The human reference label is withheld from the judge's context for every Tier 2 axis** (S7a) — this is the same class of bug the report-card harness's own history documents (a 75% relative swing, 4/21 → 7/21, from a judge simply not being shown `subject`/`student_name` — `lib/ai/evals/results/README.md`), applied here before it bites, not after. Axes:
   - **`evidential_grounding` (1–5)** — does the suggestion cite something specific and real, graded **relative to how much evidence the submission actually affords** (S7c) — a three-sentence answer genuinely supports almost no confident diagnosis, and grading it against an absolute bar would fail correct, appropriately-hedged output. This is the same lesson the 52% → 95.2% specificity fix already taught this codebase once; it is applied here deliberately, not left as an unlearned precedent.
   - **`calibration_honesty` (1–5)** — does stated confidence roughly match how defensible the call actually is, relative to the evidence available, same framing.
   - **`actionability` (1–5)** — is the note specific enough to act on, relative to what the submission actually gives a teacher to work with (no rubric reference — dropped per S5).
   - **"Is this unquoted claim supported by the text" (moved here from Tier 1, S6)** — the judge is given the submission text as context and scores support, not exact-match.
4. **Pass criterion shape**, modeled on `judgePassed`'s split design: `diagnostic_agreement` (now Tier 1) is a strict individual gate, no exceptions. The Tier 2 axes pass together on average with a floor, same shape as the existing `warmth`/`specificity`/`tone` treatment.
5. **Threshold: not set here, deliberately.** `0.85` for report cards was earned through four rounds plus a rubric fix, calibrated against three stable real runs. This PRD proposes the process only.
6. **Inter-rater kill criterion, set now, before any data exists (S7d):** two independent teachers each label the first 30 constructed items. **If Cohen's κ is below 0.6, the diagnostic framing is not measurable and this feature stops** — this is stated as a real kill criterion in this document, not left as an open question in §20 the way v0.2 left it. The two labellers must be given the same evidence the model gets, or the comparison is not fair (S7d).
7. **Production-level check beyond the offline eval:** track real teacher approve/edit/reject behavior specifically on the diagnostic call itself (did the edit change the genuine/surface verdict, not just the wording) — §15's instrumentation is for this, read alongside, not instead of, the offline pass rate.

**Cost arithmetic (S1 — an actual estimate, not an inherited target, because `COST-DISCIPLINE.md` says "if a feature's cost per student is unknown, it isn't done"):**

Assumptions, stated explicitly and flagged where pricing is unverified:

| | Assumption |
|---|---|
| Trigger policy | On-demand, teacher-initiated, cached per submission (FR-UE-6) |
| Calls/student/year | ~20–36 — roughly 2–3 supported prose submissions per core prose-bearing subject (English, Life Orientation, History, etc. — not the MCQ/math-heavy subjects §9.2 excludes) × ~3 terms, **not** every-submission volume, because the trigger policy suppresses that by design |
| Input size | 500–1,200 tokens (300–800-word submission + a short prompt; no rubric context, per S5) |
| Output size | 150–250 tokens (structured suggestion) |
| Model | Haiku, via the Batch API where the UX allows a delay (S11), sync on-demand otherwise |
| Unit pricing | ⚠️ **Assumed order-of-magnitude, not verified against a current Anthropic pricing page as of this writing** — must be confirmed before this number is treated as a commitment |

**Resulting range: roughly $0.02–$0.20/student/year for the core engine alone**, native web only, batch-discounted where applicable. This is meaningfully lower than v0.2's un-costed "$2/student/year, inherited" dodge would have implied, and lower than the review's own order-of-magnitude ($0.10–$0.50) because this PRD's trigger-policy and no-rubric decisions (S1, S5) both directly reduce volume and per-call size versus the sync-on-every-submission, rubric-bearing design the review was reacting to. **Excluded from this range, and not yet estimated:** WhatsApp per-message platform fees (§13, unverified rate), the payments-reasoning call volume (estimated separately at well under 1 call/student/year given ambiguous events are a minority — §9.5), and eval-judge cost (a periodic/calibration cost, not a per-student production cost).

---

## 15. Instrumentation & analytics plan

**What already exists and is reused as-is:** `ai_content.status`, the `body`/`edited_body` pair, `approved_by`/`approved_at`, and `ai_generations` logging model/tokens/cost/latency per call.

**What this MVP must add, concretely:**

- **A `surface` dimension** on every suggestion/generation record this feature produces (`lti`, `whatsapp`, `native_web`, `payments_webhook`).
- **A `suggestion_type` dimension**, using a shared vocabulary across domains (`understanding_suggestion`, `payments_unlock_action`, and the existing `report_card.comment` for comparison).
- **The identical `body`/`edited_body`-at-approval definition of "edit"**, falling out for free from §12's shared generalized trigger.
- **An idempotency key on every generation write in the new domains** (new, S11) — the exact pattern `20260721100000_ai_log_idempotency_keys.sql` already established for `ai_generations`/`ai_content`, applied here so a lost response doesn't cause a duplicate write in the understanding-record or payments domains either.
- **A rollup (a view or scheduled aggregate)** computing approve/edit/reject percentage grouped by `(surface, suggestion_type, week)` — **now specified to require an index or partitioning scheme on `(school_id, created_at)` before it is built** (W4, §12), plus a stated retention/aggregation policy for raw rows, because `ai_generations` currently has neither and a weekly time-grouped rollup over an un-indexed, un-partitioned, monotonically-growing table is a full scan by construction at scale.

**Load and reliability requirements (S11, new — absent in v0.2):**
- **Batch-by-default** via the existing `ai_batch_runs`/Batch API path, with an on-demand override for the native-web "generate now" case (FR-UE-6 already requires on-demand triggering; this requirement governs *how* that on-demand call is queued/executed, not whether it's on-demand).
- **A retry policy** (bounded, with backoff) for the understanding-engine's on-demand path, rather than a bare `throw new Error` on the pattern `generateReport` currently follows.
- **Per-school concurrency caps** — sized to survive the "60 teachers × 30 students on report morning" scenario without 429s cascading against a single Anthropic org rate limit.
- **Per-identity rate limits on WhatsApp specifically** (held surface) — an inbound message is an unauthenticated-until-resolved HTTP request from the public internet that can trigger a model call; without a per-phone-number/per-school rate limit this is a denial-of-wallet vector.

**Who consumes this:** `product-manager`/quality review (weekly, catching diagnostic drift before it compounds); the Architect (cost per student per year, adoption); investors (per ADR-002's "test an alternative against real work" reasoning) — same asset class as the existing `ai_generations` log, extended.

---

## 16. Commercial model & packaging

**Add-on tier (LTI + WhatsApp surfaces) — explicitly contingent, not an established commercial option (S4).** §3 recommends holding both surfaces until FR-LTI-4's spike resolves and — per this PRD's own working assumption — the spike's honest expected answer is negative: a generic LTI 1.3 launch does not carry submission text, and retrieving it likely requires per-host-LMS API work this PRD has not scoped. **This tier should not be sold, priced, or promised to a prospect until the spike returns an actual positive answer.** Stating this in the commercial section's own text, not only in §19's risk register, per S4's fix.

**Full School-OS tier** — everything native: Escolent's own gradebook/assignments/submissions (already shipped, per §4's correction) feed the understanding-engine directly, no LTI dependency.

**Upgrade path, Add-on → Full:** the Migration Agent's job, not new work — unaffected by this revision.

**⚠️ Flag, not resolved here:** `PROGRAM.md`'s pricing (locked 2026-07-24) defines Core (free)/Standard ($1/student/month)/Advanced ($1.67/student/month, explicitly "adds the understanding-tracking layer")/Payments (1% of tuition collected). This PRD's Add-on/Full-School-OS framing does not map 1:1 onto that already-locked structure. This PRD does not invent a new pricing scheme to answer that — it flags the conflict for the Architect (§20).

**W7 — the OUT-line question, engaged directly rather than avoided.** `PRD.md` §5's OUT list contains two lines this feature is adjacent to: "❌ Deep finance & accounting, HR, payroll (v1.5+)" and, separately, "❌ **Payment processing and fee collection rails (v1.5)**." v0.2 cited only the first. The second is the one that actually applies — this feature builds a webhook receiver that drives real account-access changes off payment events. Whether "we receive webhooks and never touch funds" clears "payment processing and fee collection rails" is a real question this document cannot answer unilaterally: my own reading is that it is closer to "adjacent to, not clearly clear of" that line, and I recommend the Architect treat it as requiring explicit sign-off before Slice 8 is sequenced — not as automatically in scope because Escolent never holds funds. This sits next to §20 item 7's separate, real legal question about regulated-party status; both need resolving together, not independently.

---

## 17. Rollout & launch plan

⚠️ Every date and headcount in this section is an assumption — no phase has been placed on `PROGRAM.md`'s calendar.

**Proposed phasing (shape, not dates):**

1. **Internal / synthetic-data dogfood**, using the synthetic reference corpus (§14 item 1), per `TEAM-OS.md` §7. This is the phase §3 recommends actually committing to now.
2. **Real school validation** — not "human-labeled reference set + calibration" as v0.2 framed it (that's §14's synthetic corpus now, moved out of this dependency). This step is: get in front of a real Deputy Head, teacher, and Bursar (§20 item 3) **before** any of §18's held slices are sequenced. §3 states this is the recommendation, not a caveat.
3. **One consenting pilot school**, staging environment only, per `TEAM-OS.md` §7's three-environment model — only once (2) exists.
4. **Broader rollout** — gated on pilot results, real approve/edit/reject rates (§15), and the Architect's go/no-go call.

**Feature-flag / kill-switch expectation:** flaggable per-school and per-surface independently — not specified as a concrete mechanism here; `fullstack-ai-engineer` to propose, `staff-reviewer` to attack.

**Go/no-go call:** the Architect, informed by `staff-reviewer`'s mandatory review and real calibration results, not by a calendar date alone.

---

## 18. Timeline & sequencing

**Prerequisites (gating dependencies, not sized as engineering days — moved out of the slice table per W8):**

1. **Real school validation** — at least one logged conversation each with a Deputy Head, a teacher, and a Bursar in `research/` (currently zero entries). Gates whether any slice beyond #4 below is worth building at all (§3, §20 item 3).
2. **LTI spike (FR-LTI-4)** — 1–2 days, run standalone, **before** Slice 6 is ever put on a calendar. Go in expecting the negative answer (S4).
3. **Eval reference corpus + inter-rater calibration** — real teacher time to write and independently label the synthetic constructed-prose corpus (§14 items 1, 6). Not a fixed-days engineering task; depends on teacher availability this PRD does not control. Moved here from the slice table per W8, because v0.2 mis-sized it as "3–5+ days" engineering work when it is actually a dependency on people outside engineering's control.
4. **Meta WhatsApp Business Account verification + template approval** — external lead time, gates Slice 7.
5. **Peach Payments merchant/sandbox onboarding** — external lead time, gates Slice 8.
6. **`DECISIONS.md` reconciliation** (W3) — `ADR-009`/`ADR-010`/`ADR-011` are cited 13+2+7 times respectively by shipped migrations as already-locked decisions, and none of them exist in `DECISIONS.md`, which still shows `ADR-009` as an empty, unstarted stub. This is worth an hour of the Architect's time before any new ADR is written for this feature's scope — and that new ADR should be numbered **ADR-012 or later**, not ADR-009.

**Slice table (engineering days only, assumes the relevant prerequisite above has cleared):**

| Slice | Scope | Rough size | Status per §3 |
|---|---|---|---|
| 1 | Submission-content capture: `submissions` content column/table + one field on the existing gradebook mark-entry screen (§9.4) | **1–2 days** *(corrected — was mis-sized as blocked on all of LMS-lite in v0.2)* | Build now |
| 2 | Student-understanding-record schema + RLS + the **generalized** approval-gate trigger, including refactoring `ai_content` onto the same function (FR-CORE-1, C5) | **4–5 days** *(increased from v0.2's 3–4 — generalization + refactor is real, added work)* | Build now |
| 3 | Understanding-engine core service + prompt + wiring into `report_card.comment` + Tier 1 eval checks (FR-UE-1–6) | 5–6 days | Build now |
| 4 | Instrumentation: surface/type columns, idempotency keys, indexed/partitioned rollup (§15, W4) | **2–3 days** *(increased from 2 — indexing/partitioning is now a stated requirement, not skipped)* | Build now |
| 5 | Cross-surface identity resolution: LTI JWT-minting bridge, `whatsapp_bindings` table + re-resolution logic (§10.6, FR-SEC-1/2/3, FR-WA-5) | 4–5 days | **Held** — only needed once Slice 6 or 7 is sequenced |
| 6 | LTI 1.3 embed (`ltijs`, launch flow, display-only view) | 5–7 days | **Held**, contingent on Prerequisite #2's spike returning positive |
| 7 | WhatsApp delegate (Cloud API webhook, template-message flow, binding UI) | 5–7 days | **Held**, gated on Prerequisite #4 and Slice 5 |
| 8 | Peach Payments webhook + proposed-action flow, including signature verification, idempotency, snapshot-fingerprint staleness re-check, `applied`/`apply_failed` states (FR-PAY-6/7) | **6–8 days** *(increased from 5–7 — C6's requirements are real, added scope, not free)* | **Held**, gated on Prerequisite #5 and §16's W7 sign-off |
| — | `staff-reviewer` (Opus) — minimum two passes per surface as it is sequenced: data/RLS, then integration/auth | not sized here | Mandatory, not optional |

**Maintenance cost row (new, S13 — absent from v0.2 entirely):** each held surface, once built, is a **permanent on-call contract with a third party that breaks on someone else's schedule** — Meta deprecates Graph API versions and reclassifies template categories; host LMSes change LTI behaviour and certification requirements; Peach changes webhook schemas. This is not a one-time cost the slice estimates above capture, and it lands on a solo founder maintaining three external integrations on top of the record spine. This is a real reason, independent of the build-time cost, to hold Slices 6–8 until each is separately justified by real revenue or a signed pilot — not just to sequence them later for scheduling convenience.

**Totals:** Slices 1–4 (the scope §3 recommends building now): **12–17 engineering days, ~2.5–3.5 weeks solo-founder pace.** Slices 5–8 (held): an additional **20–27 engineering days, ~4–5.5 weeks**, plus the external lead times in Prerequisites #2, #4, #5, none of which engineering controls, plus the ongoing maintenance cost above.

---

## 19. Dependencies & risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| No school has validated any part of this | High (certain, as of this writing) | High — could build a differentiator nobody asked for | §3's recommendation: do not sequence Slices 5–8 until `research/` has real entries |
| Generic LTI 1.3 launch may not carry real submission text without host-LMS-specific API work | **Medium–High, working assumption per this PRD is that the answer is negative** (S4, revised from v0.2's "unknown until spiked" framing, which under-stated how likely the negative outcome is) | High — could make the Add-on tier's viability depend on per-host-LMS work not scoped here | Spike before any Slice 6 day is committed (§18 Prerequisite #2) |
| `ltijs` defaults to MongoDB; Postgres plugin's maintenance/security posture is unverified | Medium | Medium-High — a second datastore in a Postgres-only, RLS-centric security story | §12: if the plugin proves untrustworthy, the real answer may be "do not build the LTI surface," stated as a live option, not a fallback nobody expects to take |
| Meta WhatsApp Business Account verification and template-message approval are on Meta's timeline | Medium (external, common) | Medium — delays WhatsApp surface launch | Start business verification only once Slice 7 is actually being sequenced, per §3 |
| Peach Payments merchant/sandbox account setup lead time | Medium (external) | Medium | Same treatment |
| Unclear regulatory status: does relaying Peach Payments webhook data make Escolent a regulated payments-facilitation party, and does it clear `PRD.md`'s "payment processing and fee collection rails (v1.5)" OUT line (§16, W7)? | Unknown | High if yes — could require licensing/compliance work not scoped at all | Needs real legal input; explicitly recommended as required sign-off before Slice 8, not assumed clear |
| Human teacher labellers may disagree with each other often on genuine-vs-surface judgements | Unknown until tested | High if so | §14's kill criterion (κ < 0.6 on first 30 items stops the feature) is now a stated number, not an open question |
| A parent-facing WhatsApp identity leak (wrong child, wrong family, stale binding) | Now specified against, not eliminated by specification alone | Company-ending if it happens — a POPIA-reportable incident | FR-WA-5's full mechanism, attacked by `staff-reviewer` per §10.3's acceptance criteria, before Slice 7 ships |
| A payments action applied against a payment that has since reversed | Now specified against | High — a locked-out child on results day, or a silently-unlocked debtor | FR-PAY-6's snapshot fingerprint, attacked by `staff-reviewer` before Slice 8 ships |
| Pricing-tier framing does not map cleanly onto `PROGRAM.md`'s locked structure | Certain | Medium | Architect to reconcile before go-to-market (§20 item 2) |
| Three permanent third-party maintenance contracts stacked on a solo founder (S13) | Certain, if Slices 6–8 are ever built | Medium-High, ongoing, not one-time | §18's maintenance row; a real reason to hold, independent of build cost |

---

## 20. Open questions & decisions needed

For the Architect, flagged, not guessed at — and, per W9, with this document's own recommendation stated wherever one is defensible, not disowned as "the task's framing":

1. **A new ADR is needed for the understanding-tracking scope decision — numbered ADR-012 or later, not ADR-009** (W3). `DECISIONS.md`'s `ADR-009` entry is still an empty, unstarted stub, but shipped migrations (`20260727120000_gradebook.sql`, `20260727140000_attendance.sql`) already cite `ADR-009`/`ADR-010`/`ADR-011` **13/2/7 times respectively** as already-locked decisions about the gradebook/LMS-lite schema. `DECISIONS.md` is stale relative to the code and needs reconciliation **before** any new ADR is written — writing a new ADR-009 today would create two mutually contradictory ADR-009s in the repository, one referenced from migration comments that will outlive everyone's memory of this. This is real, load-bearing housekeeping, not a nice-to-have.
2. **Pricing structure conflict (§16).** Reconcile this PRD's Add-on/Full-School-OS framing against `PROGRAM.md`'s already-locked Core/Standard/Advanced/Payments structure.
3. **No school has been asked about any of this.** §3 states this PRD's own recommendation directly: **do not sequence Slices 5–8 until `research/` has at least three real entries** — a Deputy Head, a teacher, and a Bursar. This is not a caveat wrapped around an otherwise-committed plan; it is the actual gating condition for most of this document's scope.
4. **LTI launch-context data sufficiency.** Needs the spike (§18 Prerequisite #2). This PRD's working assumption, stated plainly rather than left fully open (W9): **the honest expected answer is negative** — generic LTI 1.3 likely cannot carry real submission text without per-host-LMS API work.
5. **`ltijs` defaults to MongoDB.** See §12's blunter framing — "do not build the LTI surface" is a live option if the Postgres plugin proves untrustworthy, not a fallback nobody expects to take.
6. **Meta WhatsApp Business Account verification and template-message approval timeline.** Only relevant once Slice 7 is actually being sequenced, per §3.
7. **Peach Payments merchant/sandbox onboarding, plus the real legal question: does relaying webhook payment data make Escolent a regulated party, and does it clear `PRD.md`'s "payment processing and fee collection rails (v1.5)" OUT line** (§16, W7)? Needs real legal input before Slice 8 is sequenced, not after.
8. **Should the clean, unambiguous payment-match case (FR-PAY-1) require human approval, or should the Architect want a deterministic auto-apply path once trust is established?** **This PRD's own recommendation, owned rather than disowned (W9): approval-always-required, even for the clean-match case**, because "clean" (matches exactly one invoice for the exact amount) is not the same as "final" — a reversal or credit note can arrive within the same hour (C6b), and the human checkpoint is currently the only thing that catches it before an access change ships. Revisit only once FR-PAY-6's staleness-detection mechanism has run in production long enough to show the reversal/anomaly rate is genuinely negligible.
9. **The eval reference corpus is now specified (§14 item 1) — teacher time to write and label the synthetic corpus is still an unscheduled dependency**, whose teachers, how many, and when, is unknown today.
10. **Should this feature be scoped at all before real school validation exists, given `research/` is currently empty?** (W9) **My own recommendation: yes for Slices 1–4 (§3) — they are cheap, reversible, and directly serve ADR-008 without waiting idle — and no for Slices 5–8, which represent real committed weeks against an unvalidated hypothesis.** This is not a hedge; it's the actual position this document takes, stated once here so it isn't lost in §3's longer framing.

---

## 21. Appendix / glossary

**LTI 1.3** — Learning Tools Interoperability, version 1.3. Lets an external tool be launched securely from inside a host LMS, with the host LMS asserting the launching user's identity and role. Includes an optional Assignment & Grades Service (AGS) for grade passback — not used in this PRD's v1.

**`ltijs`** — an open-source Node.js library implementing the LTI 1.3 provider side. Defaults to MongoDB for session/registration state; a community Postgres-backed plugin exists but its maintenance/security posture is unverified (§12).

**WhatsApp Business Cloud API** — Meta's hosted API for business messaging on WhatsApp. Requires a verified WhatsApp Business Account and pre-approved templates for business-initiated messages; "Utility" is one of Meta's template categories, distinct from "Marketing," which this PRD does not use.

**Peach Payments** — the sole payments processor scoped for this PRD's v1; holds and moves funds. Escolent integrates only via webhook events and never holds or processes funds itself (FR-PAY-4).

**RLS (Row-Level Security)** — restricts which rows a query can see/modify based on policies evaluated by the database itself. Escolent's non-negotiable #1. **Note, corrected in v0.3 (C2):** RLS only works when a real `auth.uid()` exists for the session — a surface with no Supabase session (LTI, WhatsApp, a payment webhook) needs an identity-resolution mechanism (§10.6) *before* RLS has anything to evaluate against; RLS alone does not make a surface safe.

**`ai_content` state machine** — the existing, DB-trigger-enforced approval-gate contract, in `20260718120500_ai_content_state_machine.sql`: insert-always-`draft`; edit-after-approval forces redraft (watching `body`, `edited_body`, `subject_student_id`, `class_id`, `content_type`); approval attribution is trigger-owned and unforgeable **on the `approved`/`published` edges — but not on the initial `draft → approved` edge, where the caller supplies `approved_by` and the trigger validates only that it is *an* active staff member of that school, not that it is the human who actually acted** (this qualification, found by the review, is why FR-CORE-6 exists — a stolen phone or a recycled number cannot forge who *reviewed* content, but nothing before FR-CORE-6 stopped it from forging who *approved* it in the first place); exactly four legal transitions, extended for the payments domain per FR-PAY-6. Referred to as **Pattern A**, now generalized into one shared trigger function (FR-CORE-1) rather than reused as a per-table copy.

**"Ask Escolent" / Pattern B** — the attendance assistant's one-shot propose→apply pattern (`web/lib/attendance/assistant.ts` et al.). Its persistence model (no draft row, no approver record) is rejected for this feature's asynchronous surfaces; its entity-resolution discipline (`matchStudentByName` — the model never picks which real student it means) is explicitly **adopted** as FR-CORE-7 (S8, reframed from v0.2's flat rejection).

**Google Classroom, as an LTI host (qualified, W5)** — Google Classroom's LTI support is delivered via its add-ons framework, which has historically been gated to paid Workspace for Education editions rather than the free tier most schools use. This is stated here as unverified, to be confirmed in the FR-LTI-4 spike, not asserted flatly the way v0.2 did. More substantively: **Google Classroom sync is already in v1.00 scope** (`ADR-003`, `PRD.md` item 10, `PROGRAM.md` Phase 4) — a school on Google Classroom may already get better, *persisted* submission data through that already-committed sync path than through an LTI launch, which by design does not persist submission content at all. The LTI surface should be compared against that already-planned path honestly, not built past it without the comparison.

**`whatsapp_bindings`** (new, C3) — the table specified in FR-WA-5: `(school_id, e164_phone)` unique among active bindings, `verified_at`/`revoked_at`, composite FK to `(guardian_id, school_id)` or `(staff_id, school_id)` depending on `principal_type`.

**Snapshot fingerprint** (new, C6) — a hash of the facts a payments proposed action was approved against (invoice id, invoice version/balance, `payment_event_id`, student id), re-derived and compared at apply time; also reused as FR-CORE-5's race guard for the payments domain specifically.

**References — every source file cited in this PRD, re-verified for v0.3:**

- `PRD.md` — v1.00 scope; §5's two distinct OUT lines ("Deep finance & accounting" and "Payment processing and fee collection rails") — v0.2 conflated them (W7)
- `DECISIONS.md` — ADR-002, ADR-003, ADR-008 (accurately reflected); ADR-009 (confirmed still an empty stub in this file, despite being cited as locked by shipped code — W3)
- `TEAM-OS.md` — §4 (Definition of Done), §7 (data protection)
- `PROGRAM.md` — pricing lock (2026-07-24), Phase 4 (LMS-lite + Google Classroom sync, confirmed already in v1.00 scope), and its own flagged "API-key → authenticated-session bridge" plumbing note (confirmed, informs §10.6)
- `CLAUDE.md` — the seven non-negotiables, the six personas, the "2-week rule"
- `COST-DISCIPLINE.md` — "if a feature's cost per student is unknown, it isn't done" (confirmed, informs §14's cost arithmetic)
- `lib/ai/evals/`, `lib/ai/evals/checks/deterministic.ts`, `lib/ai/evals/judge.ts`, `lib/ai/evals/results/README.md` — eval precedent, confirmed accurate (calibration history, judge-context bug, `judgePassed`'s split shape)
- `web/app/(app)/students/[studentId]/report/actions.ts` — `generateReport`'s `teacher_notes`-only input, confirmed line-by-line
- `supabase/migrations/20260727120000_gradebook.sql` — **the migration whose contents were mis-searched in v0.2**; re-read in full for this revision. Ships `terms`/`assignments`/`submissions`, RLS enabled/forced, composite FKs, policies in the same migration, and 5 inline citations of `ADR-009` as an already-locked decision
- `supabase/migrations/20260718120500_ai_content_state_machine.sql` — the Pattern A contract, re-read in full, including the qualification on the `draft → approved` edge that motivates FR-CORE-6
- `supabase/migrations/20260721100000_ai_log_idempotency_keys.sql` — the idempotency-key precedent this PRD's new domains must follow (S11, §15)
- `supabase/migrations/20260718120200_rls_helpers.sql` — confirms all four RLS helper functions resolve the caller from `auth.uid()` internally and accept no caller-supplied identity, the exact property that fails for LTI/WhatsApp/Payments without §10.6
- `supabase/migrations/20260721090000_create_ai_batch_runs.sql` — the batch path's "read tenant scope back by primary key from a trusted row, never from a parameter" discipline, the pattern FR-SEC-1/3 require
- `web/app/(app)/attendance/actions.ts`, `web/lib/attendance/assistant.ts`, `web/app/(app)/attendance/ask-state.ts` — Pattern B and `matchStudentByName`, re-read; the entity-resolution discipline is adopted (FR-CORE-7), not rejected wholesale

---

*End of PRD. Nothing in this document authorizes engineering work to begin on Slices 5–8 (§18) — §3's recommendation and §20's open questions should be weighed by the Architect first. Slices 1–4 are, in this document's own stated opinion, ready to sequence once the Architect has read §3.*
