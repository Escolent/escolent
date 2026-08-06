# Review — Understanding-Engine MVP PRD (`specs/2026-W03-understanding-engine-mvp.md`)

| Field | Value |
|---|---|
| **Reviewer** | `staff-reviewer` (Opus) — adversarial pass |
| **Date** | 2026-08-06 |
| **Artifact** | `/home/user/escolent/specs/2026-W03-understanding-engine-mvp.md` (v0.2, 928 lines) |
| **Type** | Document review. Nothing is built. This is a go/no-go on whether the DOCUMENT is safe to hand to `product-designer` and `fullstack-ai-engineer`. |
| **Verdict** | **DO NOT HAND THIS TO DESIGN/ENGINEERING AS-IS.** 7 🔴, 13 🟠, 9 🟡. |

---

## Verdict, up front

This is a well-written document. That is the problem. It reads as though it has been
checked, and it has not been. Its single most load-bearing factual claim — the one the
executive summary, the scope section, the architecture section and the entire delivery
sequence rest on — is **false**, and the document asserts it with the phrase "grep
confirms it."

Beyond that: the RLS commitment in §10 is a sentence, not a specification. Two of the
three new surfaces have no `auth.uid()`, which means Escolent's *entire* isolation
mechanism does not reach them, and the document never notices. The approval-gate
"reuse" claim does not survive contact with the migration it cites. And §8.1 item 4
grants a student direct access to an AI judgement about their own cognition, which §8.3
declares out of scope in absolute terms three pages later.

I attacked this document on the assumption that its citations were wrong until proven
right. I read `20260718120500_ai_content_state_machine.sql` line by line,
`20260727120000_gradebook.sql` line by line, `lib/ai/evals/{run,judge}.ts`,
`lib/ai/evals/results/README.md`, `lib/ai/evals/checks/deterministic.ts`,
`lib/ai/{batch,store,contract,db}.ts`, `20260718120200_rls_helpers.sql`,
`20260718120300_rls_policies.sql`, `20260718120000_initial_schema.sql`,
`20260721100000_ai_log_idempotency_keys.sql`, `20260718120600_rls_coverage_test.sql`,
`web/app/(app)/students/[studentId]/report/actions.ts`,
`web/lib/attendance/assistant.ts`, `web/app/(app)/attendance/ask-state.ts`, `PRD.md`,
`PROGRAM.md`, `TEAM-OS.md`, `COST-DISCIPLINE.md`, `DECISIONS.md`, `INDEX.md`. What
survived is listed at the end under "What I could not break."

---

# 🔴 CRITICAL — do not hand to design/engineering as-is

## 🔴 C1 — The document's founding factual claim is false. `assignments` and `submissions` already exist.

**Where:** §2 (lines 25–27), §3 (lines 74–78), §8.4, §11 (lines 497–509), §17 (Slice 1
"Blocked on §11's LMS-lite prerequisite"), §19 item 1, and the closing line 924–927.

**The claim:**
> "there is no `assignments`/`submissions` schema yet (confirmed: no such table exists
> in `supabase/migrations/` today)" — §2
> "There is no `assignments` or `submissions` table anywhere in `supabase/migrations/`
> today — **grep confirms it**." — §3

**What's actually true:** `/home/user/escolent/supabase/migrations/20260727120000_gradebook.sql`
creates `public.terms`, `public.assignments` and `public.submissions`, with RLS enabled
and forced, explicit grants, composite FKs, and policies in the same migration. It
shipped on 2026-07-27, ten days before this PRD was written. `submissions` even carries
`state text ... check (state in ('new','created','turned_in','returned','reclaimed'))`
and `turned_in_at` — a submission *lifecycle*, not just a mark.

**The residual truth the document should have found:** `submissions` has no column for
the student's written work. It holds `score`, `grade_label`, `grade_status`, `graded_by`,
`graded_at`, `state`, `turned_in_at`, `source_system`. The real gap is **submission
content has no home** — one column, or one child table, plus a capture path. That is
*not* "LMS-lite," which per `PROGRAM.md` Phase 4 also bundles the parent portal, fee
invoicing and Google Classroom sync.

**What happens in the real world:** the Architect reads §2 and §11, concludes this
feature is blocked behind an entire unbuilt phase, and defers it — or sequences a
redundant "LMS-lite" build that partly re-creates tables that already exist and are
already carrying real gradebook marks. Either way the decision is made on false
information. Worse: a `fullstack-ai-engineer` who takes §11 at face value may write a
migration creating `assignments`/`submissions`, which will fail on the existing objects
— or, if it uses `create table if not exists`, will silently diverge from the shipped
schema. §17's Slice 1 is sized and gated against a prerequisite that is 80% done.

**Also, in the same breath:** the document did not actually grep. Had it, it would also
have found `ADR-009` cited **13 times** across `20260727120000_gradebook.sql` and
`20260727140000_attendance.sql` as an *already-locked* decision about the LMS-lite /
gradebook schema ("the table stays `assignments` so ADR-009's already-locked LMS-lite
schema isn't churned"). §1 and §19 item 1 describe ADR-009 as an "empty stub" this PRD
should propose scope for. See 🟡 W3.

**Fix:** rewrite §2, §3, §8.4, §11 and §17 against the real schema. Restate the
prerequisite precisely as "a `submission_content` store + a capture path + a rubric
representation (see 🟠 S5)," re-size Slice 1, and re-verify **every other** factual
claim in the document with the same suspicion. One false "grep confirms it" invalidates
the evidentiary standing of the whole document.

---

## 🔴 C2 — RLS cannot enforce isolation on the LTI or WhatsApp surfaces, because neither has an `auth.uid()`. §10's commitment is a gesture, not a specification.

**Where:** §10 row 1; §7.4 acceptance criteria; FR-LTI-1; FR-WA-1; §11 item 1.

**What §10 row 1 says:**
> "Every new table in the student-understanding-record and payments-action domains gets
> RLS, no exceptions — proven the same way Phase 0's 'Hello School' gate was proven."

**Why that is not enough.** Every RLS policy in this codebase resolves the caller
through `auth.uid()` — see `20260718120200_rls_helpers.sql`: all four helpers
(`is_school_member`, `is_school_staff`, `is_school_admin`, `is_guardian_of_student`)
"resolve the caller from `auth.uid()` INTERNALLY. None of them accept a caller-supplied
user id as a parameter." That is the whole isolation model, and it is a good one.

**An LTI 1.3 launch has no Supabase session.** It is an OIDC third-party-initiated login
from a host LMS producing a signed `id_token`. **An inbound WhatsApp webhook has no
Supabase session either.** It is an HTTP POST from Meta carrying a phone number and a
message body. **A Peach Payments webhook has no session.** In all three cases there is no
JWT, therefore `auth.uid()` is null, therefore *every RLS policy on every table in this
schema evaluates to false*.

There are exactly two ways to build this, and the PRD specifies neither:

1. **Mint a real Supabase JWT** for the resolved identity and query as that user, so RLS
   holds unchanged. This requires a token-minting bridge that does not exist. `PROGRAM.md`'s
   own audit already flagged it: *"exposing a subset of `lib/ai` as a public-facing API
   later is new plumbing (an API-key → authenticated-session bridge) sitting outside
   `lib/ai`."* Not scoped here, not named as a prerequisite, not in §17's slice table.
2. **Use `service_role`** and scope by `school_id` in application code. This is what will
   actually happen, because it is the path of least resistance and because the codebase
   already contains the pattern (`lib/ai/batch.ts`, `lib/ai/db.ts`).

Option 2 is an **automatic 🔴** under the 2026-07-18 rule: `service_role` bypasses RLS
entirely, and an LTI embed a teacher is looking at and a WhatsApp reply a parent receives
are user-facing query paths, not trusted backend jobs. Note how carefully the existing
code polices this boundary — `lib/ai/contract.ts`: *"NEVER a service_role client on this
path"*; `report/actions.ts`: *"never a service-role client — so RLS evaluates as the
signed-in teacher."* The batch path earns its `service_role` by being headless and by
reading `school_id` back off `ai_batch_runs` **by primary key**, never from a parameter.
A WhatsApp handler cannot do that: its tenant key is derived from an **attacker-supplied
string** (the `from` phone number).

FR-LTI-1 and FR-WA-1 both say the surface "resolves the launching user to a school +
person identity, then calls the shared service." That sentence is describing tenant
isolation enforced by application code remembering to filter — the precise thing
`CLAUDE.md` non-negotiable #1 forbids, written into a P0 requirement.

**What happens in the real world:** a bug, a missing `.eq('school_id', ...)`, or a
mis-resolved phone number in the WhatsApp handler returns School B's child's cognitive
diagnostic to School A's parent, and there is no database-level backstop to stop it. This
is the company-ending failure mode, arrived at through the front door.

**Fix, before design starts:**
- Add a mandatory FR: **every surface must resolve to a real, session-scoped Postgres
  identity before any tenant data is read.** Specify the mechanism (JWT minting for a
  resolved `auth.users` row, or a per-school scoped role) and add it to §17 as its own
  slice with its own days.
- If `service_role` is unavoidable on any path, it must be an explicit, named,
  Architect-approved exception with the batch path's discipline: tenant key read back
  from a trusted row by primary key, never from the inbound payload.
- Add to §7.4's acceptance criteria: "a School-A-cannot-read-School-B behavioural test
  exists **for each of the three new surfaces**, driven through the surface's own entry
  point, not just through a signed-in web session."

---

## 🔴 C3 — FR-WA-5 is marked **P1**. It is the entire authentication mechanism for the WhatsApp surface, and it is unspecified. Multiple concrete cross-family and cross-tenant leak paths.

**Where:** FR-WA-5 (§9.3, line 430), FR-WA-3 (P0), §7.2 acceptance criteria (line 236–240),
§12 (line 563), §19 (absent).

**The incoherence:** FR-WA-3 — "a parent's WhatsApp query can only ever return
already-`published` content ... **Zero exceptions**" — is P0. FR-WA-5 — "phone-number-to-identity
binding (which parent, which teacher) is a defined, auditable mechanism" — is **P1**,
with the mechanics explicitly deferred ("⚠️ Mechanics not specified in the source
design"). P1 is defined in §9's own preamble as "should ship with MVP, degrades the MVP
meaningfully if missing."

FR-WA-3's guarantee is **arithmetically dependent** on FR-WA-5. "Only *their own child's*
published content" is meaningless without a trustworthy answer to "whose child." You
cannot mark the guarantee P0 and its sole precondition P1. Any reasonable engineer
building to priority will ship FR-WA-1/2/3/4 and stub FR-WA-5.

**Leak paths this creates if built as loosely described:**

- **`guardians.phone` is unconstrained free text.** `20260718120000_initial_schema.sql`
  declares `phone text` with **no unique index, no format constraint, no normalisation**.
  Indexes on `guardians` are `guardians_school_id_idx` and `guardians_user_id_idx` only.
  A lookup keyed on the inbound `from` number is a scan over an unnormalised column with
  no uniqueness guarantee.
- **Cross-tenant, same phone.** `memberships`' own header comment states a person may
  hold "more than one membership (e.g. staff at one school, guardian at another)." A
  parent with children at two Escolent schools has one phone number matching guardian
  rows in **two schools**. Without a disambiguation requirement, the first-match row
  decides the tenant. That is School A's parent receiving School B's data through a
  `service_role` query (see C2), with no RLS backstop.
- **Cross-family, same school.** A shared household number, a grandparent listed against
  two families, a school-office landline entered as a contact by the Migration Agent
  ingesting a messy spreadsheet — all return multiple `student_guardians` rows.
- **Number recycling.** South African MNOs recycle inactive numbers. If binding is
  established once and cached, the next owner of that number receives a stranger's
  child's understanding summary. No re-verification requirement exists anywhere in the
  document.
- **Custody changes.** `student_guardians` has `deleted_at` and custody/contact-priority
  columns precisely because schools deal with this constantly, and
  `is_guardian_of_student` re-evaluates it on every query. A phone-binding table that is
  not re-resolved against live `student_guardians` **on every single message** will keep
  delivering a child's records to a guardian a court order has removed. This is the
  failure that ends a pilot and possibly a company.
- **Attacker-controlled profile name.** Meta supplies `profile.name` on inbound messages;
  it is set by the sender. Any resolution logic touching it is trivially impersonable.
- **Format ambiguity.** `+27821234567` / `0821234567` / `27821234567` are the same human
  and three different strings. A naive equality match either misses (annoying) or a
  loose match over-matches (a leak).

**What happens in the real world:** a parent receives, on WhatsApp, a summary of a child
who is not theirs — including a diagnostic claim about that child's understanding. There
is no way to un-send it. It is a reportable data-protection incident under POPIA, and the
first place the school will look is your contract.

**Fix:** promote FR-WA-5 to **P0**, and specify it in the PRD rather than deferring it:
(a) explicit opt-in binding initiated from an authenticated web/app session, never from
an inbound message; (b) a `whatsapp_bindings` table with `(school_id, e164_phone)` unique,
`verified_at`, `revoked_at`, and a composite FK to `(guardian_id, school_id)`; (c)
re-resolution of `student_guardians` on **every** message, not at binding time; (d) E.164
normalisation at write time with a check constraint; (e) an explicit rule for what happens
when one number resolves to more than one identity (answer: refuse and require web login —
never guess); (f) mandatory re-verification after N days of inactivity. Add a matching
open question to §19; there is currently none for the highest-risk mechanism in the
document.

---

## 🔴 C4 — §8.1 item 4 lets a **student** launch into an understanding-engine view. §8.3 declares that absolutely out of scope. The document contradicts itself on its highest-stakes boundary.

**Where:** §8.1 item 4 (lines 305–307) vs §8.3 (lines 373–376).

**§8.1 item 4:**
> "**LTI 1.3 embed** ... scoped to a read-only launch + display — a teacher **(or, per
> host LMS role mapping, a student)** launches into a view of an understanding-engine
> suggestion from inside their existing LMS."

**§8.3, three pages later:**
> "**The understanding-engine talking directly to a student**, on any surface. Teacher and
> parent only. A child receiving unmediated AI judgement about their own understanding,
> with no adult in the loop, is a materially different risk profile than anything
> Escolent has shipped, and nothing in this PRD's evidence base justifies it."

These cannot both be true. §6's persona table lists only Teacher, Deputy Head, Parent,
Bursar, IT Manager, Head — no student. §8.1 item 4 is the only place a student appears as
a consumer, and it is in the **Scope IN** list.

**It is worse than a copy-paste slip**, because of *how* it is phrased: "per host LMS
role mapping." That delegates the decision of whether a child sees an AI verdict on their
own cognition to a third party's role-claim configuration. LTI 1.3 roles arrive as a
`roles` claim of URIs set by the platform; the mapping of Canvas / Moodle / Blackboard
roles to `Learner` / `TeachingAssistant` / `ContentDeveloper` / `Mentor` is inconsistent
across hosts and configurable per deployment by the school's own LMS admin. A school
admin who mis-maps a role hands every Grade 9 an AI judgement reading, in effect, "this
student pattern-matched rather than understood."

**What happens in the real world:** a 14-year-old reads a machine's verdict that they
don't really understand something, with no teacher present to contextualise it. That is a
safeguarding conversation with a Head, and it is exactly the outcome §8.3 correctly
identifies as unjustifiable.

**Fix:** delete the parenthetical from §8.1 item 4. Add an explicit P0 requirement:
**FR-LTI-x — any LTI launch whose resolved role is not an approved staff role is refused
with an explicit, non-leaking message; no student-role launch ever reaches an
understanding-engine view.** Enforce it on the *Escolent-side* role allowlist derived
from the registration record, never on a trusting read of the inbound `roles` claim.
Make it a §5 KPI: "understanding-engine content shown to a student account: zero, always."

---

## 🔴 C5 — FR-CORE-1 permits **reimplementing** the state machine. That reintroduces every hole three rounds of adversarial review closed, and it omits the watched-column contract entirely.

**Where:** FR-CORE-1 (§9.5, line 446), §11 item 2, §20 glossary.

**What FR-CORE-1's acceptance criterion actually says:**
> "Whether this is literally one generalized trigger function reused across tables, or
> **separate trigger instances following an identically-documented contract**, is
> `fullstack-ai-engineer`'s call."

That is a delegation of the single most safety-critical decision in the feature to
implementation discretion. Read the header of
`/home/user/escolent/supabase/migrations/20260718120500_ai_content_state_machine.sql`:

> "THIS TRIGGER IS WHAT ACTUALLY STOPS THE AI GATEWAY — WHICH MAY RUN AS SERVICE_ROLE —
> FROM AUTO-PUBLISHING CONTENT TO A PARENT."

and

> "This trigger enforces three separate guarantees; **all three closed real holes found
> across three rounds of adversarial review**."

A second, hand-written implementation of that contract is a second chance to reintroduce
those holes. And FR-CORE-1's four-item summary of the contract is **incomplete in exactly
the way that matters**. It lists: insert-always-draft; edit-after-approval forces
redraft; approval attribution trigger-owned; four legal transitions. It **never mentions
the watched-column set**, which is the entire substance of guarantee 2:

```sql
if old.status in ('approved', 'published')
   and (new.body is distinct from old.body
        or new.edited_body is distinct from old.edited_body
        or new.subject_student_id is distinct from old.subject_student_id
        or new.class_id is distinct from old.class_id
        or new.content_type is distinct from old.content_type) then
```

The migration's own Case 3 documents that an **earlier, body-only version of this guard
shipped with a real hole**: re-target an approved row's `subject_student_id` from Child A
to Child B (same school, composite FK passes) and Child B's guardian sees a comment
written and approved about Child A. An engineer reading FR-CORE-1 and writing a fresh
trigger for the understanding domain will watch `body`/`edited_body` — because that is
what "edit-after-approval forces redraft" means in plain English — and will
**reintroduce the exact Case 3 hole**, this time on the pointer to which *submission*
and which *child* a cognitive diagnostic is about.

**Domain-specific watched sets the PRD must specify and does not:**
- **Understanding record:** verdict (genuine/surface), confidence, evidence citation,
  `submission_id`, `student_id`, `assignment_id`, `term_id`. Change any of these after
  approval and the teacher's sign-off no longer applies.
- **Payments action:** `invoice_id`, `student_id`, amount, action type, unlock scope,
  access-expiry date, `payment_event_id`.

**Also unhandled:** the `draft → approved` block validates `approved_by` against
`memberships` and the row's `school_id` — a hard-coded reference to `new.school_id`. A
generalised function must take table and column names as trigger arguments, and every
new table must therefore carry `school_id`, `status`, `approved_by`, `approved_at`,
`published_at` with identical names and semantics. None of that is stated.

**Fix:** change FR-CORE-1's acceptance criterion to mandate a **single generalised
trigger function**, parameterised by watched-column list via `CREATE TRIGGER ... EXECUTE
FUNCTION f('col_a','col_b',...)`, applied to all three tables (including a refactor of
`ai_content` onto it, so there is genuinely one implementation and one test surface).
Enumerate the watched-column set per domain **in the PRD**, as a P0 requirement, not as
an engineering detail. Re-implementation must be explicitly forbidden, in those words.

---

## 🔴 C6 — The payments proposed-action domain has real-world side effects. The `ai_content` contract does not transfer: no `applied` state, no staleness re-check, no webhook idempotency.

**Where:** FR-CORE-1, FR-PAY-1, FR-PAY-2, FR-PAY-5, §7.3, §11 item 2.

The PRD asserts the contract "must be the same" for the payments domain. It is not, in
three distinct and independently serious ways.

### C6a — There is no `applied` state, and `approved → published` is not a state change here, it is an action on the world.

The four legal transitions are `draft→approved`, `draft→rejected`, `approved→published`,
`approved→rejected`. For a report comment, `published` means "a guardian's SELECT policy
now matches this row" — a pure, atomic, in-database state change. For "unlock this
student's access," `published` must mean "the side effect has been executed."

There is no representation for: **approved but not yet applied**, **application in
progress**, **application failed**, **application partially succeeded**. If the apply
step is not in the same transaction as the status change (and it cannot be, if it touches
anything outside Postgres), then a crash between them leaves the row saying `published`
while the student's access is still locked, or the reverse. There is no reconciliation
path, no retry semantics, and no way for the Bursar to see the discrepancy — §12's
Bursar states are empty / loading / error / full, with no "approved, apply failed" state.

**Real world:** a parent pays fees on 12 January. The Bursar approves the unlock at
08:40. The apply call to the access service times out. The row reads `published`. The
child is locked out of the exam portal on results day and the parent has a receipt. You
will not find this from the data, because the data says it worked.

### C6b — Staleness. An approved-but-not-yet-applied action can go stale, and the trigger cannot see it.

Guarantee 2 protects against mutation of the **row**. It cannot see the world the row
refers to. Concretely:

- 09:00 — webhook: R12,000 received against invoice INV-123 (balance R12,000). Clean
  match, deterministic (FR-PAY-1). Draft proposed action: "unlock Thabo's access."
- 09:20 — Bursar approves. `approved_by` recorded, row frozen. Correct at this instant.
- 09:45 — Peach sends a **reversal / chargeback** webhook, or the finance office issues a
  credit note, or a second invoice line is added, or a sibling refund reallocates the
  payment.
- 10:00 — the approved action is applied.

The row has not changed. No watched column has changed. The trigger fires nothing. Access
is unlocked against a payment that no longer exists. Nothing in the PRD requires the
underlying invoice state to be re-verified at apply time, and §7.3/§14's definition of
"edit" (`body ≠ edited_body` at approval time) has no concept of "the facts moved."

This is the material difference between a report-card comment and a payments action, and
it is exactly the difference the PRD claims does not exist. A stale comment is embarrassing.
A stale payments action is a child locked out of school, or a debtor silently unlocked.

**Fix:** every payments proposed action must record a **snapshot fingerprint** of the
facts it was approved against (invoice id + version/balance + payment event id + student
id, hashed). At apply time, re-read those facts and compare; on mismatch, **do not
apply** — force the row back to `draft` and surface it to the Bursar as
"circumstances changed since you approved this." Make that a P0 FR. Add `applied` /
`apply_failed` states with an `applied_at`, `apply_error`, and a visible Bursar state in §12.

### C6c — Peach webhooks are at-least-once. Nothing in the PRD prevents double-proposing or double-applying.

FR-PAY-1 and FR-PAY-2 both describe a webhook producing a proposed action. Neither
mentions an idempotency key, a `payment_event_id` uniqueness constraint, replay-window
validation, or signature verification. Every payment processor retries on non-2xx, on
timeout, and sometimes just because. Deliver the same event three times and you get three
`draft` rows for one payment. The Bursar approves all three (they look identical and
legitimate) and the student's access is extended three times, or three ledger-relevant
decisions are recorded for one R12,000.

**This codebase already solved this exact class of problem and the PRD does not cite it.**
`/home/user/escolent/supabase/migrations/20260721100000_ai_log_idempotency_keys.sql`
closes the identical retry-duplication gap on `ai_generations` and `ai_content`, and its
header explains the reasoning in full ("with nothing tying the retry to the original
attempt, Postgres has no way to know this is 'the same logical write'"). The fix is a
unique constraint and it is already an in-house pattern.

**Fix:** P0 FR — the webhook receiver must (a) verify Peach's signature before parsing;
(b) persist the raw event keyed on Peach's own event id under a **unique constraint**,
and treat a conflict as "already seen, return 200, do nothing"; (c) derive proposed
actions only from persisted, deduplicated events; (d) enforce a second uniqueness rule at
the proposed-action level: at most one live (`draft`/`approved`) action per
`(invoice_id, payment_event_id)`.

---

## 🔴 C7 — §12 permits approving AI content about a child by replying to a WhatsApp message. That is approval theatre, and it is a non-negotiable #2 breach.

**Where:** §12, "WhatsApp (teacher)" states (line 538–539):
> "full (suggestion delivered as a template message, **with a path to the approval action
> if still a draft**)."

Combined with FR-WA-2 ("a teacher-facing suggestion surfaced via WhatsApp still requires
approval through the shared gate") and §9.5's Pattern-A-not-Pattern-B rejection rationale
("WhatsApp hours or days after an event"), the document plainly contemplates a teacher
**approving from WhatsApp**. It never says whether that means a deep link into an
authenticated web session, or an in-message quick-reply button.

If it is an in-message reply, then:
- The `ai_content_state_machine` trigger requires `approved_by` to be an active
  `owner`/`admin`/`staff` member of the row's school. The only way to satisfy that from a
  WhatsApp handler with no `auth.uid()` is to look up the staff user by phone number and
  write `approved_by` as `service_role`. **The trigger's guarantee 3 — "approval
  attribution is trigger-owned and unforgeable, even against `service_role`" — only
  protects rows that are *already* approved/published. On the `draft → approved` edge the
  caller supplies `approved_by`, and the trigger validates only that the id is *an* active
  staff member of that school — not that it is the human who actually replied.**
- Therefore a stolen phone, a recycled number, a SIM swap (endemic in South Africa), or a
  teacher who left the school last week but whose phone binding was never revoked, can
  approve AI-generated content about a named child for publication to that child's parent.
- The `expected_body` race guard in `report/actions.ts` — which exists specifically to
  stop someone approving text they weren't looking at — has no analogue over a messaging
  channel where the "page" is a message sent an hour ago. A teacher replying "YES" to a
  message from Tuesday approves whatever the row says on Thursday.

**What happens in the real world:** a parent receives AI-generated content about their
child bearing a teacher's name as approver, which that teacher never read. That is
precisely the "approval theatre, not real sign-off" the state-machine migration was
written to eliminate, reintroduced at a different layer.

**Fix:** state it explicitly in the PRD, as a P0 FR: **approval of any AI content about a
child requires an authenticated session; WhatsApp may deep-link to that session and may
never itself constitute approval.** If the Architect wants in-channel approval, it needs
its own spec, its own threat model, and its own review — it is not a UX detail to be
resolved in `design/`. Add the corresponding §5 KPI and add it to §19 as an explicit
Architect decision.

---

## 🔴 C8 — §13's methodology requires a corpus of real children's real written work, labelled with judgements about their cognition, and never says where it lives. This contradicts §16 step 1 and `TEAM-OS.md` §7.

**Where:** §13 item 1 vs §16 step 1 vs `TEAM-OS.md` §7 vs `lib/ai/evals/examples/`.

§13 item 1 requires "**~20–30 real submissions** ... each independently labeled by a real
teacher as `genuine_understanding` / `surface_pattern_matching` / `insufficient_evidence`,"
with a second teacher labelling a subset for inter-rater agreement.

§16 step 1 says the eval harness's "initial development and the first calibration attempts"
happen on "synthetic-but-realistic submissions." §16 step 2 then says the human-labelled
set "requires real teacher time." These are not reconciled: are the labelled items real
children's work or synthetic? §13 says "real submissions." §16 implies synthetic first,
then something real.

`TEAM-OS.md` §7 is unambiguous: **"real children's data NEVER touches a development
environment. Ever. No exceptions."** The existing eval corpus,
`lib/ai/evals/examples/report_card.comment.json` (21 examples), is **committed to the git
repository** and is synthetic by construction.

An understanding-engine reference set is not comparable. It would be:
- **real children's own extended prose**, which is identifying (a Grade 8 reflection
  essay names the writer's life);
- annotated with **a teacher's judgement about that named child's cognition** — the very
  category §10 row 6 flags as "a **new, sensitive** category of data about a child's
  cognition";
- **read repeatedly, in CI, forever**, because that is what an eval corpus is for.

The PRD never states where this corpus lives, who may read it, whether it is committed,
how it is de-identified, whether de-identification is even possible for extended prose,
whether the DPA covers secondary use for model evaluation, or how a parent exercises
deletion over a child's work embedded in the company's regression suite.

**What happens in the real world:** an engineer needs the eval to run, pulls the labelled
set into `lib/ai/evals/examples/`, and real children's essays plus teacher judgements
about their intelligence are committed to a git repository and cloned onto every dev
machine, in direct violation of a stated non-negotiable — and are then effectively
undeletable, because git history is.

**Fix:** decide in the PRD, not later. Either (a) the reference set is **synthetic prose
written by teachers to exhibit known genuine/surface characteristics** — which is
tractable, removes the entire data-protection problem, and is arguably *better* ground
truth because the label is by construction rather than by inference (see 🟠 S7); or (b)
real work is used, and the PRD specifies a staging-only, DPA-covered, never-committed,
access-logged corpus with a defined retention and deletion path, plus explicit parental
consent for secondary use. Add this to §19 as an Architect decision. Do not let it be
discovered by an engineer at Slice 2.

---

# 🟠 SERIOUS — fix before this is built

## 🟠 S1 — No trigger policy for the engine. §5's cost row inherits a target instead of estimating a number, which `COST-DISCIPLINE.md` says is the definition of not-done.

**Where:** §5 metrics row 6; §8.1 item 1; FR-UE-1.

Nowhere does the document say **when** the engine runs: on every submission at turn-in
time, on demand when a teacher opens the report screen, nightly in batch, or on a
teacher's explicit request. That single unstated decision spans roughly two orders of
magnitude of cost and load. FR-UE-1 says only "Given a supported submission ... the
service produces a suggestion."

§5 row 6 says the cost target is "Inherits the existing `<$2/student/year, all-in`
target." That is not an estimate, it is a deferral. `COST-DISCIPLINE.md` is explicit:
**"If a feature's cost per student is unknown, it isn't done."** `TEAM-OS.md` §4's
Definition of Done requires the cost per student per year to be *stated*.

Order-of-magnitude arithmetic the PRD should have done and did not:

| | Report-card comment (today) | Understanding suggestion |
|---|---|---|
| Input | `teacher_notes`, ~100 words | full student prose (300–800 words) + rubric + gradebook context |
| Calls/student/year | ~2 per subject × ~8 subjects ≈ 16 | if on every prose submission: 3–5 per subject per term × 8 × 3 ≈ **70–120** |
| Batchable? | yes (`ai_batch_runs` exists, 50% off) | **unstated** |
| Cacheable prefix? | yes | prompt only; the submission is unique per call, so caching does not help the dominant term |

That is roughly **5–8× the call volume at 5–10× the input size** versus the feature that
is currently spending the $2 budget. Even on Haiku with the Batch API this is plausibly
$0.10–$0.50/student/year *for the core engine alone*, before the WhatsApp conversational
turns (each of which is its own model call — see S12), the payments-reasoning calls, the
eval judge runs, and retries. It may well fit under $2. It may well not. **The PRD does
not know, and does not say it does not know.** Against the Advanced tier's
$1.67/student/month ($20/student/year) that is the difference between 5% and 30% COGS.

**Fix:** add a P0 FR stating the trigger policy explicitly (recommendation: **on-demand,
teacher-initiated, cached per submission, never automatic on turn-in** — it removes the
unbounded-cost vector and matches the "one internal service" shape). Then do the
arithmetic in §5: assumed tokens in/out, assumed calls per student per year per surface,
Haiku vs Sonnet, batch vs sync, with the resulting $/student/year and the sensitivity to
the trigger policy. State the number even if it is a range. A cost row that inherits a
target is a dodge.

## 🟠 S2 — FR-UE-3 makes FR-WA-1's class-level summary architecturally impossible. Two P0 requirements contradict each other.

FR-UE-3 (P0): "The engine **never names or references any student other than the one whose
submission is being reasoned about.**"

FR-WA-1 / §7.2 / §8.1 item 5 (P0): a teacher can ask WhatsApp "for an understanding-engine
summary of **a class** or a student," produced by **the same shared service** (FR-UE-4:
"called identically by every surface — no surface embeds its own copy of the reasoning").

A class summary is by definition multi-student. Either (a) it is a deterministic rollup
of N already-approved single-student records — in which case say so, and note that it
therefore requires N approvals to exist before it can answer anything, which will usually
be false in practice; or (b) it is a new model call reasoning across N submissions — in
which case FR-UE-3 is violated by construction, the shared service needs a second task
and a second prompt and a second eval axis set (none scoped), and one WhatsApp message
from a teacher's phone costs 30× a single-student call with **no rate limit specified on
any surface**.

**Real world:** a teacher on the way to a parents' evening fires six class-summary
queries. Each spins up 30 model calls over 30 children's prose. At 60 teachers on report
week that is an unbounded spend triggered by a text message, and — under reading (b) —
one prompt containing 30 named children's work, which is precisely the blast radius
FR-UE-3 exists to prevent.

**Fix:** pick one. If class summaries are in scope, they need their own FR, their own
prompt, their own eval axes, their own cost line and a hard per-user rate limit. If not,
delete "a class or" from §7.2, §8.1 item 5 and FR-WA-1.

## 🟠 S3 — Any staff member can approve a payments action that unlocks a student's access. There is no Bursar role.

`memberships.role` is `check (role in ('owner','admin','staff','guardian'))`. The
state-machine trigger's `draft → approved` block accepts any `approved_by` that is an
active `owner`/`admin`/`staff` of the school.

§6, §7.3 and FR-PAY-5 all assign the payments approval to "the Bursar/admin." **There is
no Bursar role in the schema**, and if the payments domain reuses the `ai_content`
contract verbatim (which FR-CORE-1 demands), then a Grade 4 teacher can approve a
financial action that changes a family's access to the school. Conversely, if the Bursar
is modelled as `admin`, the PRD has not said so and has not considered that `admin` also
grants management of invites, staff records and roles.

This inherits a wider, already-accepted gap the PRD does not mention: gradebook and
attendance RLS are both `is_school_staff`, and the gradebook migration flags it —
*"scoped to ANY staff member at the school, not 'only this class's teachers' — no
teacher ↔ class teaching-assignment table exists yet."* Acceptable for a mark. Not
acceptable for a financial approval.

**Fix:** decide in the PRD whether payments approval requires `admin`, or whether a real
`bursar` role is added. If the former, the generalised trigger (C5) needs a per-table
approver-role allowlist. State it as a P0 FR.

## 🟠 S4 — FR-LTI-4 is a P0 spike gating three other P0s, and §15 sells a commercial tier that §18 rates Medium-High likely to be unbuildable.

FR-LTI-1/2/3 are P0. FR-LTI-4 is "P0 (spike), blocks FR-LTI-1" and is explicitly "not
specified here as a requirement of this build." §18's risk register rates the underlying
unknown **"Medium–High (unknown until spiked) / High impact — could make the Add-on
tier's viability depend on per-host-LMS work not scoped here."**

Meanwhile §15 states the **Add-on tier** — "surfaces 1 (LTI embed) and 2 (WhatsApp
delegate), embedded into a school's existing LMS/stack" — as an established commercial
option, and §4's business goals present it as "a possible wedge into schools not ready
for a full migration."

You cannot have a P0 that "blocks MVP ship" whose precondition is a spike the risk
register says is more likely than not to come back badly, and simultaneously present the
commercial tier built on it as a shape the Architect can reason about. §17 then sizes
Slice 5 at "5–7 days" as though the spike resolved favourably.

**On the substance of the spike itself, which the document under-states:** a generic LTI
1.3 launch carries identity and context claims. It does **not** carry submission content.
Retrieving a student's submitted work requires either LTI Assignment & Grades Service
(explicitly Scope OUT, §8.3, and AGS carries scores, not submission text), Deep Linking,
the host LMS's own REST API with separate OAuth credentials and per-host quirks, or LTI
Proctoring/Submission Review services with patchy support. The honest expected answer to
FR-LTI-4 is "yes, this requires per-host-LMS API work not scoped here" — which deletes
the Add-on tier's data source. The PRD treats this as an open question; it is closer to a
known negative.

**Fix:** demote FR-LTI-1/2/3 out of the MVP entirely until the spike resolves. Run the
spike as a standalone one-to-two-day task **before** this PRD is sequenced at all. Remove
the Add-on tier from §15 or mark it "contingent on FR-LTI-4," in §15's own text, not only
in §18's risk table. And compare it honestly against `ADR-003`'s already-planned Google
Classroom sync (Phase 4), which reaches the same schools through a path already in v1.00
scope — see 🟡 W5.

## 🟠 S5 — "gradebook mark/**rubric** context" asserts a data source that does not exist, and it is not named as a prerequisite.

§7.1, §8.1 item 1 and FR-UE-1 all require the engine to reason over the submission "plus
its gradebook mark/**rubric** context." There is no rubric anywhere in the schema.
`assignments` has `title`, `instructions`, `kind`, `points_possible`, `due_at`,
`learning_tags jsonb` (explicitly "unused today"). `submissions` has `score` and
`grade_label` (free text: "Free-text `grade_label` for v1.00; a school-configured
controlled list is a later refinement"). There is no criteria table, no descriptor, no
level, no skill/topic taxonomy.

This matters twice over. First, the PRD names exactly one blocking prerequisite
(LMS-lite); rubrics are a second, unnamed one. Second, §7.2's "how is my class doing **on
a topic**" and §13's `actionability` axis ("re-teach X before assuming mastery") both
require a topic/skill dimension that does not exist and that `learning_tags` is only
*reserved* for.

**Fix:** either drop "rubric" and "topic" from every requirement and eval axis and scope
the engine to submission text + score + `points_possible`, or add rubric/skill-tag
representation as a named, sized prerequisite alongside submission content.

## 🟠 S6 — §13's Tier 1 "fabrication-proxy" check is not a deterministic check. The precedent already shows why.

§13 item 2 requires, as a **deterministic, zero-cost, hard gate**: "any specific claim in
the suggestion (a quote, a described error, a cited phrase) that **cannot be located in
the actual submission text** fails outright, the same spirit as the report-card harness's
`fabricatedNumbers()` check but applied to prose citations instead of digits."

`fabricatedNumbers()` works because digits are exact-matchable tokens with a closed
vocabulary. Prose claims are not. "The student confused mitosis with meiosis" is a
correct, valuable, *diagnostic* observation that will appear nowhere verbatim in the
submission — that is what makes it diagnosis rather than quotation. A literal-locatability
gate rejects almost all genuinely useful output; a fuzzy one has no defined threshold and
is an unsolved natural-language-inference problem, not a "zero-cost" check.

**The precedent already bit them on a far easier version of this.**
`lib/ai/evals/results/README.md`: *"the deterministic name-presence check's
exact-substring fragility (a spelling variant like 'Kimberley' for 'Kimberly' failed it
outright) — now tolerates a single-character edit."* If exact-substring matching a
**name** needed relaxing, exact-substring matching a **claim** is not a gate, it is a
random number generator.

**Fix:** split it. Tier 1 keeps only what is genuinely deterministic: schema validity,
confidence in range, no other student named (FR-UE-3), no refusal markers, **and — the
one real fabrication check available — every literal quoted span (text inside quotation
marks) must appear verbatim in the submission.** Move "is this claim supported by the
text" to Tier 2 as a judge axis with the submission text supplied as context, and say so.

## 🟠 S7 — §13's eval design has three methodological errors that the cited precedent would have prevented.

**(a) `diagnostic_agreement` is routed through the LLM judge. It is a string comparison.**
§13 item 3 places `diagnostic_agreement` — "does the AI's genuine/surface call **match the
human label**" — under "**Tier 2 — LLM-as-judge, Sonnet**," and §5's metrics table
confirms: "Tier 2 LLM-judge score vs. human-labeled reference set." Comparing the model's
verdict to a stored label is `a === b`. Putting it behind a Sonnet call injects judge
variance and cost into the *one axis with a real right answer*, and — worse — requires
showing the judge the human label, which then anchors its scoring of the other three
axes. This is structurally the same class of bug as the judge-context bug the README
documents (4/21 → 7/21 with **zero prompt changes**, a 75% relative swing, from the judge
simply not being shown `subject`/`student_name`). The PRD cites that history and does not
learn from it.

**(b) No majority-class baseline, and 20–30 examples is too few for three classes.** With
three labels and ~25 examples, a model that always answers `genuine_understanding` may
score 60%+ and look calibrated. The PRD proposes no baseline, no class-balance
requirement, and no minimum per class. The report-card harness ran 21 examples for a
single generation task with no class structure; a three-way classification needs
materially more, and the PRD's "~20–30" is the report-card number carried across without
reasoning about why.

**(c) The rubric-relative-vs-absolute lesson is not applied.** The single largest jump in
the entire calibration history was a **rubric** fix, not a prompt fix: 52% → 95.2%, by
grading `specificity` **relative to how much concrete material the notes actually
contain**. The direct analogue here is unavoidable: `evidential_grounding` and
`calibration_honesty` must be graded relative to how much evidence a given submission
actually affords — a three-sentence answer genuinely supports almost no confident
diagnosis, and an absolute bar will fail correct, appropriately-hedged output. §13 lists
the axes and never states the relative framing. The PRD mentions "one rubric fix" in
passing and extracts no lesson from it.

**And the harder question the PRD assumes away.** §13 opens with: *"Whether a student
genuinely understood something **has a real answer a human teacher can label**."* That
claim is doing enormous work and is not defended. A teacher labelling a submission is
recording an **inference**, informed by knowing the child, the class, what was taught
last week, and what that child said out loud on Tuesday — none of which the model
receives. The label is therefore not ground truth; it is a second opinion formed from a
strictly richer evidence base. Two teachers with the same context will disagree; two
teachers with different context will disagree more. The PRD deserves real credit for
proposing an inter-rater check — that is the right instinct, and it is more rigour than
the report-card harness ever had — but it then declines to take a position: "if two real
teachers disagree with each other often, that is itself the single most important finding
this eval could produce." **What is "often"? What happens then?** §19 item 9 lists the
labelling logistics as an open question and never asks the one that matters.

**Fix:** (a) move `diagnostic_agreement` to Tier 1 as a deterministic comparison and keep
the human label out of the judge's context entirely; (b) set a minimum corpus size with a
stated per-class floor and a majority-class baseline that the model must beat by a stated
margin; (c) write the relative-not-absolute framing into every 1–5 axis; (d) **set a kill
criterion now**: e.g. "if Cohen's κ between two independent teacher labellers is below
0.6 on the first 30 items, the diagnostic framing is not measurable and this feature
stops." A number decided before you see the data is worth ten times a number decided
after. Give the labellers the same evidence the model gets, or the comparison is not
fair. And consider constructed-prose ground truth (see C8's fix) — a teacher *writing* a
submission designed to exhibit surface pattern-matching produces a label that is true by
construction, sidesteps the data-protection problem entirely, and is the only form of
"ground truth" here that actually deserves the name.

## 🟠 S8 — Rejecting Pattern B wholesale throws away the one thing from it that this feature most needs: deterministic entity resolution.

FR-CORE-2's rejection of Pattern B is **correct on its stated grounds** — persistence
across asynchronous surfaces is a real requirement and the transient `AskResult` shape
does not provide it. I checked `web/lib/attendance/assistant.ts`,
`web/app/(app)/attendance/ask-state.ts` and `web/app/(app)/attendance/actions.ts`; the
PRD's characterisation is accurate.

But the attendance assistant's **most valuable** design property is not its state
handling, it is this, from the file header:

> "matchStudentByName: matches a raw, model-echoed name fragment against the REAL
> enrolled roster — **the model never picks which student it means**, this does, and it
> never guesses between multiple candidates either (that becomes a disambiguation choice
> the human resolves). ... a wrong guess here would be a wrong fact on a specific child's
> record, so 'which real student' is never left to a language model's own judgment, even
> when it was given the real roster as context."

That is exactly, precisely the risk on a conversational WhatsApp surface where a teacher
types "how's Thabo doing?" into a school with four Thabos. FR-WA-1 says only that the
query "resolves to a school + teacher identity, then calls the shared service." Nothing
in §9.3 requires the *student* to be resolved deterministically against the real roster,
requires refusal-on-ambiguity, or forbids the model from choosing. An engineer building
from §9 will let the LLM pick.

**Real world:** a teacher receives, and acts on, a diagnostic about the wrong child.
Under Pattern A that judgement is then persisted, approved, and can reach a parent —
which is materially worse than the transient attendance case the discipline was invented
for.

**Fix:** add a P0 FR: **entity resolution (which student, which class, which assignment)
is deterministic, matched against the caller's authorised roster, never performed by the
model; multiple candidates produce a disambiguation prompt, never a guess; zero candidates
produce an explicit "not found," never a nearest match.** Cite `matchStudentByName` as the
pattern. Reframe FR-CORE-2 from "Pattern B rejected" to "Pattern B's persistence model
rejected, Pattern B's entity-resolution discipline **adopted**."

## 🟠 S9 — §10 row 6 calls this "a new, sensitive category of data about a child's cognition," then §10 row 1 proposes exactly the same access control as everything else.

§10 row 6 is right, and it is the best paragraph in the document. But nothing follows
from it. If the understanding record inherits the gradebook/attendance pattern, its read
policy will be `is_school_staff(school_id)` — and both of those migrations flag the
consequence explicitly: *"scoped to ANY staff member at the school, not 'only this class's
teachers' — no teacher ↔ class teaching-assignment table exists yet."*

So in a 900-student school, **every** member of staff can read **every** child's
AI-generated cognitive diagnostic. For a mark, that gap was consciously accepted. For
"this child appears to be pattern-matching rather than understanding," it is a different
conversation with a Head, and a different answer in a security questionnaire.

Separately, the PRD never states whether **guardians** get a read policy on the
understanding-record table at all. §6's persona table says parents consume "already-approved,
already-published understanding summaries." So the answer is presumably yes — but that is
a decision about whether a machine-drafted, human-approved claim that a child does not
genuinely understand something should be a thing a parent can pull up on a phone. The PRD
treats it as the same risk class as a warm report comment. It is not. §12's guidance —
"must read as reassuring, not alarming" — is copy direction standing in for a policy.

**Fix:** state the access model explicitly per table and per role in §11: who reads
drafts, who reads approved, whether guardians read at all, and whether this domain
warrants tightening beyond `is_school_staff` (recommendation: yes — restrict to the
approving teacher and admins until a teacher↔class table exists). If guardians do read
it, say what a parent actually sees and get that in front of a real Head before building.

## 🟠 S10 — §11 says "its own table(s)" and stops. The schema conventions that make isolation actually work are never stated.

§11 item 3's entire data-architecture requirement is that the domain gets its own tables.
Everything that makes a table in *this* schema safe is missing:

- **The composite `(id, school_id)` FK discipline.** Every tenant-scoped table here
  carries `constraint x_id_school_uq unique (id, school_id)` and cites parents as
  `foreign key (student_id, school_id) references public.students (id, school_id)`. The
  initial schema's header says why: it makes it *"impossible, at the database level, to
  link a student in School A to a guardian row"* in School B. An engineer building from
  §11 alone will write `student_id uuid references students(id)` plus a separate
  `school_id`, and a School-A row will be able to cite a School-B student.
- **`enable` AND `force` row level security.** Every table does both. Not mentioned.
- **Explicit grants and `revoke all ... from anon`.** Every table does this, and there are
  **two dedicated migrations** (`20260720170000_reclose_anon_table_grants.sql`,
  `20260720173000_reclose_supabase_admin_default_privileges.sql`) documenting a **real,
  confirmed incident** where `anon` ended up with `TRUNCATE`/`ALL` on `ai_content`. Not
  mentioned.
- **`select public.check_rls_coverage();` at the end of the migration.** Every
  table-adding migration does this. Not mentioned.
- **Policies in the same migration as the table**, never a follow-up (the gradebook
  migration states this as "RLS rule #1"). Not mentioned.
- **Soft deletes.** §10 row 5 says "new tables get soft deletes" — but the `ai_content`
  guardian read policy shows *why* it is load-bearing: without `deleted_at is null` in
  the policy, a school that soft-deletes a published comment believing they retracted it
  has not actually hidden it from the parent. The equivalent trap applies here and is not
  called out.

**Fix:** §11 should enumerate these as explicit requirements, or reference a
`.claude/skills/rls-policy-pattern` that does. "It gets RLS" is not a specification an
engineer can build correctly from six months from now.

## 🟠 S11 — Nothing in the document survives 8am on report day.

- **Sync vs. batch is never decided.** `ai_batch_runs` and the Batch API path already
  exist (50% cost reduction, and the load protection). §17 Slice 2 says "understanding-engine
  core service + prompt + wiring" with no mention of batch. An engineer builds it
  synchronously, in a server action, like `generateReport`.
- **Then:** 60 teachers × 30 students on report morning = ~1,800 concurrent Haiku calls
  against one Anthropic org rate limit. 429s. §12 requires an "error" state; §9 requires
  no retry policy, no backoff, no queue, no per-school concurrency cap.
- **`generateReport` is already synchronous** and throws a bare `Error` on failure. The
  understanding engine adds a second, slower, larger-input call to the same screen. Bad
  school wifi plus a 20-second generation is a 504 from Vercel and a teacher who does not
  know whether it worked.
- **No idempotency on retry for the understanding domain.** `ai_generations` and
  `ai_content` got idempotency keys precisely because a lost response causes a duplicate
  write (`20260721100000_ai_log_idempotency_keys.sql`). A new table will need the same and
  the PRD does not say so.
- **No rate limit on any surface.** WhatsApp especially: an inbound message is an
  unauthenticated-until-resolved HTTP request from the public internet that triggers model
  calls. That is a denial-of-wallet vector with no stated control.

**Fix:** add a P0 FR choosing batch-by-default with an on-demand override; specify retry
policy, per-school concurrency limits, and per-identity rate limits on WhatsApp; require
an idempotency key on every generation write in the new domains.

## 🟠 S12 — WhatsApp has real per-message costs and a hard 24-hour session window. Neither appears anywhere in the document.

§8.3 correctly scopes to Utility-category templates. But the document never mentions:

- **Meta charges per conversation/message.** This is a direct COGS line per parent per
  year that has nothing to do with AI tokens, and §5's cost row — which only tracks AI
  cost via `ai_generations` — will not capture it at all. For a product whose entire cost
  discipline is expressed as $/student/year, omitting a per-message platform fee on a
  surface designed for 500 parents per school is a real gap. (I have not verified current
  ZA utility-conversation rates; the point is the PRD does not cite them either.)
- **The 24-hour customer-service window.** Free-form replies to a user-initiated message
  are only permitted inside a rolling 24-hour window; outside it, only pre-approved
  templates. §12's "WhatsApp (teacher): full (suggestion delivered as a template message,
  with a path to the approval action if still a draft)" implicitly assumes an
  asynchronous reply hours or days later — which is exactly what §9.5 argues the surface
  is *for* ("WhatsApp hours or days after an event"). That reply may be outside the window
  and will require a pre-approved template with fixed variable slots — which is a hard
  constraint on the conversational UX §7.2 defers to `product-designer`, and it is not
  written down anywhere for them to design against.
- **Delivery failure handling.** Undelivered, blocked-by-user, template-rejected,
  number-no-longer-on-WhatsApp. §12's WhatsApp error states cover "query not understood"
  and "no supported submission" — not "we could not deliver this."

**Fix:** add a cost line and the platform-fee assumption to §5; add the 24-hour window
and template-variable constraints to §12 as design constraints; add delivery-failure to
the required states.

## 🟠 S13 — This is three products. The PRD glues them together with a shared service, not with shared complexity reduction.

`CLAUDE.md`: "We are one person. Every new dependency is a debt." `TEAM-OS.md`: "Small,
shippable increments. Something usable must ship every single week."

§17 is honest about size — 6–8 weeks minimum, excluding the spike, the eval calibration,
Meta verification and Peach onboarding. But it under-states the real cost in three ways:

1. **Slices 5, 6 and 7 are not increments of one thing.** They are three independent
   products: an LTI 1.3 tool provider, a WhatsApp conversational bot, and a payments
   webhook reconciliation system with an AI reasoning layer. Each would strain a small
   team on its own. The only thing they share is a call into the same service and the same
   approval-gate table shape — real, but thin. Nothing about building the LTI embed makes
   the WhatsApp bot cheaper.
2. **Build cost is stated; maintenance cost is not.** Each surface is a permanent contract
   with a third party that breaks on someone else's schedule: Meta deprecates Graph API
   versions and reclassifies template categories; host LMSes change LTI behaviour and
   certification; Peach changes webhook schemas. That is three permanent on-call surfaces
   for one non-traditional solo engineer, on top of the record spine. §17 has no
   maintenance row.
3. **`ltijs` + MongoDB.** §11 and §19 item 5 flag it honestly. Worth being blunter: adding
   a second datastore to a Postgres-only stack, for LTI session state, maintained by an
   unverified community plugin, in a system whose entire security story is "isolation is
   enforced by Postgres RLS," is a bad trade at any price. If the Postgres plugin is not
   trustworthy, the correct answer is **do not build the LTI surface**, not "accept a
   second datastore."

Against `PROGRAM.md`'s own cut list — *"6. LMS-lite + Classroom sync → v1.1"* when behind
— this document proposes 6–8 weeks on unvalidated work built **on top of** an item already
first in line to be cut, before 6 November code-complete and a January 2027 launch.

**Fix:** split into three specs. Ship **Slices 1–4 only** (understanding-engine core,
native web, instrumentation, evals) as one coherent, self-contained feature that delivers
the ADR-008 differentiator's first real data source and can be validated with a real
teacher. Hold LTI, WhatsApp and Payments as three separate PRDs, each sequenced on its own
evidence, each with its own review. That is what "small, shippable increments" means here.

---

# 🟡 WARNING — will hurt within a year

## 🟡 W1 — §8.6 does not exist. It is cited five times, and it carries the non-negotiable #7 argument.

§8 contains 8.1, 8.2, 8.3, 8.4. There is no §8.5 and no §8.6. §8.6 is referenced at lines
121, 253, 436 (FR-PAY-1's acceptance criterion), 466 (**§10's entire non-negotiable #7
compliance argument**) and 800 (the risk register's mitigation). The "honest about which
part of this is actually AI" argument — one of the document's three stated business goals
— is a dangling pointer five times over. Restore the section or rewrite every citation.

## 🟡 W2 — Systematic cross-reference drift from the v0.2 restructure. The document's own §1 says "no new facts added"; the renumbering was not carried through.

- **§12 cited as the architecture section** at lines 53, 133, 240, 286, 292, 302, 353, 391.
  §12 is *UX / design requirements*; architecture is **§11**. §8.4's "See §12" points a
  reader looking for the LMS-lite prerequisite at the UX section.
- **§16 cited as the commercial section** at lines 118, 142, 173. §16 is *Rollout*;
  commercial is **§15**.
- **Line 240 has both errors in one sentence:** "§15's UX requirements and §12's
  architecture requirements" — precisely inverted.
- **§1 cites "§10 Effort."** There is no Effort section anywhere in the document.

Individually trivial. Collectively they mean the document was restructured without being
re-read, which is the same failure mode that produced C1.

## 🟡 W3 — ADR-009 is not an empty stub. Writing a new one collides with decisions already load-bearing in shipped migrations.

§1 and §19 item 1 treat `ADR-009` as free space this PRD proposes scope for. But
`ADR-009` is cited **13 times** in `20260727120000_gradebook.sql` and
`20260727140000_attendance.sql` as an already-locked decision about the gradebook /
LMS-lite schema — including "ADR-009's already-locked LMS-lite schema," "the grade lives
here (ADR-009)," and "Per ADR-009's accepted v1.00 gap." `ADR-010` (2 refs) and `ADR-011`
(7 refs, including "the ADR-011 hardening requirement") are likewise cited by shipped
code. **None of them exist in `/home/user/escolent/DECISIONS.md`**, which ends at
`## ADR-009 — <next decision goes here>`.

`DECISIONS.md` is stale relative to the code, and the PRD read the file rather than the
repository. If the Architect writes a new ADR-009 about understanding-tracking, the
repository will contain two mutually contradictory ADR-009s, one of which is referenced
from migration comments that will outlive everyone's memory of this. Reconcile
`DECISIONS.md` against the code first; number the new ADR **012** or later.

## 🟡 W4 — §14's rollup becomes a full table scan, and the PRD declares that an engineering detail.

§14 requires "a rollup (a view or scheduled aggregate) computing approve/edit/reject
percentage grouped by `(surface, suggestion_type, week)`," then adds "(The exact
query/view is an engineering decision, not specified here.)"

`ai_generations` has indexes on `school_id` and `prompt_id` only — **no index on
`created_at`**, and no partitioning (contrast `audit_events`, which is monthly-partitioned
with twelve pre-created partitions). A weekly rollup grouped by time is a sequential scan
by construction. At 3,000 schools × 600 students × even 30 calls/student/year that is
~54M rows/year and grows monotonically, because nothing ages out.

The PRD's §14 explicitly frames this rollup as the artifact non-negotiable #4 exists for —
and then declines to specify the one property (time-partitioning / indexing) that
determines whether it still runs in year three. State it: partition or index on
`(school_id, created_at)`, and define a retention/aggregation policy for raw rows.

## 🟡 W5 — Google Classroom is asserted as an LTI host without qualification, and the Add-on wedge may already be served by an integration that is already in v1.00 scope.

§20's glossary lists LTI 1.3 as launching "from inside a host LMS (Canvas, Moodle,
**Google Classroom**, etc.)." Google Classroom's LTI support is via its add-ons framework,
which has its own lifecycle and — critically — has historically been gated to paid
Workspace for Education editions rather than the free tier most schools use. A document
that correctly instructs itself "never invent facts about the education market" should not
assert this unqualified. Verify it in the FR-LTI-4 spike.

More substantively: `ADR-003` ("absorb before replacing") and `PRD.md` item 10 already put
**Google Classroom sync** in v1.00 scope, at `PROGRAM.md` Phase 4. For a school on Google
Classroom, that path delivers assignment and submission data into Escolent's own tables —
which is a *better* input for the understanding engine than an LTI launch, because it
persists. The PRD never compares the LTI surface against the sync integration it is
already committed to building. §8's rejected-alternatives discipline is applied rigorously
to Pattern A vs Pattern B and not at all here.

## 🟡 W6 — The `expected_body` race guard exists only in §12 (UX), with no FR ID and no priority. It will not be built.

§12's "Approval-gate UI requirement (all surfaces)" requires the report-card pattern's
`expected_body` re-check "per FR-CORE-1." But FR-CORE-1's contract enumerates four
properties and the race guard is **not one of them** — and it is not part of the trigger
at all. It is application-level, in `report/actions.ts`, which explains exactly why it
exists: *"two staff viewing the same draft race: A opens the page (sees body X), B edits
it to Y, A clicks Approve — A would approve Y while believing they approved X, and the
state-machine trigger can't catch this because the edit happened before approval, on a row
that was still legitimately `draft`."*

Engineering builds from §9. A P0-less UX bullet cross-referencing an FR that does not
contain it will be missed. Two teachers editing the same understanding suggestion during a
report cycle — a scenario the deputy-head persona guarantees — silently approves the wrong
verdict about a named child.

**Fix:** promote it to **FR-CORE-5, P0**, with the `.eq('status','draft')` count-check as
a stated second guard, and specify what "expected body" means for a structured
(non-text) suggestion and for a payments action's parameter set.

## 🟡 W7 — §8.3 cites the *"Deep finance & accounting"* OUT line and skips the one that actually applies.

`PRD.md` §5's OUT list contains **"❌ Payment processing and fee collection rails (v1.5)"**.
This PRD builds a Peach Payments webhook receiver driving account-access changes. The
document cites only the "Deep finance & accounting" line and never engages with the
payment-rails line, which is closer to the mark. Whether "we receive webhooks and never
touch funds" clears "payment processing and fee collection rails" is a genuine question
the Architect should answer — and it is adjacent to §19 item 7's real legal question about
regulated-party status. Cite the line that applies, then argue.

## 🟡 W8 — §17's estimates are build-only, and Slice 3 is open-ended in a way that swallows the schedule.

Slice 3 ("eval calibration") is "3–5+ days, open-ended" and explicitly requires **real
teacher labelling time from a pilot school that does not exist** (§16 step 2, §19 item 9).
That is not a 3–5 day engineering slice; it is a dependency on a commercial relationship,
sitting in the critical path of a P0 quality gate, in a table of engineering estimates.
Move it out of the slice table and into the prerequisites list next to LMS-lite, so it is
visible as the gating item it actually is.

## 🟡 W9 — Four places where "flagged for the Architect" substitutes for a position the document should take.

The document's willingness to flag rather than invent is genuinely its best quality, and
most of §19 is well-judged. These four are not:

- **§19 item 3 (no school has validated any of this).** Flagged prominently and honestly —
  and then the document proceeds to write 928 lines, seven functional-requirement tables,
  a slice plan and a commercial section anyway. If the validation gap is real (it is), the
  `product-manager`'s recommendation should be *"do not scope this until three interviews
  exist,"* stated as a recommendation, not as a caveat wrapped around a full spec. The
  document's own §18 rates this High/certain with the note "the exact failure mode
  `product-manager` exists to prevent."
- **§19 item 8 (auto-apply for clean payments).** Correctly identified as a real tradeoff.
  But the PRD *does* take a position (approval always required) and then disowns it as
  "the task's own framing." Own it: recommend, with reasoning.
- **FR-WA-5** — see C3. "This requirement states the guarantee, not the flow" is not
  applicable to an authentication mechanism.
- **FR-LTI-4** — see S4. The spike's likely answer is knowable enough to take a position on.

---

# 🔵 NOTE

- **`reviews/`, `worklog/` and `research/` do not exist in the repository.** `INDEX.md`
  and `TEAM-OS.md` §2 both specify all three. This review creates `reviews/`. The absence
  of `research/` is the material one: §19 item 3's validation gap is not a scheduling
  problem, it is that the folder the company calls "the company's proprietary moat" is
  empty. `school-interview.md` at the repo root appears to be a template rather than a
  conversation record.
- **`DECISIONS.md` is stale** — see W3. ADR-009/010/011 are referenced by shipped
  migrations and absent from the file. Worth an hour to reconcile before any new ADR is
  written; it is currently possible for an agent to read `DECISIONS.md` and conclude a
  locked decision was never made. That is exactly what happened in this PRD.
- **`INDEX.md` points at `docs/PRD.md`, `docs/DECISIONS.md`, `docs/RISKS.md`,
  `docs/ARCHITECTURE.md`**; the first three are at the repository root and
  `docs/ARCHITECTURE.md` does not exist at all. Minor, but every agent reads `INDEX.md`
  to find things.

---

# What I could not break (so you can judge whether this review was real)

I tried to falsify each of these and failed — they are correct:

- **`generateReport`'s only content input is `teacher_notes`.** Verified line-by-line in
  `web/app/(app)/students/[studentId]/report/actions.ts` lines 87–99. The PRD's §2/§3
  premise about the *report writer* is exactly right, even though its premise about the
  *schema* is not. `student_name` and `subject` are server-derived and never taken from
  the form, and the enrolment lookup proves the student/class pairing — better than the
  PRD gives it credit for.
- **The eval calibration history is reported accurately.** Run 1 at 2/21 (9.5%) against a
  0.8 placeholder; four prompt rounds plus a rubric fix; 0.85 locked against three stable
  runs at 95.2%/100%/95.2%. All confirmed against `lib/ai/evals/results/README.md` and
  `run.ts`'s `DEFAULT_THRESHOLD`.
- **The fixed-Sonnet-judge rationale is quoted correctly** from `lib/ai/evals/judge.ts`,
  including the permanent-fixture extension of 2026-07-27.
- **`judgePassed`'s split-criterion shape is described correctly** (strict individual gate
  on `groundedness`; average ≥4 with a floor of ≥3 on the other three), and the PRD's
  proposal to mirror that shape for `diagnostic_agreement` vs. the other axes is the right
  structural instinct — the errors are in the mechanics (S7), not the shape.
- **Pattern B is characterised accurately.** `AskResult` is genuinely transient, genuinely
  discriminated, and genuinely has no persisted draft row or approver record. The rejection
  reasoning is sound as far as it goes (S8 is that it does not go far enough).
- **The four legal transitions and the three trigger guarantees are stated correctly**, as
  is "unforgeable even against `service_role`" — with the important qualification in C7
  that this holds for rows already at `approved`/`published`, not for the `draft →
  approved` edge, where the caller supplies `approved_by` and the trigger validates only
  school membership and role.
- **§14's claim that neither `ai_content` nor `ai_generations` carries a `surface` column
  today is correct**, and `ai_content.content_type` does already play the
  `suggestion_type` role. Confirmed against `20260718120000_initial_schema.sql`.
- **§8.2's MCQ exclusion is genuinely good judgement**, correctly reasoned from
  non-negotiable #7 rather than from convenience, and the handwritten/code/symbolic-math
  exclusions are each justified with a real, distinct error mode. This is the strongest
  section in the document and should survive the rewrite unchanged.
- **§13's opening observation** — that report-card quality has no external ground truth
  while understanding has a claimed one, and that an LLM judge alone would "confidently
  agree with itself while being wrong" — is the single sharpest insight in the document.
  My criticism in S7 is that it identifies the right problem and then under-specifies the
  response, not that it is wrong.
- **`PROGRAM.md` has no phase slot for any of this**, and Phase 4 does list LMS-lite. §17's
  claim is accurate.
- **The `PROGRAM.md` pricing conflict is real and correctly identified** (§15): Core (free)
  / Standard $1 / Advanced $1.67 / Payments 1%-of-tuition, locked 2026-07-24, with
  "Advanced adds the understanding-tracking layer (ADR-008's named differentiator)" — this
  PRD's Add-on / Full-School-OS framing genuinely does not map onto it, and flagging rather
  than inventing was the correct call.

---

# Recommendation

**Do not hand this to `product-designer` or `fullstack-ai-engineer` as-is.** It will
produce a design and a schema built on a false premise (C1), with no working isolation
mechanism on two of three surfaces (C2), an unauthenticated messaging surface (C3), a
student-facing leak of AI cognitive judgement (C4), a hand-rolled re-implementation of the
one trigger that stands between the AI gateway and a parent (C5), and a payments flow that
double-applies on a webhook retry (C6c).

**What I would do instead, in order:**

1. **Fix C1 first.** Re-verify every factual claim against the repository. The document's
   evidentiary standing does not survive one false "grep confirms it."
2. **Split the document into four.** (a) Understanding-engine core + native web + evals —
   the only part with a coherent, self-contained argument and a real ADR-008 justification.
   (b) LTI. (c) WhatsApp. (d) Payments. Each gets its own spec, its own review, its own
   sequencing decision.
3. **Do not sequence (b), (c) or (d) at all** until FR-LTI-4's spike returns, Meta and
   Peach onboarding have started, and — the one that actually matters — `research/` has at
   least three entries. §19 item 3 is not a caveat; it is the finding.
4. **Before (a) is designed:** resolve the reference-set data-protection question (C8), set
   the inter-rater kill criterion (S7), decide the trigger policy and state the
   $/student/year (S1), and specify the generalised state-machine contract including
   watched columns (C5).

The core idea — give ADR-008's differentiator a real data source, gate it exactly the way
report cards are gated, and be honest about what the model can and cannot reason over — is
right, and §8.2 and §13's opening are genuinely good work. **The three surfaces bolted onto
it are three separate companies' worth of integration risk, attached to an unvalidated
feature, on a solo founder's calendar, eight weeks before a code-complete date.** Ship the
core. Hold the surfaces.
