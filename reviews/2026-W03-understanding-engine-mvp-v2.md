# Review v2 — Understanding-Engine MVP PRD, v0.3 (verification pass)

| Field | Value |
|---|---|
| **Reviewer** | `staff-reviewer` (Opus) — adversarial verification pass |
| **Date** | 2026-08-06 |
| **Artifact** | `/home/user/escolent/specs/2026-W03-understanding-engine-mvp.md` (v0.3, 619 lines) |
| **Prior review** | `/home/user/escolent/reviews/2026-W03-understanding-engine-mvp.md` (v0.2 pass — 8 🔴, 13 🟠, 9 🟡) |
| **Purpose** | Not a fresh read. An attack on the claim that v0.3 *fixed* the 30 findings rather than reworded them. |
| **Verdict** | **Slices 1–4: NOT YET — but the remaining gap is days, not a rewrite. Slices 5–8: DO NOT SEQUENCE.** 4 new 🔴, 6 new 🟠, 4 new 🟡. |

---

## 1. Verdict, up front

**v0.3 is a genuinely different document, not a reworded one.** I went in expecting to find
polish over rot. That is not what is here. Sixteen of the thirty findings are properly,
verifiably fixed against the primary sources — including every one of the four that most
mattered for *behaviour*: C4 (student access), C7 (WhatsApp approval), S8 (entity
resolution), S6 (the fabrication check). The §21 glossary's description of the
`draft → approved` attribution edge now matches
`supabase/migrations/20260718120500_ai_content_state_machine.sql` line for line, including
the qualification my own last review had to dig out. §3 is the right recommendation, owned
rather than flagged. That is real work.

**But the document is not safe to hand to `fullstack-ai-engineer` yet, and the reason is
not the parts that were reworked — it is the parts the rework itself created.**

Three things are seriously wrong, all of them new in v0.3:

1. **`FR-SEC-3`, `FR-PAY-1`, `FR-PAY-6`, `FR-PAY-7`, §12's payments access row and §18's
   Slice 8 all rest on an `invoices` table that does not exist anywhere in this
   repository.** Not in `supabase/migrations/`, not in `web/`, not in `lib/`. This is
   **C1's exact failure mode, inverted** — v0.2 claimed tables didn't exist when they did;
   v0.3 claims a table exists when it doesn't — in a revision whose opening sentence is
   "every factual claim about the repository has been re-grepped and re-read against the
   actual file contents." The payments surface's entire tenant-isolation mechanism is
   specified against a phantom.

2. **`FR-CORE-1` now orders the single most safety-critical object in the codebase to be
   dropped and rewritten**, in a more complex, dynamically-typed form, with **no
   regression-test requirement** — and there is no behavioural test for that trigger
   anywhere in the repository today. I searched. It does not exist. The migration's own
   header says so.

3. **`FR-CORE-1` and `FR-PAY-6` are mutually incompatible as written.** One generalized
   function whose *watched columns* are parameters, applied to a table whose *legal
   transitions and status vocabulary* are different. The PRD parameterizes the wrong thing.

And one methodological one: **S7a's fix breaks the eval harness it cites.** `run.ts` line 87
gates Tier 2 on Tier 1 passing. Moving `diagnostic_agreement` into Tier 1 therefore means
the Tier 2 axes are only ever measured on the items the model already got right.

**Recommendation in one line:** Slices 1–4 need one more short pass (N2, N5, N6, N7, N8 —
all of which land inside those four slices, and none of which is large). Slices 5–8 should
not be placed on any calendar until N1 is resolved, and N1 is not a wording fix — it is an
entire unbuilt invoicing domain that nobody has costed.

---

## 2. Disposition of all 30 original findings

**FIXED = 16 · FIXED-but-reopens-another = 1 · PARTIALLY FIXED = 11 · REOPENED / NOT
ACTUALLY FIXED = 2.**

### 🔴 CRITICALs

| # | Disposition | Reason | Verified against |
|---|---|---|---|
| **C1** — false schema claim | **FIXED** | §2/§4/§9.4/§18 rewritten against the real schema; the residual gap ("`submissions` has no column for the student's written work; no rubric table") is correct. | `supabase/migrations/20260727120000_gradebook.sql` re-read in full |
| **C2** — no `auth.uid()` on new surfaces | **PARTIALLY FIXED** | §10.6/FR-SEC-1 is a real requirement; LTI gets JWT-minting, payments gets a named `service_role` exception. **WhatsApp gets neither** — §10.6's parenthetical defers to FR-WA-5, which specifies *binding*, not which Postgres identity the handler runs as. See 🔴 N-C2. | §10.6 line 344–348; `20260718120200_rls_helpers.sql` (all four helpers resolve `auth.uid()` internally — confirmed again) |
| **C3** — FR-WA-5 unspecified / P1 | **PARTIALLY FIXED** | Promoted P0; mechanism (a)–(f) is specific and attackable; the `whatsapp_bindings` table correctly avoids `guardians.phone` (still unconstrained `text`, no unique index — re-confirmed). Residual: it never states its FR-SEC-1 mechanism, which is the half C2 was about. | `20260718120000_initial_schema.sql` L118–138 |
| **C4** — student LTI access | **FIXED** | Parenthetical deleted; FR-LTI-5 is P0, enforced against Escolent's own registration record, not the inbound `roles` claim; §6 carries the zero-always KPI; §9.3 lists it OUT. Genuinely closed. | §9.1 item 6, §10.2 FR-LTI-5, §6, §9.3 |
| **C5** — reimplementation permitted | **REOPENED BY THIS REVISION** | The delegation is gone and the watched-column sets are enumerated — that part is fixed. But the fix now mandates rewriting the trigger with no regression test (🔴 N2) and specifies a generalization that cannot express FR-PAY-6 (🔴 N3). | §10.5 line 330; `20260718120500_ai_content_state_machine.sql` in full; repo-wide test search |
| **C6** — payments contract | **NOT ACTUALLY FIXED (blocked)** | C6a (applied/apply_failed + §13 UX state), C6b (snapshot fingerprint) and C6c (signature + unique event id + one-live-action) are each specified well. All three are specified **against a table that does not exist** (🔴 N1), and C6b's own insight is not carried to the understanding domain (🟠 N5). | repo-wide `grep -i invoice` → 0 hits in `supabase/`, `web/`, `lib/` |
| **C7** — WhatsApp reply as approval | **FIXED** | FR-CORE-6 P0; §13 "never an in-message approval affordance"; §9.3 OUT; §6 KPI; and §21's glossary now states the `draft → approved` attribution qualification *correctly*. This is the cleanest fix in the document. | §10.5 line 335, §13 line 405, §21 line 589 vs. migration L192–246 |
| **C8** — real children's prose in an eval corpus | **FIXED, but reopens S7d** | §14 item 1 takes the synthetic-by-construction position outright, with the real-data path named as a DPA-covered fallback. Correct call. It also silently guts S7d's κ criterion (🟡 N11). | §14 item 1; `TEAM-OS.md` §7 line 136 (quote verified verbatim) |

### 🟠 SERIOUS

| # | Disposition | Reason | Verified against |
|---|---|---|---|
| **S1** — trigger policy + cost | **PARTIALLY FIXED** | FR-UE-6 is a real P0 trigger policy ✓. The cost "arithmetic" is not arithmetic (🟡 N12): the table states tokens and volumes but **no unit price**, so the $0.02–$0.20 cannot be derived from its own inputs; and the stated rationale contradicts its own call count. | §14 lines 441–454; `COST-DISCIPLINE.md` ("if a feature's cost per student is unknown, it isn't done" — quote verified) |
| **S2** — class summaries vs FR-UE-3 | **FIXED** | Removed everywhere, not reconciled. §8.2 says "single-student only", §9.1 item 7 agrees, §9.3 lists it OUT with the conditions for ever adding it. | §8.2, §9.1, §9.3, FR-WA-1 |
| **S3** — no bursar role | **PARTIALLY FIXED** | The decision is taken (owner/admin, FR-PAY-8) and a real `bursar` role is named as out-of-scope rather than invented ✓. FR-PAY-8's *enforcement layer* is wrong (🟠 N10). | `memberships.role` check; migration L222–241 |
| **S4** — LTI spike gating P0s | **FIXED** | §3 pulls the spike out standalone; §16 states in its own text that the tier "should not be sold, priced, or promised"; the risk register's likelihood is revised to "working assumption: negative". | §3, §16 line 482, §19 line 547 |
| **S5** — rubric doesn't exist | **FIXED** | Dropped, not papered over. `learning_tags jsonb` really is reserved-and-unused; no criteria/descriptor/level table exists anywhere. | `20260727120000_gradebook.sql` L113 and full DDL |
| **S6** — Tier 1 fabrication check | **FIXED** | Split exactly as recommended: literal quoted spans verbatim at Tier 1, "is this unquoted claim supported" at Tier 2 with the submission as context. Correctly reasons from the `mentionsName()` single-edit lesson. | §14 item 2/3; `lib/ai/evals/results/README.md` L18–25 |
| **S7** — eval methodology (a–d) | **PARTIALLY FIXED / REOPENED** | (c) relative framing: **FIXED**, and correctly modelled on the real 52%→95.2% rubric fix. (a) **REOPENED** — see 🟠 N8. (b) the per-class floor exists but a balanced 15/15/15 corpus makes the majority baseline trivial and the "+15pp" bar (≈48%) is incoherent with a strict per-item Tier 1 gate. (d) set, but neutered by C8 (🟡 N11). | `lib/ai/evals/run.ts` L87; `judge.ts` `buildJudgePrompt`; `results/README.md` |
| **S8** — entity resolution | **FIXED** | FR-CORE-7 is P0, states refuse-on-ambiguity and explicit-not-found, and cites `matchStudentByName` accurately — the file header and the function both do exactly what the PRD says. | `web/lib/attendance/assistant.ts` L1–22, L130–146 |
| **S9** — access model for a sensitive domain | **PARTIALLY FIXED** | §12's access-model table is real, takes a position tighter than `is_school_staff`, and answers the guardian question explicitly. It is defeated by the AI log (🟠 N6) and is not expressible as written (🟡 N13). | `20260718120300_rls_policies.sql` L433–476 |
| **S10** — schema conventions | **PARTIALLY FIXED** | All six conventions in §12 are real conventions in this repo — I checked each against the migrations that established them. One is unsatisfiable against `submissions` as shipped (🟠 N7). | `20260718120000_initial_schema.sql`, `20260720170000`, `20260720173000`, `20260721090000` |
| **S11** — 8am report day | **PARTIALLY FIXED** | §15's load block adds batch-by-default, bounded retry with backoff, per-school concurrency caps, per-identity WhatsApp rate limits and idempotency keys — all five gaps named. No number attached to any cap, and Slice 3/4's sizing doesn't visibly include a queue. Acceptable for a PRD; flagging that "specified" ≠ "sized". | §15 lines 470–474; §18 slice table |
| **S12** — WhatsApp COGS + 24h window | **FIXED** | Both are now stated design constraints in §13, with the ZA rate honestly marked unverified rather than invented, and four delivery-failure states added. | §13 lines 408, 412–414 |
| **S13** — this is three products | **FIXED** | §3 + §18's Held column + the new maintenance-cost row. The one instruction not taken (physically splitting the file) is explicitly owned and handed up, which is the correct handling. | §3, §18 line 536 |

### 🟡 WARNINGs

| # | Disposition | Reason | Verified against |
|---|---|---|---|
| **W1** — dangling §8.6 | **FIXED** | §9.5 is written, and it is a good section — it names FR-PAY-1's clean-match path as *not* an AI feature in plain words. | §9.5 |
| **W2** — cross-reference drift | **PARTIALLY FIXED** | I re-audited **every** `§N` in the file from scratch, including the external ones. `TEAM-OS.md` §4 = Definition of Done ✓, §7 = Data protection ✓, §2 does list `research/` ✓, `PRD.md` §5 = Scope OUT ✓. Two soft misses remain (🟡 N14). |  `TEAM-OS.md`, `PRD.md` section headers |
| **W3** — ADR-009 collision | **FIXED** | The decision (ADR-012+, reconcile `DECISIONS.md` first) is right and the stub claim is true — `DECISIONS.md` still ends at `## ADR-009 — <next decision goes here>`. Counts are mis-attributed (🟡 N14). | `DECISIONS.md` tail; repo-wide ADR grep |
| **W4** — rollup full scan | **FIXED** | §12 and §15 both now require an index or partitioning on `(school_id, created_at)` plus a retention policy, *before* the rollup is built. One stale sub-claim (🟡 N14). | `ai_generations` index list |
| **W5** — Google Classroom as LTI host | **FIXED** | Qualified as unverified, and — better — explicitly compared against the already-in-v1.00-scope Classroom sync path, which is the substantive point. | §21 line 593; `PRD.md`, `PROGRAM.md` Phase 4 |
| **W6** — race guard has no FR | **PARTIALLY FIXED** | FR-CORE-5 exists, is P0, and correctly describes the `expected_body` pattern for text. Its payments half is circular (🟠 N9). | `web/app/(app)/students/[studentId]/report/actions.ts` L111–167 |
| **W7** — wrong OUT line cited | **FIXED** | §16 now cites the payment-rails line, takes a position ("closer to adjacent-to than clear-of"), and requires explicit sign-off before Slice 8. Both OUT lines verified present in `PRD.md` §5. | `PRD.md` L88, L90 |
| **W8** — calibration in the slice table | **FIXED** | Moved to Prerequisite #3 with the reasoning stated. | §18 |
| **W9** — flagging instead of positions | **FIXED** | §20 items 3, 4, 8, 10 all carry owned recommendations now, and item 10 says so in those words. | §20 |

---

## 3. New findings

### 🔴 CRITICAL — do not sequence

#### 🔴 N1 — The entire payments surface is specified against an `invoices` table that does not exist. This is C1's error, inverted, in the revision that claims to have fixed C1.

**Where:** `specs/2026-W03-understanding-engine-mvp.md` — FR-SEC-3 (line 346), FR-PAY-1
(317), FR-PAY-6 (322), FR-PAY-7 (323), §12's payments access row (389), §18 Slice 8 (533),
§9.5 (271–272).

**What v0.3 says:**
> "the receiver looks up the invoice by an **unambiguous, unique merchant/invoice
> reference** echoed in the payload, reads `school_id` back from **that trusted `invoices`
> row by primary key**" — FR-SEC-3

**What is actually true:** there is no `invoices` table. There is no fee, billing, payment
or ledger table of any kind. The complete list of tables in `supabase/migrations/` is:
`schools, memberships, students, guardians, student_guardians, staff, classes, enrolments,
invites, audit_events (+13 partitions), prompts, ai_generations, ai_content,
import_batches, import_rows, external_id_map, ai_batch_runs, onboarding_state, terms,
assignments, submissions, attendance_registers, attendance_marks,
attendance_register_amendments`. A case-insensitive grep for "invoice" across the whole
repository returns hits only in `PRD.md`, `landing/`, `school-interview.md`, this PRD and
my own prior review. Fee invoicing is in `PRD.md`'s v1.00 IN list; it is **not built**.

**Why this is critical and not clerical:** FR-SEC-3 is the *only* thing standing between a
`service_role` webhook handler and cross-tenant writes. Its entire isolation argument is
"read `school_id` back from a trusted `invoices` row by primary key." There is no trusted
row. FR-PAY-6's fingerprint hashes "invoice id + invoice version/balance" — neither column
exists, and "invoice version" is not a concept anywhere in this schema. FR-PAY-7(d)'s
uniqueness rule is on `(invoice_id, payment_event_id)`. §18 sizes Slice 8 at 6–8 days and
lists five prerequisites, **none of which is "build the invoicing domain."**

**What happens in the real world:** an engineer starts Slice 8, discovers on day one that
the anchor table is missing, and either (a) stops — best case, three days lost, or (b)
invents an `invoices` table inside a payments migration, at which point Escolent's billing
schema is designed as a side effect of a webhook receiver, by whoever happened to be
holding that ticket. That is exactly how a company ends up with two invoice concepts.

**Fix:** state plainly in §18 that Slice 8 has a **sixth, unsized prerequisite: the fee
invoicing domain, which is in `PRD.md`'s v1.00 IN list and is not built.** Rewrite FR-SEC-3
to say the mechanism is *specified against a schema that does not yet exist*. And — bluntly
— the fact that this survived a revision opening with "every migration was re-grepped by
content, not filename" means the re-grep was scoped to the claims the review challenged,
not to the new claims the revision introduced. That is the same evidentiary failure in a
new place.

---

#### 🔴 N2 — FR-CORE-1 orders the trigger that enforces non-negotiable #2 to be dropped and rewritten, with no regression-test requirement, and no behavioural test for it exists in this repository.

**Where:** FR-CORE-1 acceptance criterion (line 330); §18 Slice 2 (527, "4–5 days").

**What v0.3 requires:**
> "`ai_content`'s existing trigger is dropped and replaced by an invocation of the same
> function with `ai_content`'s five original watched columns"

**What that object is:**
`supabase/migrations/20260718120500_ai_content_state_machine.sql`, whose own header reads
*"THIS TRIGGER IS WHAT ACTUALLY STOPS THE AI GATEWAY — WHICH MAY RUN AS SERVICE_ROLE —
FROM AUTO-PUBLISHING CONTENT TO A PARENT"* and *"all three closed real holes found across
three rounds of adversarial review."*

**What does not exist:** any test that exercises it. I enumerated every `*.test.*` file in
the repository — 21 of them, all TypeScript unit tests
(`web/lib/attendance/*`, `web/lib/gradebook/*`, `web/lib/import/*`, `lib/ai/*`). **None
touches Postgres.** The migration itself says its five adversarial cases are "not a live
test," and `20260718120600_rls_coverage_test.sql` line 10 refers to a behavioural test
suite that is still notional.

**Compounding it:** a *generalized* version cannot reference `new.body` statically. It has
to take column names as `TG_ARGV` strings and reach them via `to_jsonb(NEW)` /
`jsonb_populate_record`. That trades a compile-time-checked reference for a string. **A
typo, or a later column rename, produces a silently unwatched column** — which is precisely
the Case 3 hole (re-target `subject_student_id` from Child A to Child B after approval) the
migration documents as a real, found-in-review bug. The current implementation cannot have
that bug. The mandated one can.

**What happens in the real world:** the rewrite ships. Six months later someone renames a
column in the understanding domain. Nothing fails. The watched-column guard silently stops
guarding, and an approved diagnostic about Child A gets re-pointed at Child B with the
original teacher's name still on it.

**Fix, before Slice 2 is started:** make it a P0 acceptance criterion that **Cases 1–5 in
that migration's header become executable tests that run against a real Postgres, and pass
against the old trigger before the new one is written.** Then, and only then, drop it. And
require the generalized function to `raise exception` at trigger-creation time (or on first
fire) if any named watched column is absent from the row — a stringly-typed contract with
no existence check is worse than the copy-paste it replaces.

---

#### 🔴 N3 — FR-CORE-1's generalization and FR-PAY-6's extended state machine are mutually incompatible. The PRD parameterizes the wrong thing.

**Where:** FR-CORE-1 (line 330) vs FR-PAY-6 (line 322).

FR-CORE-1 makes **two** things trigger arguments: the watched-column list and the
approver-role allowlist. Everything else stays fixed. But the fixed part includes:

- the four-edge transition list (`20260718120500...sql` L209–217), which raises
  `illegal status transition` on anything else;
- the `published_at` semantics (L253–262);
- and implicitly the status vocabulary, since `ai_content.status` carries
  `check (status in ('draft','approved','published','rejected'))`.

FR-PAY-6 requires **three additional edges** — `approved → applied`,
`approved → apply_failed`, `apply_failed → approved` — plus **a system-driven
`approved → draft` demote on fingerprint mismatch**. Under the shipped function every one
of those raises an exception. The demote in particular is the reverse of what guarantee 3
does: on `old.status = 'approved'` the trigger *pins* `approved_by`/`approved_at` back to
their old values, which is exactly wrong for a staleness demote that must clear them.

So the PRD simultaneously requires (a) one function, re-implementation forbidden, and (b) a
table whose state machine that function rejects. An engineer resolving this at the keyboard
will do one of two things, and both are bad: add a second function (violating FR-CORE-1 in
letter and spirit), or make the transition list a third string argument — which means the
*legal-transition graph of the approval gate becomes runtime data*, and a malformed argument
silently permits `draft → published`.

**Fix:** decide it in the PRD. My recommendation: **parameterize watched columns and the
approver allowlist only, and keep the transition graph in code, with the payments table
using a second, explicitly-named function that shares the generalized watched-column helper
but declares its own six edges statically.** That is one shared mechanism for the part that
varies and two auditable, statically-checkable transition graphs for the part that must
never be data. Say so in FR-CORE-1, because "re-implementation is explicitly forbidden"
currently forbids the only safe answer.

---

#### 🔴 N-C2 (extension of C2) — WhatsApp still has no stated identity mechanism. §10.6 says "two, and only two, legal mechanisms" and then gives WhatsApp neither.

**Where:** §10.6 line 344 (FR-SEC-1), line 348 (the parenthetical), FR-WA-1 (line 307),
§18 Slice 5 (line 530).

FR-SEC-1: *"Two, and only two, legal mechanisms: (1) mint a real Supabase JWT ... or (2) an
explicit, named, **Architect-approved** `service_role` exception."* FR-SEC-2 assigns
mechanism (1) to LTI. FR-SEC-3 assigns mechanism (2) to Payments. WhatsApp is handled by a
parenthetical: *"(WhatsApp's own mechanism is FR-WA-5, §10.3 — specific enough to stand
alone rather than being restated here.)"*

It is not. FR-WA-5 specifies the **binding table and the resolution rules** — which is the
C3 fix and it is good — but it never says **which of FR-SEC-1's two mechanisms the handler
runs under.** And the very first query a WhatsApp handler must make is
`select ... from whatsapp_bindings where e164_phone = $1`, executed **before any identity
exists**, with `auth.uid()` null. Under RLS that returns zero rows. So it must run as
`service_role` — which FR-SEC-1 says requires an explicit, named, Architect-approved
exception, and none is written. §18's Slice 5 reinforces the gap: "LTI JWT-minting bridge,
`whatsapp_bindings` table + re-resolution logic" — JWT minting is scoped for LTI only.

Note also that WhatsApp's lookup key is **not** a primary key from a trusted prior
authenticated insert (the `ai_batch_runs` discipline FR-SEC-1 invokes). It is an inbound
phone number. The binding *row* is trustworthy because it was created from an authenticated
session; the *selection* of which row is driven by the caller. That is defensible — but it
is a third pattern, and the PRD's own rule says there are only two.

**Under the 2026-07-18 automatic rule, an unresolved `service_role` question on a path that
delivers a child's summary to a parent's phone is a 🔴.** It is not a leak today because
nothing is built. It will be one if this ships as written.

**Fix:** write FR-SEC-4. Name `service_role` for the binding lookup as an explicit
Architect-approved exception with its own discipline (a dedicated, minimal client that can
touch `whatsapp_bindings` **and nothing else**), and require that everything after
resolution runs as a minted JWT for the resolved `auth.users` row — so the rest of the
handler is under RLS, not under an app-code filter. Then add it to Slice 5's scope, because
it is not free.

---

### 🟠 SERIOUS

#### 🟠 N4 — FR-SEC-3's "unambiguous, unique merchant/invoice reference echoed in the payload" relocates the trust problem rather than removing it. An attacker-supplied reference causes a cross-tenant *write*, not a read.

**Where:** FR-SEC-3, line 346.

The claim is modelled on `ai_batch_runs`' discipline, and the analogy does not hold.
`ai_batch_runs` earns its `service_role` because the `school_id` is read back from a row
whose **primary key was minted by an authenticated staff member's own INSERT**, and threaded
through the job. The webhook path reads `school_id` back from a row selected by a
**secondary key that appears in the payload**.

Peach's signature proves *Peach sent this message*. It proves nothing about the semantics of
the merchant reference, which originates with whoever initiated the payment. Concretely:

- Merchant references are, in every payments integration I have seen, human-legible and
  frequently sequential — the PRD's own example is `INV-123` (§9.5, C6b's walkthrough). If
  School A's and School B's references collide or are guessable, a payer at School A can
  supply School B's reference.
- Peach signs and delivers it. The receiver resolves it to School B's invoice, reads School
  B's `school_id` back "from a trusted row by primary key" — the mechanism performs exactly
  as specified — and creates a proposed action **inside School B's tenant**, citing School
  B's student.
- FR-PAY-2 then runs an AI reasoning call over **School B's fee schedule and that family's
  payment history** to explain it. Cost, and a fabricated financial event, both triggered by
  an outsider.
- School B's Bursar sees a plausible draft. FR-PAY-1's clean-match path plus a human who
  trusts the system unlocks a student's access against a payment that was never made at
  that school.

Direct answer to the question asked: **it is not a cross-tenant read, it is a cross-tenant
injection, and it is not prevented by the mechanism as specified.** FR-SEC-3 also never
states who *guarantees* the uniqueness it asserts, whether the reference must be
unguessable, or what the handler does on **zero matches** or **multiple matches** — the
three cases that decide whether this is safe.

**Fix:** the merchant reference must be a **high-entropy, Escolent-generated, globally
unique token** minted at invoice creation, never a human-legible sequential number, and the
receiver must **refuse and park the event for manual review on zero or multiple matches** —
never a nearest match, exactly as FR-CORE-7 requires for students. Say all three in
FR-SEC-3. (Moot until N1 is resolved, but it must be resolved *with* N1, not after.)

---

#### 🟠 N5 — The understanding record has no staleness guard against its own evidence. C6b's insight was built for payments and not carried across.

**Where:** FR-CORE-1's watched set (line 330), FR-UE-6's cache (291), §9.4's capture path
(259).

FR-CORE-1's watched set for the understanding record is `verdict, confidence,
evidence_citation, submission_id, student_id, assignment_id, term_id`. All seven are on the
understanding row. **None is the submission text itself**, which lives on another table.

§9.4 puts that text in a free-text field on the gradebook mark-entry screen, typed or
pasted by a teacher. Teachers correct typed text. So:

- 09:00 — teacher pastes a student's answer, requests a suggestion, gets
  `surface_pattern_matching` with `evidence_citation` quoting a sentence from the paste.
- 09:20 — teacher approves it.
- 14:00 — teacher notices they pasted the wrong child's paragraph, or dropped a line, and
  fixes the submission text.

No watched column changed. `submission_id` is identical. The trigger fires nothing. The
approved diagnostic — and its verbatim quote, which Tier 1 guaranteed appeared in the
submission — now refers to text that no longer exists. If that record ever feeds a
published parent-facing summary, a parent reads a teacher-approved judgement grounded in a
quote nobody can find.

This is structurally identical to C6b, which v0.3 correctly solved for payments with a
snapshot fingerprint, and which §10.5 claims is "one mechanism, reused, not reinvented per
domain." It was not reused here.

**Fix:** add `submission_content_fingerprint` (a hash of the submission text at generation
time) to the understanding record **and to FR-CORE-1's watched set**, and require the
approval path to re-derive and compare it — the same shape as FR-PAY-6. Also make FR-UE-6's
cache key the content hash, not the `submission_id`, or the cache will happily return a
stale suggestion for corrected text.

---

#### 🟠 N6 — §12's tightened access model is defeated by `ai_generations`. Every staff member can read every child's submission prose and verdict through the AI log.

**Where:** §12's access-model table (line 388) vs §15 (line 460) vs non-negotiable #4.

§12 takes a real position: the understanding record is readable by "the approving teacher
+ `owner`/`admin` only. **Not** `is_school_staff` ... because this is a diagnostic claim
about a child's cognition, not a mark."

Meanwhile:

- `20260718120300_rls_policies.sql` L433–437: `ai_generations` SELECT is
  `using (public.is_school_staff(school_id))` — **any** active staff member at the school.
- `ai_generations` carries `input jsonb` and `output jsonb`
  (`20260718120000_initial_schema.sql` L471–472).
- §11 row 3 and §15 both require every model call — including this one — to go through
  `ai.run()` and be logged with input and output. Non-negotiable #4 mandates it.

So the child's full written work goes into `input`, the genuine-vs-surface verdict and
evidence citation go into `output`, and the whole thing is readable by the entire staff
body of a 900-student school — through the one table the PRD is *most* insistent must be
written to. §12's restriction protects the pretty copy of the data and leaves the log copy
wide open.

**What happens in the real world:** the IT Manager asks, in a security questionnaire, "who
can see the AI's cognitive assessment of a pupil?" The PRD's answer is "the grading teacher
and admins." The true answer is "everyone with a staff login." That discrepancy, discovered
by a customer rather than by us, is a deal-killer with the persona `CLAUDE.md` names as the
blocker.

**Fix:** state it in §12 and resolve it. Either (a) tighten `ai_generations`' SELECT policy
for this `task` value, (b) redact the submission text and verdict from the logged
`input`/`output` for this task and log a content hash plus token/cost/latency (which is
what non-negotiable #4's *stated purpose* actually needs), or (c) drop §12's tightened claim
and admit the access model is `is_school_staff` like everything else. My recommendation is
(b) — it preserves the asset non-negotiable #4 exists to build, without making the AI log
the widest read path to the most sensitive data in the product. This is a real decision and
it belongs in §20.

---

#### 🟠 N7 — §12 mandates a composite `(id, school_id)` FK on every parent reference. `submissions` has no `(id, school_id)` unique constraint, so that is impossible for `submission_id`.

**Where:** §12 line 377; §9.4 line 258; FR-CORE-1's watched set.

§12: *"Composite `(id, school_id)` FK discipline on every parent reference ... never a bare
`student_id uuid references students(id)`."* Correct convention, verified: `terms` has
`terms_id_school_uq`, `assignments` has `assignments_id_school_uq`, `students`, `staff`,
`guardians`, `classes`, `ai_generations` all have theirs.

**`submissions` does not.** Read `20260727120000_gradebook.sql` L151–183: its constraints
are four outbound composite FKs and a partial unique index on
`(assignment_id, student_id) where deleted_at is null`. There is **no**
`submissions_id_school_uq`. A composite FK to `public.submissions (id, school_id)` will fail
at migration time: "there is no unique constraint matching the given keys."

The understanding record's whole point is to reference a submission. So either Slice 2 adds
`unique (id, school_id)` to `submissions` first — a one-line migration nobody has scoped —
or the engineer writes `submission_id uuid references submissions(id)` plus a separate
`school_id`, which is the exact bare-FK pattern §12 forbids and which permits a School-A
understanding record to cite a School-B submission.

§9.4 makes this worse by offering "or a child table, `fullstack-ai-engineer`'s call at
implementation time," and then asserting "composite `(id, school_id)` FK discipline is
inherited automatically since it's a column on an existing table" — true for the column
option, **false for the child-table option**, which is offered in the same sentence.

**Fix:** add "`alter table public.submissions add constraint submissions_id_school_uq
unique (id, school_id)`" to Slice 1 or 2 explicitly, and delete the "inherited
automatically" clause, which is only true for one of the two options §9.4 offers.

---

#### 🟠 N8 — S7a's fix breaks the harness it cites. Moving `diagnostic_agreement` to Tier 1 means the Tier 2 axes are only ever measured on items the model already got right.

**Where:** §14 item 2 (line 430), item 4 (436), §6 row 2 (120) vs `lib/ai/evals/run.ts` L87.

`run.ts`:
```ts
if (runJudge && deterministic.passed) {
  judge = await scoreWithJudge(example, output, deps.judge);
}
```
**Tier 2 only runs on examples that cleared Tier 1.** That is deliberate and correct for
Tier 1's existing contents, which are all *format and fabrication* checks — there is no
point rubric-scoring malformed output.

`diagnostic_agreement` is not a format check. It is the correctness of the judgement. Put
it in Tier 1 as a strict gate and:

- every item where the model disagreed with the reference label is **excluded from Tier 2
  entirely** — so `evidential_grounding`, `calibration_honesty` and `actionability` are
  measured only over the model's own successes. The three axes that would tell you *how the
  model fails* are computed exclusively on the cases where it didn't;
- the aggregate pass rate collapses to (agreement rate) × (Tier-2 pass rate | agreement),
  and you can no longer tell a well-calibrated, honestly-hedged disagreement from a
  confident fabrication. Those are very different products;
- a model that learns to answer `insufficient_evidence` whenever unsure gets its remaining
  outputs judged only on the easy half of the corpus.

**Second, arithmetic that does not close.** §14 item 1 sets the bar as "beat the
always-answer-the-modal-class baseline by at least 15 percentage points." With the mandated
per-class floor of 15 each (~45 total, balanced), the modal-class baseline is 33.3%, so the
bar is **48.3% agreement**. §6 row 2 simultaneously makes agreement a *strict per-item
gate*. 48% agreement with a strict per-item gate caps the overall pass rate at 48% — which
can never clear any threshold shaped like the 0.85 the document holds up as precedent.
These two criteria cannot both be satisfied. (Separately: a deliberately balanced corpus
makes a majority-class baseline near-meaningless — the baseline exists to catch class
imbalance, which the per-class floor already eliminated.)

**Third, the leak channel the fix doesn't close.** §14 item 3 says "the human reference
label is withheld from the judge's context." Look at the mechanism it inherits —
`judge.ts`'s `buildJudgePrompt` passes `example.must_mention` to the judge as *"Facts the
comment should reflect."* That is an example-level ground-truth field. §14 never says what
occupies that slot for the understanding corpus. On a corpus that is **synthetic by
construction** (§14 item 1), any "what this item was written to exhibit" field *is* the
label. Withholding the label field while passing a construction-notes field leaks it just
as thoroughly.

**Fix:** (a) report `diagnostic_agreement` as a **separate headline metric** and run Tier 2
on every item regardless — you want the grounding/calibration scores on the disagreements
most of all; (b) reconcile §6 row 2 and §14 item 1 — pick per-item gate *or* aggregate
baseline, and if both, state the two numbers and how they compose; (c) state explicitly
that the understanding-corpus `EvalExample` shape carries **no** construction-notes,
rationale, or `must_mention`-equivalent field, and that the judge sees only the submission
text and the output.

---

#### 🟠 N9 — FR-CORE-5's payments race guard is circular. The row-level race is unguarded for the payments domain.

**Where:** FR-CORE-5 (line 334) vs FR-PAY-6 (line 322).

FR-PAY-6: *"Every proposed action **records a snapshot fingerprint at approval time**."*

FR-CORE-5: *"the equivalent is **the same snapshot fingerprint FR-PAY-6 already computes**
— approval is rejected if the fingerprint at the moment of the approve click no longer
matches the fingerprint of the row as currently stored."*

There is nothing stored to compare against. The fingerprint comes into existence *at* the
approve click. The comparison is between a value and itself.

The two mechanisms also guard different things and the PRD has merged them:

- FR-PAY-6's fingerprint is derived from **the world** (invoice balance, payment event) and
  guards against the world moving between approve and apply. That works.
- FR-CORE-5's `expected_body` guards against **the row** changing between page render and
  approve click — the two-staff race documented in `report/actions.ts` L111–120. For a
  payments action the row's mutable content is `amount`, `action_type`, `unlock_scope`,
  `access_expiry_date`. An invoice-derived fingerprint **does not contain any of them**, so
  a second admin can edit the unlock scope between render and click and the first admin
  approves a scope they never saw.

**Fix:** the payments analogue of `expected_body` is a hash of the **proposed action's own
parameter set as rendered**, submitted with the approve request and re-checked against a
fresh read — plus the `.eq('status','draft')` count-check, exactly as `report/actions.ts`
does. That is two mechanisms, not one, and the PRD should say so rather than claiming
elegance it doesn't have.

---

#### 🟠 N10 — FR-PAY-8 names the wrong enforcement layer. The trigger cannot stop a `staff` member from approving a payments action.

**Where:** FR-PAY-8 acceptance criterion, line 324.

> "A `staff`-role membership attempting to approve a payments action is rejected by the
> trigger, not just by UI hiding the button."

The trigger validates the **role of the user id supplied in `approved_by`**
(`20260718120500...sql` L227–241) — it does not, and structurally cannot, know who issued
the statement. v0.3's own §21 glossary states this correctly. So a `staff` member with a
valid session simply sends `approved_by = <the head's user id>` and the parameterized
allowlist passes: the head *is* an admin. The acceptance criterion as written would be
satisfied by a trigger that a Grade 4 teacher can route around in one HTTP request.

The real defence is the **RLS UPDATE policy** on the payments table (`is_school_admin`),
which §12's access table implies but FR-PAY-8 doesn't name — plus FR-CORE-6's authenticated
session and a server action that sets `approved_by` from the session, never from the form.

**Fix:** restate FR-PAY-8's acceptance as three layers: RLS UPDATE policy is
`is_school_admin`; the server action derives `approved_by` from the session and never from
input; the trigger's allowlist is the third, defence-in-depth check. Do the same for
FR-CORE-1's generalized allowlist, which has the identical limitation.

---

### 🟡 WARNING

#### 🟡 N11 — C8's fix and S7d's fix cancel each other out. The κ kill criterion no longer measures what it was invented to measure.

**Where:** §14 item 1 vs item 6; §6 row 3.

S7d's criterion — "if Cohen's κ between two independent teacher labellers is below 0.6, the
diagnostic framing is not measurable and this feature stops" — was proposed to test
**whether genuine-vs-surface is a real, inter-subjectively stable judgement about real
student work.** That is a legitimate, and quite brave, kill criterion.

C8's fix makes the corpus **synthetic prose written by teachers to exhibit known
characteristics by construction**. Two other teachers then label those items. What κ now
measures is *whether a constructed exemplar is legible as the thing it was constructed to
be*. That is a much easier test, it will almost certainly pass, and it says close to
nothing about real submissions — which is where the product runs. The kill criterion has
been converted into a formality without anyone noticing, because each fix was made against
its own finding.

Both fixes are individually right. Together they need one more sentence.

**Fix:** keep the synthetic corpus for calibration, **and** state that the κ test must be
run once, later, on a small set of **real** submissions inside a consented pilot's staging
environment under `TEAM-OS.md` §7's rules — as a gate on general availability, not on
Slice 3. Otherwise say honestly in §14 that the κ number is a legibility check, not a
measurability check, and remove it from §6's KPI table where it currently reads as the
latter.

#### 🟡 N12 — §14's "cost arithmetic" contains no unit price, so it isn't arithmetic; and its stated rationale contradicts its own call count.

**Where:** §14 lines 441–454; §6 row 8.

Two problems.

**(a) The number cannot be derived from the table.** The assumptions table gives trigger
policy, calls/student/year (20–36), input size (500–1,200 tok), output size (150–250 tok),
model (Haiku), and then — for unit pricing — *"⚠️ Assumed order-of-magnitude, not verified
against a current Anthropic pricing page."* No dollars-per-token appears anywhere. So
"**Resulting range: roughly $0.02–$0.20/student/year**" does not *result* from anything; it
sits next to a table that cannot produce it. `COST-DISCIPLINE.md`'s rule is "if a feature's
cost per student is unknown, it isn't done" — a number a reader cannot reproduce or
falsify is not a stated cost, it is a stated feeling. (For what it's worth, working it
through at plausible Haiku rates lands around **$0.02–$0.07**, so the range is conservative
rather than optimistic — which is the right direction to be wrong, but doesn't make it
checkable.)

**(b) The rationale contradicts the number.** The calls row says "~20–36 ... **not**
every-submission volume, because the trigger policy suppresses that by design." But the
derivation given is "2–3 supported prose submissions per prose-bearing subject × ~3 terms"
— that is **one call per prose submission**, i.e. exactly every-submission volume. The
trigger policy's saving is real (a teacher only asks for some of them), but the arithmetic
does not take it, and the sentence claims credit for a reduction the number doesn't contain.
The subject multiplier (3–4) needed to reach 20–36 is also never stated.

**(c) Minor:** §6 row 8 says WhatsApp fees, judge cost and payments calls are "each
estimated separately"; §14 says they are "**not yet** estimated." One of those is wrong.

**Fix:** put the assumed $/MTok in the table, show the multiplication, and mark the price
line "verify before commitment." Then the number is falsifiable, which is the entire point.

#### 🟡 N13 — §12's access model keys on `submissions.graded_by`, which is a `staff.id`, not an `auth.users.id`, and is nullable.

**Where:** §12 access-model table, line 388.

*"The approving teacher (via `graded_by` on the linked submission) + `owner`/`admin` only."*

`submissions.graded_by` is a **`staff.id`** — `foreign key (graded_by, school_id)
references public.staff (id, school_id) on delete set null`. Every RLS helper and
`ai_content.approved_by` work in **`auth.users.id`**. The policy therefore needs an explicit
`staff.user_id = auth.uid()` join, and `staff.user_id` is **nullable** (`on delete set
null`) — a teacher imported by the Migration Agent and never invited has no `user_id` and
matches nothing.

Two consequences the PRD hasn't seen: (a) an **ungraded** submission (`grade_status`
defaults to `'ungraded'`, `graded_by` null) produces an understanding record **no teacher
can read at all**, only admins — which breaks the core user story, since FR-UE-1 accepts
`score`/`grade_label` that are themselves nullable; (b) the per-row join makes this the
most expensive read policy in the schema, on the table a Deputy Head will scan a whole grade
of at report time.

**Fix:** name the join explicitly in §12, decide what happens when `graded_by` is null
(recommendation: fall back to `is_school_staff` for the *draft* state rather than locking
the teacher out of their own request), and flag the read-performance cost so Slice 2 sizes
an index for it.

#### 🟡 N14 — Residual reference and count errors, and two overstated verification claims.

The renumbering audit is genuinely much better than v0.2's — I re-checked every `§N`
citation from scratch, including the external ones (`TEAM-OS.md` §2/§4/§7 and `PRD.md` §5
all verified correct against those files' actual headings). Remaining:

- **Line 190** — "Escolent never holds or moves funds ... (§6, §11)." §11 is the
  non-negotiables table and contains no funds statement. Should be §10.4 (FR-PAY-4).
- **Line 199** — "(§18, Definition of Done)." The Definition of Done is `TEAM-OS.md` §4.
- **Line 424** — "**§13's opening observation from v0.2**" appears *inside* §14 and reads,
  on first pass, as pointing at the current §13 (UX). It means old-§13. Reword.
- **Line 393** — "`ai_generations` currently has indexes on `school_id` and `prompt_id`
  only." It has three: `20260721100000_ai_log_idempotency_keys.sql` added
  `ai_generations_request_id_uidx`. The substantive point (no `created_at` index, no
  partitioning) is correct. **This error was copied verbatim from my own v0.2 review** —
  which is the tell: this claim was not re-verified, it was inherited, in a document whose
  header says every repository claim was re-read.
- **Line 86** — "confirmed by reading `assignments`' **full column list**: `title`,
  `instructions`, `kind`, `points_possible`, `due_at`, `learning_tags jsonb`." That is not
  the full column list — it omits `class_id`, `term_id`, `status`, `created_by`,
  `source_system` and the timestamps. The conclusion (no rubric representation) is right;
  the claim of completeness is not.
- **ADR counts.** §18 Prereq 6 and §20 item 1 say ADR-009/010/011 are cited "13+2+7 times
  respectively" by `20260727120000_gradebook.sql` and `20260727140000_attendance.sql`.
  Those two files contain **8 / 1 / 1**. The 13/2/7 figures are *repo-wide code* counts
  (including `web/lib/gradebook/`, `web/lib/terms/`, `web/lib/attendance/`) — correct
  numbers, wrong attribution, inherited from my own review. And §21 line 609 says the
  gradebook migration has "**5** inline citations of ADR-009" where it has **7** — so v0.3
  states two mutually inconsistent counts of the same fact. The substantive W3 point
  (`DECISIONS.md` still ends at `## ADR-009 — <next decision goes here>` while shipped code
  treats ADR-009 as locked) is verified and correct.

None of these is dangerous. Collectively they say the same thing N1 says louder: the
re-verification pass covered the claims the review challenged, not the claims the revision
introduced.

### 🔵 NOTE

- **FR-SEC-2's JWT minting has an unpriced blast radius.** Minting Supabase sessions
  requires the project's signing secret. That secret can mint a session for *any* user in
  *any* school — a compromise is strictly worse than a leaked `service_role` key, because it
  is silent and looks like legitimate user activity in every log. The PRD presents mechanism
  (1) as the safe option versus mechanism (2); it is safer in the *bug* case (RLS still
  evaluates) and worse in the *key-compromise* case. Say both. Also: FR-SEC-2 specifies
  refusal for an unknown `deployment_id` but is silent on a **valid deployment with an
  unknown `sub`** — which is the common case (a teacher who has never logged into Escolent)
  and quietly implies third-party-LMS-driven account provisioning. Slice 5's 4–5 days does
  not look like it contains an answer to that.
- **`research/` genuinely does not exist** (not "zero entries" — the directory is absent).
  §4 line 92 says "does not currently exist"; §3 line 61 and §18 Prereq 1 say "zero
  entries." Both readings support the same conclusion; pick one phrasing. `reviews/` now
  exists (created by the last pass). §3's refusal to commit 20+ days against an empty
  `research/` is the single best judgement call in this revision and I want that on the
  record.
- **§9.4's capture field is a new, large store of children's own writing** with
  `is_school_staff` read access (inherited from `submissions`). That is probably the right
  answer for coursework, but it means §12's tightened model protects the *verdict* and not
  the *evidence*. Worth one sentence so nobody thinks otherwise.

---

## 4. What I could not break

Specifics, so the Architect can judge whether this pass was real. I attacked each of these
and failed:

- **C7's fix holds end to end.** I traced it: FR-CORE-6 (P0, no `approved_by` from an
  unauthenticated webhook) → §13's "never an in-message approval affordance" → §9.3's OUT
  line → §6's KPI → §21's glossary. And §21's glossary now describes the `draft → approved`
  attribution qualification **exactly** as the migration behaves (`old.status = 'draft'` is
  never in `('approved','published')`, so guard 3 doesn't fire on that edge and the caller
  supplies `approved_by`). I tried to find a phrasing that reopened in-channel approval.
  There isn't one.
- **C4's fix holds.** I looked for any remaining path by which a student role reaches an
  understanding view — §8.2, §9.1 item 6, §10.2, §13's LTI states, §6. FR-LTI-5 refuses
  against Escolent's own registration record rather than the inbound `roles` claim, which is
  the correct side of the trust boundary. Clean.
- **FR-CORE-7 is faithful to its source.** `matchStudentByName`
  (`web/lib/attendance/assistant.ts` L130–146) does exactly what the PRD says: exact-match
  first, token-overlap candidates second, **returns all candidates and never picks**. The
  file header's ADR-011 reasoning is quoted accurately. The reframing of FR-CORE-2 from
  "Pattern B rejected" to "persistence rejected, entity resolution adopted" is correct.
- **S6's Tier 1 / Tier 2 split is right,** and reasons correctly from the real
  `mentionsName()` single-edit-tolerance lesson in `lib/ai/evals/results/README.md`. Literal
  quoted spans are the one genuinely deterministic fabrication check available here. I tried
  to construct a useful output it would wrongly reject and could not.
- **Every schema convention §12 enumerates is a real convention in this repo.** I checked
  each: composite `(id, school_id)` FKs (initial schema header + every table), `enable` AND
  `force` (all), explicit grants + `revoke all ... from anon` (all, plus the two reclose
  migrations documenting the real `anon`-got-`TRUNCATE` incident), `check_rls_coverage()`
  tail (every table-adding migration), policies in the same migration (gradebook's "RLS rule
  #1"), soft-delete-aware policies (the `ai_content` guardian read policy's
  `deleted_at is null`). §12 is now a specification an engineer can build from. That was
  S10's entire ask.
- **The eval calibration history is still reported accurately** — 2/21 → four prompt rounds
  → 52% → rubric fix → 95.2%/100%/95.2% → 0.85 locked; the 4/21→7/21 judge-context bug is
  correctly described as a 75% relative swing. All re-verified.
- **`generateReport`'s `teacher_notes`-only input** and the `expected_body` race guard are
  described accurately (`report/actions.ts` L87–99, L111–167).
- **`PRD.md` §5 does contain both OUT lines**, and §16/W7 now cites the one that applies and
  argues rather than dodging.
- **§3 itself.** I tried hard to find a way in which holding Slices 5–8 is the wrong call.
  There isn't one. `research/` is empty, `PROGRAM.md` has no slot, and the maintenance-cost
  row is the argument I'd have made in this review if the document hadn't made it first.

---

## 5. Recommendation

**Do not hand §10.2 / §10.3 / §10.4 (LTI, WhatsApp, Payments) to anyone yet.** N1 alone
disqualifies the payments surface: its isolation mechanism is written against a table that
does not exist, and the invoicing domain it needs is an unsized prerequisite that appears
nowhere in §18. N-C2 leaves WhatsApp without a stated identity mechanism, which under the
2026-07-18 rule is an automatic 🔴. §3 already recommends holding all three; these findings
say the hold is not merely prudent, it is required.

**Slices 1–4 are close.** Five things must land before `fullstack-ai-engineer` starts, and
all five are small:

1. **N2** — convert the state-machine migration's Cases 1–5 into executable Postgres tests
   that pass against the *current* trigger, before FR-CORE-1 drops it. Non-negotiable. This
   is the single highest-value hour in the whole plan.
2. **N3** — resolve the generalized-trigger / payments-state-machine contradiction in the
   PRD, not at the keyboard. My recommendation is in that finding.
3. **N5** — add a submission-content fingerprint to the understanding record's watched set
   and to FR-UE-6's cache key.
4. **N6** — decide, in §12 and §20, what `ai_generations` logs for this task. Right now the
   PRD's own access model is contradicted by its own logging requirement.
5. **N7 / N8** — one line of schema (`submissions_id_school_uq`) and one paragraph of eval
   methodology (Tier 2 must run on disagreements; reconcile §6 row 2 with §14 item 1).

**On the revision itself, since the Architect asked for bluntness:** v0.3 is a substantially
better document and `product-manager` did real work — the fixes to C4, C7, S6, S8, S12, S13
and W1 are not cosmetic, and §3 is the kind of recommendation this role exists to make. But
the header claim — *"every factual claim about the repository has been re-grepped and
re-read against the actual file contents"* — is not true, and the way it is untrue is the
same way it was untrue in v0.2: the new claims weren't checked, only the challenged ones.
An `invoices` table that does not exist, a `submissions` unique constraint that does not
exist, an index count copied from a review rather than from the schema, and two mutually
contradictory ADR-009 counts inside one document. Please stop putting blanket verification
claims in document headers. Cite per claim, or cite nothing — a header that over-promises
costs more credibility than the errors it is trying to cover.

**This is not ready, and shipping Slices 5–8 as specified would cost you a school.**
Slices 1–4, after the five fixes above, are ready.

