# PRD — Escolent

> **Status:** v2.0 — written from research and founder judgement, **NOT yet from
> customers.** Not final until real school conversations are logged in `research/`
> (currently empty — zero entries, checked directly for this revision). Every
> assumption below is marked ⚠️. Kill or confirm each one with a real school before
> treating it as fact.
>
> **Owner:** the technical co-founder · **Maintained by:** `product-manager` ·
> **Last updated:** 6 August 2026
>
> **Purpose:** this document's job is to inform product design and engineering
> decisions for the founding team. It is not sales material and not investor
> material. It must still be readable, end to end, by every co-founder — technical
> or not. Where a term needs explaining the first time it's used, it's explained
> inline; every such term is also collected in §17, the glossary. If a sentence
> needs a computer-science degree to parse, that's a bug in this document, not a
> fact about the reader.
>
> **v1.1 → v2.0 (this revision) — why it changed, stated plainly:** the Architect
> reviewed v1.1 and rejected it: *"it needs to be a full, comprehensive, and all
> encompassing PRD... please follow the best standards to build a full, effective
> PRD, that will perfectly assist the product design process and the software
> development process too."* This reverses the brevity instruction the previous two
> revisions were built under. v1.1 was a well-written one-page company anchor; it
> was not a document a `product-designer` or `fullstack-ai-engineer` could actually
> design or build against without going elsewhere for almost everything. v2.0
> restructures the document into the sections a real startup PRD has — problem,
> goals/KPIs, personas with jobs-to-be-done, user journeys, deep functional
> requirements per subsystem, non-functional requirements, technical architecture,
> UX principles, pricing, rollout, risks, open decisions, a glossary, and an
> appendix — and substantially expands the functional-requirements section in
> particular, which was previously a one-line-per-feature scope table. No fact
> changed relative to v1.1 except where a fact was checked more precisely this pass
> (see §8's per-module build-status notes, which are more granular than v1.1's
> single "record spine = Built" row). Named individuals remain out, per the
> previous revision's instruction, which stands. This document deliberately does
> **not** duplicate the FR-ID/acceptance-criteria apparatus, exact schema DDL, or
> line-by-line testing methodology that lives in `specs/2026-W03-full-mvp-prd.md`
> — see §1's "Doc type" row and §18 for exactly why, and where to go for that
> level of detail.
>
> **v1.0 → v1.1 (carried forward):** removed named individuals in favour of
> role-based language, and cut repeated explanations in favour of one clear
> statement plus cross-references. No facts changed.
>
> **v0.9 → v1.0 (carried forward):** the original version covered only the "record
> spine" (student records, attendance, gradebook, report cards, admissions, fees,
> migration). That revision added a second wave of designed-but-mostly-unbuilt work
> — an "understanding engine," LTI, WhatsApp, and payments — stated honestly: what's
> real, what's still a guess, and what's blocked on someone else (Meta, a technical
> spike, a design project that hasn't started).

---

## 1. Document control

| Field | Value |
|---|---|
| **Title** | PRD — Escolent (company-level product requirements document) |
| **Status** | v2.0 — structural expansion at the Architect's explicit direction; see the revision note above |
| **Doc type** | **The company-level PRD — the anchor document.** Sits *alongside*, not beneath, `specs/2026-W03-full-mvp-prd.md`, which is the engineering-grade blueprint for the understanding-engine/LTI/WhatsApp/Payments work specifically (exact schema DDL, FR-ID-by-FR-ID acceptance criteria, the full eval/testing methodology, the four-round `staff-reviewer` history). This document specifies the *same ground* — problem, users, functional behaviour, architecture, sequencing — at PRD altitude: real, specific, technical, but in prose and judgement calls rather than a second copy of requirement IDs that could silently drift out of sync with the engineering spec. Where a reader needs the next level of depth, this document points to the specs document by section number rather than re-deriving it. |
| **Owner** | the technical co-founder — final decision authority per `CLAUDE.md` |
| **Author / maintainer** | `product-manager` |
| **Date written** | Week 0 (mid-July 2026), v1.0 · revised 6 August 2026 (v1.1) · restructured and substantially expanded 6 August 2026 (v2.0) |
| **Reviewers / stakeholders** | The Architect (decides) → `product-designer` (flow/UI, next, for whatever scope the Architect greenlights) → `fullstack-ai-engineer` (builds) → `staff-reviewer` (attacks — security, data integrity, scale, failure modes) → the Architect (ships or fixes). This is `TEAM-OS.md` §2's handoff chain, applied to whatever this document scopes. |
| **Related docs** | `CLAUDE.md` (the constitution — non-negotiables, personas, the promise, the stack); `docs/DATA-MODEL.md` (the record spine's schema explainer — §10 of this document summarizes it, this is the full version); `specs/2026-W03-full-mvp-prd.md` (engineering-grade detail for the understanding engine, LTI, WhatsApp, and Payments — §18); `TEAM-OS.md` (Definition of Done, data-protection rules, the team's operating rhythm); `PROGRAM.md` (the phased build plan, pricing lock, growth model, phase status); `DECISIONS.md` (every architecture/product ADR); `RISKS.md` (the standing risk register, reviewed every phase-end); `COST-DISCIPLINE.md` (why AI cost per student is a hard constraint, not a nice-to-have); `INDEX.md` (where everything in the company lives). |
| **Purpose, restated** | Inform product design and engineering decisions for a solo-founder-plus-agents team building toward a January 2027 school-year launch. Not sales collateral. Not an investor deck. A working document the whole team designs and builds against. |

---

## 2. Executive summary / TL;DR

Independent and international schools run their entire operation across eight to
twelve disconnected pieces of software — a school-management system, a separate
finance tool, a separate learning platform, a separate admissions tool, a separate
parent app, separate payments, sometimes separate wellbeing and timetabling tools
too. None of them talk to each other. A mark a teacher enters in one system gets
re-typed into another to appear on a report card, then re-typed again for an
official return, and the parent's app shows something different from all three.
**The pain is not "too many logins" — it's typing the same thing more than once,**
and the hours that costs every teacher, every term, twice a year.

**Escolent's promise:** *"You will never type the same thing twice."* One login,
one system, your existing mess brought in for free in days rather than months, and
every downstream document — report card, parent app, official return — fed from
the same single entry, automatically.

**The near-term bet:** the record spine — student/guardian/staff records, classes,
enrolment, attendance, gradebook, and AI-drafted report-card comments always gated
by a human — removes the re-typing, and this core is real, working software today,
not a roadmap slide. The rest of what a school will eventually get in one login is
further along on the calendar than that core: admissions has the underlying schema
but no dedicated application/decision workflow yet; a parent portal and fee
tracking are designed but **not yet built**; Google Classroom sync has real
plumbing reserved in the schema but no live integration yet (`PROGRAM.md` Phase 4,
12–30 Oct 2026, is when the rest is scheduled). See §8's per-module status table
for exactly which pieces are shipped as of this writing and which are still ahead.

**The long-run bet, why the company is worth building rather than just being a
cheaper school-management system:** a record system that also understands, over
time, what each individual student actually understands — not just what mark they
got — becomes more valuable to a school the longer it's used, because it
accumulates insight no rival product has. This is Escolent's stated long-run
differentiator (`DECISIONS.md` ADR-008). As of this writing it is **designed, not
built** — the first small, real version of it is scoped in §8.9 and specified in
full engineering depth in `specs/2026-W03-full-mvp-prd.md`.

**What this document is honest about, on purpose, because the culture here treats
honesty as a feature, not decoration:** no school has yet confirmed report writing
is the #1 pain (§3). LTI — the mechanism that would let the understanding engine
live inside a school's *existing* learning platform instead of asking them to move
coursework to Escolent — depends on a technical assumption the team's own working
expectation is that it **fails** (§8.10, §10.4). Payments — a parent's fee payment
automatically unlocking something in Escolent — is not a small integration; there
is **no invoicing, billing, or ledger system anywhere in this codebase today**, a
fact independently re-confirmed for this revision (§8.12, §10.4). Neither of these
is a footnote. Both gate real, multi-week pieces of scope, and both are why §14
recommends against committing engineering time to them before their prerequisites
clear.

**Beachhead:** fee-paying independent, private, and international schools
(200–2,000 students, English-medium), starting in South Africa and, in parallel,
Francophone Africa (`DECISIONS.md` ADR-004/ADR-007). **Target: live in schools for
the January 2027 academic year** (`PROGRAM.md`).

---

## 3. Problem & context

### 3.1 The problem, in plain terms

A fee-paying independent or international school runs on eight to twelve separate
pieces of software: a school-management system, a separate finance system, a
separate learning platform, a separate curriculum tool, a separate admissions tool,
a separate parent app, separate payments, separate wellbeing tracking, separate
timetabling.

**None of them talk to each other.** A mark a teacher enters in one place gets
re-typed into another system to appear on a report card, then re-typed again for an
official return, and the parent's app shows something different from all three.

The pain is not "too many logins." The pain is **typing the same thing more than
once**, and the hours that eats, week after week.

Concretely, as the team currently understands it:
- Report writing eats evenings and weekends, twice a term, for every teacher.
- The Deputy Head personally chases dozens of teachers for comments, then
  reformats them by hand into a single document.
- The Bursar cannot say, off the top of her head, what the school's total software
  bill actually is.
- Leaving the current system is so painful that schools stay with tools they
  openly dislike, for years, because switching feels riskier than staying.

**⚠️ ASSUMPTION, not yet confirmed:** report writing is the #1 felt pain. This
needs to be checked against real schools (§16, item 1). If it turns out to be fee
collection or admissions instead, this document — starting with §4's goals and
§8's functional priorities — changes.

### 3.2 Market and competitive context

The team's current understanding of the market, stated with the confidence level
it actually deserves (see `DECISIONS.md` ADR-004/ADR-006 for the reasoning behind
the numbers, not just the figures):

- **~15,075 international schools globally, ~7.7M students, ~$69.3bn in fee
  income** — the segment `DECISIONS.md` ADR-004 names as the beachhead:
  fee-paying, independent, private, and international schools, outside the US.
- **No dominant, purpose-built "school OS" exists for this exact segment.**
  PowerSchool and similar large incumbents are built for US public-school
  districts, with a different buyer, a different sales motion (a district
  procurement process measured in months to years, not weeks), and different
  regulatory obligations. Google Classroom and Moodle are free, entrenched, and
  structurally can't be beaten on price for the LMS piece alone — `DECISIONS.md`
  ADR-003's answer is to sync with them rather than compete for authoring share.
  There is, as far as the team currently knows, no single competitor that owns
  the *record* (SIS + gradebook + attendance + report cards + fees) for this
  specific buyer persona globally. **⚠️ This is the team's current read of the
  competitive landscape, not the output of a formal competitive audit against
  named competitors — worth stating plainly rather than implying more rigour than
  exists.**
- **The buyer persona repeats globally.** The Deputy Head, Bursar, and Head who
  make this decision in Johannesburg are structurally the same people who make it
  in Dubai, Lagos, or Manila — same incentives, same pain, same buying cycle.
  This is the thesis underneath treating "South African independent schools" as a
  beachhead rather than a ceiling (`DECISIONS.md` ADR-004, ADR-006).
- **Why now, in the team's own words:** two things changed that make "stop the
  re-typing" newly buildable at low cost — capable, cheap LLMs make it possible to
  actually read and reconcile a school's messy existing spreadsheets/PDFs/
  photographed paper registers automatically (the Migration Agent, §8.1), and the
  same capability makes AI-drafted, teacher-approved report comments genuinely
  useful rather than a gimmick (§8.6). Neither of these was practically buildable
  at this cost and speed even two years earlier.

### 3.3 Why the market context section is short, on purpose

This section states what the team currently believes and where that belief comes
from — founder judgement and public market sizing, not customer interviews. It is
short because the honest version of "what does the market context look like" is
short until `research/` has real entries. Padding it with invented competitor
names or invented survey numbers would make the document look more rigorous than
it is, which is the opposite of this company's stated values (`CLAUDE.md`: "never
invent facts about the education market").

---

## 4. Goals & success metrics

### 4.1 Business goals

1. **Prove the migration thesis.** If a real school's real mess cannot be migrated
   into a working system in under 72 hours by mid-September, the company's central
   bet is wrong and the plan needs to stop and rethink, not push through (§13, "the
   bet, stated so it can be proven wrong").
2. **Land the first paying school before the January 2027 buying window closes.**
   Concrete target: 3 schools migrated by mid-September, 1 paying school by
   December, 5 committed for the January 2027 school year (`PROGRAM.md`).
3. **Give `DECISIONS.md` ADR-008's named long-run differentiator — the
   "understanding engine" — its first real, shippable, teacher-facing version**,
   without betting real engineering weeks on the three surfaces (LTI, WhatsApp,
   Payments) that remain unvalidated and, in LTI's case, are expected to fail
   their own technical premise (§8.9–§8.12, §14).
4. **Keep AI cost per student per year under $2, all-in** (`COST-DISCIPLINE.md`) —
   the product's own AI spend must never threaten the unit economics the pricing
   in §12 depends on.

### 4.2 Product / usage KPIs

| What's being checked | What "success" looks like | Status as of this writing |
|---|---|---|
| Migration | A real school's real mess becomes a working system in under 72 hours, with a clear, itemised report of what needed fixing. | Migration Agent tables and review UI exist and have been run against synthetic schools; not yet proven against a real school's real mess (§8.1). |
| Report writing | Drops from roughly 14 hours to under 2 hours for a full teaching load, measured before and after with a real school. | Not yet measured with a real school. ⚠️ The 14-hour baseline is founder judgement, not a measured figure. |
| Attendance | A full class register takes under 10 seconds on a phone. | Built; not yet timed against a real teacher on a real phone in a real classroom. |
| Double entry | A mark is typed once, and shows up correctly in the gradebook, the report card, the parent app, and any official return — automatically. | True today for gradebook → report card. Parent app and official returns don't exist yet to test the rest of the chain (§8.7, §8.13). |
| AI cost | Under $2 per student per year, all-in, across every AI feature in production. | Report-card generation alone is estimated at a small fraction of this budget once the eval-calibrated prompt is in production use; no full-product figure exists yet because most AI features aren't in production use. |
| Trust | Zero cases of one school seeing another school's data. Zero cases of AI-written content about a child reaching a parent without a teacher approving it first. | Both are architectural guarantees (RLS, the `ai_content` approval-gate trigger), independently verified by a 1,814-line automated test suite that runs on every deploy (§9.1). Zero incidents to date — there is no production traffic yet to test against. |
| Commercial | 3 schools migrated by mid-September 2026, 1 paying school by December 2026, 5 committed for January 2027. | 0 against every number, as of this writing (`PROGRAM.md`'s scoreboard). |
| Understanding engine (once built) | No pass/fail accuracy number exists yet — it has to be calibrated against real, human-labelled examples first, per the eval methodology in `specs/2026-W03-full-mvp-prd.md` §15. | Not built. Anyone quoting a specific accuracy number today is guessing. |

### 4.3 What "done" means for any single feature (not just this document's scope)

Per `TEAM-OS.md` §4's Definition of Done, nothing in this document is "done" when
built — it's done when: a spec exists that states what's OUT; a design exists with
all four UI states (empty, loading, error, full); code has tests on every path
touching a grade, mark, or record; every new table holding student data has an RLS
policy; every AI call goes through the gateway, is logged, and its cost per
student per year is stated; `staff-reviewer` has attacked it and every 🔴 and 🟠
finding is fixed; it's deployed and the Architect has used it as a real user
would; the Architect can explain how it works with Claude closed; and any decision
worth remembering is in `DECISIONS.md`. This document is upstream of all of that —
it doesn't itself satisfy the Definition of Done for anything; it's the spec that
lets `product-designer` and `fullstack-ai-engineer` start.

---

## 5. Non-goals / explicit scope-out

Stated publicly, on the record, so nobody — including the team itself — quietly
drifts into building it without a decision. This section is deliberately the most
important one in the document; every line below is a real decision, not an
oversight.

### 5.1 v1.00's explicit OUT list (from `CLAUDE.md`)

- **Full learning-platform content authoring.** Escolent syncs with Google
  Classroom and similar tools rather than trying to replace them (`DECISIONS.md`
  ADR-003). Not now.
- **A full timetabling engine.** Painful to leave out, genuinely useful — too big
  to build alongside everything else in v1.00.
- **Adaptive learning.** The full version of the "understanding engine" bet
  (§13) — tracking mastery over time, adapting content to a student's demonstrated
  level — is designed at the level of intent (`DECISIONS.md` ADR-008) but explicitly
  not v1.00 scope. What v1.00 attempts is a single, small, scoped slice of it
  (§8.9).
- **An AI tutor that talks directly to students.** Everything AI-generated about a
  child goes through a teacher first, always (non-negotiable #2, §9.5). Escolent is
  not building a chatbot for kids.
- **Deep finance, accounting, HR, or payroll.** Escolent tracks fees; it is not a
  finance department in a box.
- **A wellbeing or safeguarding module.** Real, important, and explicitly not this
  company's job yet.
- **Actually processing payments (taking money).** Escolent tracks who's paid; it
  does not move money. See §8.12 for why the *payments feature* — an entirely
  different, unbuilt system from fee *tracking* — is further out than it might
  sound.
- **Higher education, and anything built specifically for US school districts.**
  Different buyers, different procurement cycles, different regulatory regimes —
  not the beachhead (`DECISIONS.md` ADR-004).
- **i18n / non-English UI and prompts.** A real, currently-unbuilt gap, confirmed
  by direct code read (`PROGRAM.md`'s "Known gaps" audit, 2026-07-24): no UI
  string or AI-prompt template anywhere in the codebase is externalized or
  parameterized by language. This directly blocks the Francophone Africa
  beachhead (`DECISIONS.md` ADR-007) until it's built. Not yet scheduled in any
  phase.

### 5.2 The three "designed but not committed" directions — LTI, WhatsApp, Payments

These are real, seriously-designed ideas — full engineering-grade specs exist for
all three in `specs/2026-W03-full-mvp-prd.md` §11.2–§11.4 — but **none of them is
committed work, and none should be described to a prospect as available.** §8.10–
§8.12 give the functional detail and the honest technical state of each; §14
states why the team recommends holding all three until their prerequisites clear.

### 5.3 Scope explicitly out of the understanding-engine slice itself, even once built

Even the near-term, buildable slice of the understanding engine (§8.9) does not:
talk to a student directly (teacher and parent only, always mediated); reason
about any submission type other than open-ended written prose (no multiple-choice,
no handwritten/scanned work, no code, no images); use a rubric or skill-tag
dimension (none exists in the schema yet — building one is its own, separately-
sized, not-yet-started piece of work); or build the rest of a self-serve student
coursework portal.

### 5.4 What double-entry problem this document does *not* claim to solve, honestly

The one-sentence promise is "you will never type the same thing twice." This
document does not claim that promise is fully delivered end-to-end yet — the
chain "mark typed once → gradebook → report card → parent app → official
compliance return" only has its first two links built today (§4.2's "double
entry" row). The parent app and compliance-return links are real, scoped, and
not yet built (§8.7, §8.8).

---

## 6. Users & personas

**Beachhead, restated with precision:** fee-paying independent, private, and
international schools (IB, Cambridge, IEB, Pearson curricula, and comparable
national-independent equivalents), roughly 200–2,000 students, English-medium,
outside the US initially, and — in parallel, not sequentially — Francophone
Africa (`DECISIONS.md` ADR-007). Physical and online schools both.

Six roles matter. Escolent is designed for #1, sold to #2 and #3, must survive
#4, must win #5, and gets amplified by #6. **No named individuals appear anywhere
in this document** — every persona below is a role, not a person, deliberately
(carried forward from the previous revision, per instruction).

### 6.1 Deputy Head / Director of Studies — the champion

**Who they are:** owns report cycles, timetables, exam entries. The person most
likely to advocate for Escolent internally, because the pain lands hardest on
them.

**Job to be done, in their own words (hypothesis, ⚠️ unvalidated):** *"I need
every teacher's report comments in one document, on time, without personally
chasing thirty people through email — and I need to trust that what's on the
report matches what's actually in the gradebook."*

**What they do today, without Escolent (as best the team currently understands
it, ⚠️ unconfirmed):** chase teachers individually for comments via email or a
shared spreadsheet; manually copy-paste comments into a report template; manually
cross-check marks against a separate gradebook system; manually reformat for
consistency of tone and length before the Head signs off. This is the felt pain
that motivates §3's problem statement, and it is the specific workflow that needs
confirming with a real Deputy Head before this document's report-writing
framing is treated as fact (§16, item 1).

### 6.2 Bursar / Business Manager — the economic buyer

**Who they are:** cares about total cost, audit, risk. Not about AI, and not
persuadable by an AI pitch — persuadable by a total-cost-of-ownership argument and
a clean audit trail.

**Job to be done (⚠️ unvalidated):** *"I need to know exactly what this school
spends on software, in one number, and I need fee collection and who's-paid-what
to be trustworthy without me personally reconciling three systems."*

**What they do today, without Escolent (⚠️ unconfirmed):** reconcile fee payments
against a separate finance/accounting system by hand; cannot easily produce a
single, all-in software cost figure because it's spread across eight to twelve
separate vendor invoices; has no single source of truth for who owes what.

### 6.3 Head — signs the contract

**Who they are:** cares about teacher burnout and parent satisfaction, and about
not being the school whose data leaked.

**Job to be done (⚠️ unvalidated):** *"I need to know this won't make my teachers'
lives harder, won't embarrass the school with parents, and won't put a child's
data at risk."*

**What they do today, without Escolent:** relies on the Deputy Head and IT Manager
to vet new software; ultimately signs based on trust in those two roles' sign-off,
not a personal evaluation of the product.

### 6.4 IT Manager — the blocker

**Who they are:** can kill the deal on security grounds alone, regardless of how
much every other persona likes the product.

**Job to be done (⚠️ unvalidated):** *"I need a straight, technical answer to
where our data lives, who can see it, what happens if you're breached, and
whether we can leave and take our data with us — and I need that answer before I
let this near a child's record."*

**What Escolent gives them, concretely, to answer that job (§9.1, §10.2):**
Postgres via Supabase, EU region; Row-Level Security enforcing tenant isolation at
the database layer, not in application code; a documented, tested breach/incident
process (`TEAM-OS.md` §8); a contractual, technical export path (a school can take
its data and leave); no training of AI models on customer data, ever, stated as a
sales advantage, not a footnote.

### 6.5 Teacher — the persona most likely to quietly kill the product

**Who they are:** hates new software — not out of stubbornness, but because every
piece of software a school has ever bought a teacher has meant more typing, more
logins, more admin, on top of an already full day. A teacher asked to adopt one
more tool doesn't file a complaint. They quietly stop using it, or use it as
little as possible, and that's the end of the rollout — no meeting, just silence.

**Job to be done (⚠️ unvalidated, this is the single most important hypothesis in
this document):** *"I need to know by report time whether a student actually
understood the material or just got lucky, and right now I'm reconstructing that
judgement from memory, at night, under time pressure, across 150 students —
Escolent needs to make that easier without adding one more step to my evening."*

**What they do today, without Escolent (⚠️ unconfirmed, and see §16):**
report-writing season is the sharpest version of the pain — dozens of comments,
written from memory, at night, after everything else is done. If Escolent adds
one more step to that evening, it has already failed with teachers, no matter how
good the underlying idea is. **This has not been checked with a real teacher.**
§15 puts the direct question to the team's own co-founder who is also a working
teacher; their honest answer matters more than any number, table, or estimate in
this document.

### 6.6 Parent — the loudest amplifier

**Who they are:** hundreds per school, on a phone, mostly on a mediocre
connection, and the persona most likely to actually talk about the product to
other parents — for better or worse.

**Job to be done (⚠️ unvalidated):** *"I want to know how my child is doing, when
fees are due, and whether they were at school today — on my phone, without
learning a new interface every time a different department at the school sends me
something."*

**What they do today, without Escolent (⚠️ unconfirmed):** juggle a separate app
or portal per function — one for attendance notifications, one for fee payment, one
for report cards emailed as PDFs, one for general school communication. No single
place to look.

---

## 7. Key user journeys / user stories

This section walks through how each major persona actually uses (or would use)
the product, step by step, tying together the functional detail in §8. Journeys
marked **(designed, not yet built)** describe intended behaviour for scope that
doesn't exist in the product yet — read them as the target, not a description of
what a school can do today.

### 7.1 Deputy Head — report-cycle week (mixed: built + designed)

1. Two weeks before reports are due, the Deputy Head opens the gradebook view and
   confirms every class has marks entered for the term (**built** — §8.4).
2. Teachers, working from their own gradebook screens, write free-text notes per
   student and generate an AI-drafted comment from those notes, in their own voice
   and the school's house style (**built** — §8.6).
3. Each teacher reviews, edits if needed, and approves their own drafts — nothing
   reaches the Deputy Head's desk, let alone a parent, without that approval step
   (**built**, architecturally enforced — §9.5).
4. The Deputy Head reviews the approved comments in one place, rather than
   chasing thirty separate documents (**designed, not yet built** — this
   consolidated cross-class report-review view does not exist as a dedicated
   screen today; today a Deputy Head would need to open each student's report
   individually).
5. Once every teacher has approved, reports are compiled and released to parents
   through the parent portal (**designed, not yet built** — §8.7, Phase 4).

### 7.2 Teacher — a normal Tuesday, then a report-writing evening (mixed)

1. Morning: marks the register for each class in under 10 seconds per class, on a
   phone, including for a school with patchy connectivity (**built** — §8.3).
2. During the day: enters marks for a graded assignment into the gradebook
   (**built** — §8.4).
3. Report evening: opens each student's report screen, types free-text notes
   summarising the term, and generates an AI-drafted comment from those notes
   (**built** — §8.6). Reviews it, edits anything that reads wrong, approves it.
   Nothing is sent to a parent at this point — approval publishes the comment
   into the record, ready to be included in the compiled report once released
   (**built**, the approval gate; **designed, not yet built**, the compiled-report
   release step — §8.7).
4. **(Designed, not yet built.)** While writing a comment, the teacher could ask
   to see a short, evidenced judgement drawn from a student's own submitted
   written work — did this student genuinely understand the topic, or
   pattern-match their way through it — with a real quoted sentence as evidence.
   The teacher can accept it, edit it, fold it into their free-text notes, or
   discard it. This is the understanding-engine slice, §8.9, and it does not
   exist in the product today.

### 7.3 Bursar — a normal week (partially built)

1. Reviews which fee invoices are outstanding and which guardians have paid
   (**designed, not yet built** — §8.8, no invoicing/billing schema exists at all
   as of this writing).
2. Cannot yet see a single all-in software-cost figure inside Escolent itself,
   because Escolent's own fee-tracking module isn't built yet — this remains a
   manual, off-product task today.
3. **(Designed, not committed — §8.12.)** In a future state, an ambiguous or
   anomalous payment event (a partial payment, an amount that doesn't match any
   invoice) could be explained in plain language by the payments-reasoning
   feature, with the Bursar approving, editing, or rejecting the proposed account
   action before anything changes. This entire journey is blocked on the
   fee-invoicing schema (§8.12) not existing yet, and is not sequenced in any
   phase.

### 7.4 IT Manager — the sign-off conversation (built, architectural)

1. Asks: "where is our data, who can see it, what if you're breached, and can we
   export everything and leave?" (`PROGRAM.md`'s Phase 5 final gate is literally
   this question, asked out loud, answered with no notes.)
2. Is shown: Postgres via Supabase, EU region; Row-Level Security enforcing
   school-level and family-level isolation at the database layer (§9.1, §10.2);
   an automated, CI-run test suite proving School A genuinely cannot read School
   B's data through any real entry point (§9.1); a documented breach/incident
   process (`TEAM-OS.md` §8); an explicit, contractual data-export path.
3. Decides whether to clear the deal to proceed to the Head's signature.

### 7.5 Parent — checking on their child (designed, not yet built)

1. **(Designed, not yet built — §8.7, Phase 4.)** Opens the parent app on a
   phone. Sees today's attendance status, the latest published (teacher-approved)
   report, and outstanding fees.
2. **(Designed, not committed — §8.12.)** In a future state, could pay a fee and
   have something unlock automatically — this entire capability is blocked on
   both the fee-invoicing schema and the payments-processor integration, neither
   of which exists today.
3. **(Designed, not committed — §8.11.)** In a future state, could ask a question
   over WhatsApp instead of opening the app — blocked on Meta's business
   verification process and a not-yet-built identity-binding mechanism.

### 7.6 Migration — the first 72 hours with a new school (built, unproven on a real school)

1. A school's existing mess — spreadsheets, PDFs, even photographed paper
   registers — is uploaded (**built** — §8.1).
2. Every source row is parsed, matched against existing records where relevant,
   and given an automatic confidence score. Rows that look uncertain — a missing
   required field, an ambiguous match, an unparseable date — are quarantined for
   a human to review rather than silently written into a real student's record
   (**built** — §8.1, §10.2 Area 4).
3. A human reviews the quarantined rows and confirms or corrects each one
   (**built**).
4. Clean rows commit into the real spine tables. The school ends up with a
   populated, working Escolent instance, plus a report of every duplicate,
   missing guardian, and impossible date found in their data — something nobody
   has ever handed them before (**built**, per the current product; **not yet
   proven** against a real school's real mess — the make-or-break test the whole
   company's thesis depends on, §13).

---

## 8. Product scope & functional requirements

This is the deepest functional section in the document, by design — it was the
thinnest part of the previous revision and needed the most real expansion. Each
subsection below covers: what the module actually does, who uses it, how it
behaves, what its real functional requirements are, what data-re-entry problem it
removes (the double-entry test every feature must pass per `CLAUDE.md`), and its
honest build status as of this writing. For engineering-grade detail beyond PRD
altitude — exact schema DDL, FR-ID acceptance criteria, prompt specifics — see
`specs/2026-W03-full-mvp-prd.md` §3 (for what's already built) and §11 (for the
understanding-engine/LTI/WhatsApp/Payments work), referenced by section number
throughout.

### 8.1 Migration Agent

**Status: Built.** The single feature the whole company's strategy depends on
most (§13).

**What it does.** Brings a school's existing record-keeping — Excel spreadsheets,
CSV exports, PDF report cards, photographed paper attendance registers, legacy
system exports — into Escolent, without a school having to manually re-key
anything. Every source row lands first in a staging table (`import_rows`), gets an
automatic confidence score, and is either mapped and ready to commit or
**quarantined** for a human to look at. Nothing from a messy old system writes
directly into a real student's record without passing through this review step. A
separate mapping table (`external_id_map`) remembers "the old system's ID 4821 is
our student X," so re-running an import doesn't create duplicates.

**Who uses it.** The onboarding team (today, the Architect; eventually, whoever
runs pilot onboarding) on the school's behalf, with a school administrator
reviewing quarantined rows.

**How it behaves, in more detail:**
- Ingest formats: Excel, CSV, PDF report cards, photographed paper registers,
  and legacy system exports.
- A mapping engine proposes how a source column maps onto Escolent's schema
  (e.g. "this column is probably `date_of_birth`"), with a confidence flag on
  every uncertain field — nothing is silently guessed past a confidence
  threshold.
- A human review screen surfaces every quarantined row with the reason it was
  held (missing required field, ambiguous match against an existing record, a
  date that doesn't parse, and similar cases).
- **Migrations are fully reversible.** A migration that turns out to be wrong can
  be undone, not just "fixed going forward."
- **The data-problem report.** At the end of a migration, the school receives a
  report of every duplicate, missing guardian, and impossible date found in their
  existing data — something nobody has handed them before. This report is
  intended to be part of the sales motion, not just an internal QA artifact.

**Double-entry eliminated.** The school's entire existing record — which
otherwise would need to be manually re-keyed, field by field, into a new system —
is captured once, automatically, from whatever form it already exists in.

**Explicitly not in scope.** Live, continuous two-way sync with a school's old
system after migration (a migration is a one-time cutover, not an ongoing
integration). OCR quality guarantees beyond what's needed for the photographed-
register case — a genuinely hard, separate OCR-accuracy problem is out of scope
here.

**Cost discipline.** One migration's AI spend is targeted to stay well under $10;
this is treated as a real gate, not an aspiration (`PROGRAM.md` Phase 2's gate
question: "what does one migration cost you in AI spend?").

**Reference:** `docs/DATA-MODEL.md` Area 4; `specs/2026-W03-full-mvp-prd.md` §3.5.

### 8.2 SIS — student, guardian, and staff records

**Status: Built.** The table set every other module hangs off.

**What it does.** One place holding students, guardians, staff, classes, and
enrolment — replacing the separate spreadsheets and systems a school otherwise
maintains these in independently.

**Who uses it.** Every persona touches this indirectly; the Deputy Head, Bursar,
and IT Manager are its most direct administrative users; teachers and parents
consume it (their own class roster, their own child's record) rather than
maintaining it.

**How it behaves, in more detail:**
- A student, guardian, or staff member can exist in Escolent's records before
  ever having a login (e.g. imported from a school's old system, or a guardian
  who never activates an account) — the record and the account are deliberately
  decoupled.
- A guardian-to-student link records the relationship (mother, father, legal
  guardian, and similar), custody status, and a contact priority (who gets
  contacted first). **Only staff can create or edit these links — a guardian can
  never add themselves, or anyone else, as a guardian of a child.** This is a
  deliberate, tight restriction: if this write path were open even slightly, a
  bad actor could link themselves to an arbitrary child and read that child's
  records.
- A class belongs to a school and optionally has a homeroom teacher; an
  enrolment records which student is in which class and for how long — an open
  end date means "currently enrolled."
- The only legitimate way a brand-new person is attached to an *existing* school
  is via an admin-created invite (an email plus a role plus a random token) —
  sign-up code looks the token up and grants exactly the role the invite
  specified. This closes off any path where a new sign-up could grant itself
  access to a school it wasn't invited into.
- One person can hold more than one relationship to Escolent at once — a teacher
  at School A who also has a child enrolled as a parent at School B — because
  identity is modelled as a join table (`memberships`) rather than a single
  `school_id`/`role` pair on the account.

**Double-entry eliminated.** A student's name, date of birth, guardian contact
details, and enrolment status are entered once and read by every downstream
module — attendance, gradebook, report cards, the parent portal, and any future
compliance return — rather than re-typed per system.

**Reference:** `docs/DATA-MODEL.md` Area 1; `specs/2026-W03-full-mvp-prd.md` §3.2.

### 8.3 Attendance

**Status: Built.**

**What it does.** A full class register, marked in under 10 seconds on a phone —
the single most frequent, highest-friction interaction a teacher has with any
school system, and the one most likely to get quietly abandoned if it's slow.

**Who uses it.** Teachers, daily, per class. The Deputy Head and Head consume
aggregate attendance data; parents will eventually see their own child's
attendance in the parent portal (§8.7, not yet built).

**How it behaves, in more detail:**
- A register is taken per class, per session; marks are recorded per student
  (present, absent, late, and similar states).
- Amendments to an already-submitted register are tracked as their own record
  (an amendment trail), not a silent overwrite — so a change to an attendance
  mark after the fact is visible, not lost.
- An "Ask Escolent" conversational assistant lets a teacher mark attendance by
  typing or speaking free text (e.g. "Thabo and Sarah are absent"). Critically,
  the assistant **never silently guesses which real student a name refers to**:
  it does an exact normalized-name match first, then falls back to a
  token-overlap candidate set, and if more than one student could match, it
  surfaces the ambiguity to the teacher rather than picking one. This
  entity-resolution discipline is treated as important enough that it is reused,
  by name, as a requirement for every new AI-driven feature the team builds
  (§8.9's understanding engine explicitly adopts it).

**Double-entry eliminated.** Attendance is marked once, per class, per day —
rather than in a paper register that later gets re-keyed into a school
management system for official reporting.

**Reference:** `specs/2026-W03-full-mvp-prd.md` §3.3.

### 8.4 Gradebook

**Status: Built** (mark entry). **Not yet built:** any rubric/skill-tag
representation, and the student-facing self-serve submission layer (see §8.9's
scope note and §5.3).

**What it does.** One place to enter marks and assessments — the record every
downstream feature (report cards, and eventually the understanding engine) feeds
from.

**Who uses it.** Teachers enter marks; the Deputy Head consumes aggregate
progress; the understanding engine (§8.9, once built) reads from it.

**How it behaves, in more detail:**
- Organised by term, assignment, and submission. An assignment carries a title,
  instructions, a kind (homework, classwork, project, assessment, and similar),
  a points-possible value, and a due date.
- A submission has a real lifecycle — new, created, turned in, returned,
  reclaimed — plus grading fields (score, a grade label, grading status, who
  graded it, and when).
- **What's genuinely not there yet, stated precisely because this matters for
  §8.9:** a submission has no field for the student's actual written answer
  text — the mark exists, but the prose it was given *for* has nowhere to live.
  There is also no rubric, criteria, descriptor, or skill-taxonomy table
  anywhere in the schema; a reserved-but-unused field exists for this
  eventually, but nothing is built against it. This is a small, specific,
  nameable gap — not an entire missing subsystem — and closing it for one
  narrow case (open-ended written prose) is exactly what §8.9 scopes.
- Concurrent-edit safety: if two teachers try to edit the same mark at the same
  time, the system must not silently let the second write clobber the first
  without either party knowing (`PROGRAM.md` Phase 3's gate question asks this
  directly; the general race-guard pattern this requires is the same one the
  report-card approval flow already uses, §8.6).

**Double-entry eliminated.** A mark is entered once and is what the report card,
and eventually the parent app and any compliance return, reads directly — not
re-typed into a separate report-writing tool.

**Reference:** `specs/2026-W03-full-mvp-prd.md` §3.4, §5, §10.4.

### 8.5 Admissions

**Status: Partially built — a real, worth-stating-precisely correction to how
this was described in the previous revision of this document.** The schema
supports a student existing in an `applicant` enrolment state (one of four
states: applicant, enrolled, withdrawn, alumnus), which is real, working
infrastructure. **What is not built yet is a dedicated admissions workflow** —
application intake, document collection, and a decision (offer/reject/waitlist)
screen — as a feature or set of screens in its own right. As of this writing, no
route or screen in the product is dedicated to admissions specifically.

**What it's meant to do, once built.** Let a school run applications, collect
documents, and record decisions inside Escolent, so an accepted applicant flows
directly into an active enrolment without being re-typed as a "new" student.

**Who would use it.** The Deputy Head or an admissions officer role; the IT
Manager cares about document handling and retention.

**Priority note, stated plainly.** `PROGRAM.md`'s own scope-cut priority order
lists admissions as the *first* thing to slip to v1.1 if the team falls behind
schedule — behind the parent app, billing, and LMS-lite/Classroom sync. This is a
deliberate prioritisation, not an oversight: a school can run its January term on
the record spine, attendance, gradebook, and RLS alone; it cannot run without
those three, but it can run without a built-out admissions workflow for a first
term if it has to.

**Double-entry eliminated, once built.** An applicant's details, once captured
during the application process, become the enrolled student's record directly —
no re-entry at the point of acceptance.

**Reference:** `supabase/migrations/20260718120000_initial_schema.sql` (the
`enrollment_status` check constraint); `PROGRAM.md`'s scope-cut priority order.

### 8.6 AI-drafted report-card generation

**Status: Built** — the flagship AI feature, and the one every other AI-driven
feature in this document is modelled on.

**What it does.** Drafts a report-card comment from whatever free-text notes a
teacher actually typed, in the teacher's own voice and the school's house style.
**A teacher must approve it before it goes anywhere near a parent — always,
architecturally, not as a setting someone could turn off.**

**Who uses it.** Teachers, at report-writing time.

**How it behaves, in more detail:**
- The only content input today is the teacher's own free-text notes — the model
  does not currently read a mark or anything a student actually submitted (this
  gap is exactly what §8.9 exists to close, for one narrow case).
- Generated content is always born as a **draft**. It can only reach
  **approved**, and only then **published** (visible to a parent), by passing
  through approval first, and approval requires a real, currently-active staff
  member's sign-off — never a guardian, and never the AI itself. This state
  machine is enforced by a database trigger, not just an application-level check
  — meaning it holds even against a bug in Escolent's own backend code, because
  the trigger fires on every row change regardless of which connection is
  asking (§9.1, §10.2 Area 3).
- Editing an already-approved comment's body forces it back to draft — an
  approval can't silently survive a later, unreviewed edit.
- A race guard protects against a second person approving content they never
  actually saw: approval fails if the content's body no longer matches what the
  approver was looking at when they clicked approve.
- Every prompt is versioned and stored in the database, not hardcoded — a
  school can override the house-style wording at the same prompt key, and if a
  school's comments start reading oddly, the exact prompt version that produced
  them can always be looked up.
- **Quality is calibrated, not assumed.** An automated evaluation harness runs
  20+ real examples against a two-tier check: a zero-cost deterministic gate
  (word count, a fabricated-number heuristic, refusal markers, student-name
  presence) and a rubric-judge model scoring groundedness, warmth, specificity,
  and tone. The current locked pass threshold is 0.85, reached after four
  rounds of prompt iteration and one rubric fix. **This harness's own real,
  documented history — including a real bug it found (a judge not being shown
  the subject or student name, which swung pass rates 75% relatively) — is the
  methodology every future AI feature in this document (§8.9) is explicitly
  modelled on**, not reinvented from scratch.

**Double-entry eliminated.** A teacher's own notes, typed once, become the report
comment — no separate re-typing into a report template, and (once §8.7 exists) no
separate re-typing to get it in front of a parent.

**Cost.** Estimated well within the $2/student/year all-in AI budget
(`COST-DISCIPLINE.md`); logged per call (model, tokens, cost, latency, and
whether a human corrected the output) via the AI gateway (§10.1).

**Reference:** `specs/2026-W03-full-mvp-prd.md` §3.6, §5.

### 8.7 Parent portal + app

**Status: Designed, not yet built.** Scheduled as a `PROGRAM.md` Phase 4 item
(12–30 October 2026); as of this writing (6 August 2026), no dedicated parent-
facing route or screen exists in the product. This is a real, deliberate
correction relative to how the previous revision of this document described the
record spine as a single "Built" bundle including the parent portal — it wasn't
accurate at that level of granularity, and this revision fixes it.

**What it's meant to do.** One app for messaging, published (teacher-approved)
reports, attendance, and fees — replacing the separate app-per-function a family
otherwise juggles.

**Who would use it.** Parents, primarily on a phone. Built mobile-first, per
`CLAUDE.md` non-negotiable #7 — admin tools can be desktop-first; the people who
matter most here (parents and teachers) cannot be assumed to have a laptop or a
fast connection.

**Functional requirements, at PRD altitude:**
- Read-only, always-already-approved content only. A parent must never be able
  to see a draft or an unapproved AI-generated comment about their own child —
  this is not a UI choice, it needs to be enforced the same way the report-card
  approval gate is enforced today: at the data layer, not the screen layer.
- A guardian must see only their own linked child's records, never another
  family's — even within the same school (the "layer two" isolation described in
  §10.2).
- Messaging between school and parent, and fee status visibility (read-only,
  until §8.12's payments capability, if ever built, changes that).
- Must degrade gracefully on a poor connection — this is not optional polish;
  see §11's offline/bad-connectivity requirement.

**Double-entry eliminated, once built.** A published report, an attendance
record, and a fee status are each entered once by staff and read directly by a
parent — no separate parent-facing re-entry or re-formatting step.

**Reference:** `CLAUDE.md`'s stack section (React Native / Expo for the parent +
teacher apps); `PROGRAM.md` Phase 4.

### 8.8 Fee tracking

**Status: Not built.** Confirmed by a direct, repository-wide search: there is
no invoice, billing, or ledger table or feature anywhere in the codebase as of
this writing (§8.12 restates and grounds this same fact for the *payments*
feature specifically — this row is the tracking-only version of the same gap).

**What it's meant to do.** Show invoices and who's paid and who hasn't —
**tracking only, not payment processing** (see §5.1 and §8.12 for why "tracking"
and "taking money" are two very different, separately-sequenced pieces of work).

**Who would use it.** The Bursar, primarily; parents get read-only visibility via
the parent portal once both exist.

**Functional requirements, at PRD altitude:**
- An invoice belongs to a school and a student/guardian; records what's owed,
  what's been paid, and the balance.
- A Bursar can see, at a glance, which families are current and which are
  outstanding, without manually cross-referencing a separate finance system.
- This module is the schema **prerequisite** for the payments-unlock feature
  described in §8.12 — nothing in §8.12 can be built, sequenced, or estimated
  until this module's invoicing schema exists and has been designed, reviewed,
  and built as its own project (`specs/2026-W03-full-mvp-prd.md` §19,
  Prerequisite #7).

**Double-entry eliminated, once built.** A fee amount, once set by the school
and recorded against a family, is what both the Bursar's view and the parent's
view read directly — no separate reconciliation spreadsheet.

**Reference:** `PROGRAM.md` Phase 4 (Weeks 13–15); `specs/2026-W03-full-mvp-prd.md`
§3.8, §11.4's banner.

### 8.9 LMS-lite: assignments, submissions, and Google Classroom sync

**Status: Partially built.** The underlying assignment/submission tables exist
and are used by the gradebook today (§8.4). **Google Classroom sync itself is
not built** — the schema and UI already reserve a `google_classroom` provenance
label (so a synced assignment can be shown as "From Google Classroom" rather than
"Entered here"), but there is no actual integration: no OAuth connection to a
school's Google Workspace, no API polling or webhook receiving assignment/
submission data from Classroom. This is real, deliberate plumbing for a feature
that doesn't exist yet, not the feature itself, and it's worth being precise
about that distinction.

**What it's meant to do.** Absorb, rather than compete with, the free learning
platforms schools already use (`DECISIONS.md` ADR-003) — a school keeps using
Google Classroom for day-to-day coursework, and Escolent syncs assignments and
submissions in, one-way, so the record spine (gradebook, report cards) stays
populated without a teacher re-entering anything that already exists in
Classroom.

**Who would use it.** Teachers who already run coursework through Google
Classroom; the gradebook consumes the synced data.

**Functional requirements, at PRD altitude, once built:**
- One-way sync (Classroom → Escolent) of assignments and submission metadata —
  not a two-way integration, and not an attempt to replace Classroom's own
  authoring UI.
- Synced data is clearly labelled as such in the UI (provenance is a first-class
  concept throughout this schema, not an afterthought — see §10.2).
- A student-facing self-serve submission portal *inside* Escolent itself is
  explicitly out of scope (§5.3) — Classroom remains where students actually
  submit work; Escolent absorbs the resulting record.

**Double-entry eliminated, once built.** An assignment and its submissions,
already entered once in Google Classroom, populate Escolent's gradebook without
a teacher re-entering them a second time.

**Reference:** `web/lib/gradebook/provenance.ts`; `DECISIONS.md` ADR-003;
`PROGRAM.md` Phase 4.

### 8.10 The understanding engine — the near-term differentiator slice

**Status: Designed, not built.** This is the real, buildable next thing on the
roadmap, and it deliberately does **not** depend on LTI, WhatsApp, or Payments
working out (§8.11–§8.13).

**What it is, in plain terms.** Today, when Escolent's AI drafts a report-card
comment, the only thing it has to go on is whatever free-text notes the teacher
typed (§8.6). It never looks at the mark a student got, or anything the student
actually wrote for an assignment. This slice closes that gap for one specific,
common kind of schoolwork — a student's own written answer to an open-ended
question — so the AI's draft comment can be backed by real evidence ("this
student's answer shows they confused X and Y," with the actual quoted sentence),
not just the teacher's memory.

**Who uses it.** Teachers, while grading or while writing a report.

**How a teacher would actually experience it.** While grading, or while writing a
report, a teacher can ask to see a short, evidenced judgement — did this student
genuinely understand the topic, or pattern-match their way through it — with a
real quote from the student's own work as the evidence. The teacher can accept
it, edit it, or throw it away. It never writes itself into the report without the
teacher saying yes, exactly like every other AI-drafted content in Escolent
today (§8.6, §9.5).

**Functional requirements, at PRD altitude (see `specs/2026-W03-full-mvp-prd.md`
§11.1 for the full FR-ID-level detail):**
- Scope of student work it reasons about: **open-ended, digitally-submitted
  written prose only** — short-answer responses, reflection prompts,
  "explain your reasoning" answers. Explicitly excluded: multiple-choice/
  auto-graded items (a statistical problem, not a language-reasoning one — using
  an LLM here would be exactly the "AI bolted on for no reason" failure mode
  non-negotiable #7 warns against), handwritten/scanned work (a separate OCR
  problem), code, symbolic-math-only work, and images/diagrams.
- No rubric or skill/topic dimension in this first version — that schema doesn't
  exist yet (§8.4), and building it is a separately-sized, not-yet-started piece
  of work.
- Generation is on-demand and teacher-initiated — never automatic on
  submission turn-in — and cached per submission's actual content, so a
  re-request against unchanged work doesn't re-spend a model call, while a
  correction to the submission text is treated as a genuinely new request.
- Output is always a draft suggestion — a genuine-vs-surface-pattern-matching
  judgement, a confidence score, and an evidence citation drawn only from the
  submission text. It is an additional, optional input alongside the teacher's
  own notes for `report_card.comment` — never a replacement, never
  auto-populated, never auto-submitted.
- No fabricated evidence: any literal quoted span in the suggestion must appear
  verbatim in the actual submission text — checked deterministically, not
  trusted.
- The same approval-gate discipline as report cards applies: draft → approved →
  published, human sign-off required, database-enforced.
- An already-approved suggestion must not silently go stale if the underlying
  submission is later corrected — a real requirement this document names
  precisely because it's easy to get half-right (watch a column changing on the
  suggestion's own row; miss the submission's own text changing underneath it).
- Entity resolution (which student, which class, which assignment) is
  deterministic and never left to the model to guess — the same discipline
  already proven in the attendance assistant (§8.3), explicitly reused rather
  than reinvented.

**What it deliberately does not do.** Talk to a student directly — teacher and
parent only, always with a human checking first. Build the rest of a full
learning-platform experience (assignment authoring, a student self-serve
portal). Touch LTI, WhatsApp, or Payments.

**Why this is buildable now, and the other three (§8.11–§8.13) aren't.** It runs
entirely on tables that already exist in the gradebook (§8.4), plus two small,
well-understood schema additions (a submission-content field, and a
"what kind of work is this" discriminator column). It doesn't need a new
external platform, a third party's approval, or a system that doesn't exist yet.

**Double-entry eliminated.** None, directly — this is the one module in this
document whose primary value is not removing re-typing but reducing the mental
burden of *reconstructing a judgement from memory*. It is explicitly evaluated
against `DECISIONS.md` ADR-008's own reasoning (an admin screen with AI bolted on
is not AI-native; a feature that gets structurally better with more student data
over time is) rather than the double-entry test the rest of this document applies.

**⚠️ The important caveat, stated as plainly as everywhere else in this
document:** no school has asked for this either. It's a smaller, cheaper,
faster-to-build bet than LTI/WhatsApp/Payments, and reversible if it turns out to
be wrong — but it is still a bet, not a validated need.

**Rough size:** 14–18 engineering days, roughly three to three-and-a-half weeks
at this team's current pace (`specs/2026-W03-full-mvp-prd.md` §19).

**Reference:** `specs/2026-W03-full-mvp-prd.md` §4–§10, §11.1, §11.5–§11.6, §15,
§19 (Slices 1–4).

### 8.11 LTI — plugging into a school's existing learning platform

**Status: Designed, but genuinely unproven — held, not committed (§14).**

**What it is.** Instead of asking a school to move its coursework into Escolent,
let the understanding engine (§8.10) show up *inside* the learning platform the
school already uses — Canvas, Google Classroom, and similar tools all support a
standard called **LTI** (Learning Tools Interoperability) for exactly this kind
of embedded plug-in. LTI's core mechanism is a **"launch"**: a signed, secure
handoff from the host learning platform into a third-party tool, asserting who
the user is and what role they hold, without the tool needing its own separate
login. Version 1.3 is the current standard.

**Why this is genuinely uncertain, explained technically, not just flagged.** A
standard LTI 1.3 launch reliably carries the launching user's *identity* and
*role* — that part is well-established and not in question. What it does **not**
reliably carry is the actual **content of a student's submission** — the text
the student wrote. Whether a generic LTI launch can be used to retrieve real
submission text from the host platform, or whether that requires bespoke,
per-platform API work (a different integration for Canvas than for Moodle than
for Google Classroom, each with its own auth and data model), has not been
tested. **The engineering team's own honest working assumption, going in, is
that the answer is probably no** — that pulling a student's actual submission
text out of most learning platforms likely needs custom, per-platform work that
has not been scoped or estimated at all. This is not a hedge; it is the stated
expectation in the engineering-grade spec (`specs/2026-W03-full-mvp-prd.md`
§4, §11.2 FR-LTI-4, §20's risk register, §21 item 4), carried forward here
unchanged and, if anything, made more explicit.

**What's required before any of this is real.** A short, time-boxed technical
experiment — engineers call this a **spike**: a scoped, 1–2 day exercise whose
whole job is to answer one specific question honestly before anyone spends real
weeks building on an assumption. Here, the question is: does a generic LTI 1.3
launch actually carry enough to retrieve real submission text, or does it
require host-specific API work? **Until that spike returns a positive answer,
LTI is not a real feature and must not be sold, priced, or promised to a
school.**

**A second, independent technical risk, stated plainly rather than buried:** the
most common open-source Node.js library implementing the LTI 1.3 provider side
(`ltijs`) defaults to using MongoDB for session and registration state — a second
datastore in a system whose entire security story rests on Postgres Row-Level
Security. A community-maintained Postgres-backed plugin exists, but its
maintenance and security posture is unverified. If that plugin proves
untrustworthy at spike time, the honest engineering conclusion is **do not build
the LTI surface at all** — not "accept a second, less-trusted datastore as the
cost of doing business." This is a real, live option, not a fallback nobody
expects to take.

**What it would functionally do, if the spike returns positive and the surface
is ever built (at PRD altitude — see `specs/2026-W03-full-mvp-prd.md` §11.2 for
FR-ID-level detail):**
- A read-only, staff-only launch and display of an already-generated
  understanding-engine suggestion. No grade passback in v1. No student-role
  launch ever reaches an understanding-engine view, under any host-platform role
  mapping — enforced server-side, against Escolent's own registration record,
  never a trusting read of whatever role claim the host platform happens to
  send (host platforms are inconsistent and self-configurable about how they map
  roles to this claim).
- Manual, per-school registration in v1 — no self-serve marketplace listing.

**Rough size, once unblocked:** 5–7 engineering days for the embed itself, on top
of a separately-sized 5–6 day cross-surface identity-resolution slice shared with
WhatsApp (§8.11's and §8.12's identity work overlaps — see
`specs/2026-W03-full-mvp-prd.md` §19, Slice 5).

**Why it's held, not committed.** No school has asked for it. Its own spike's
expected answer is negative. Building it anyway risks weeks of engineering time
against a hypothesis the team itself doesn't currently believe. See §14 for the
full recommendation.

### 8.12 WhatsApp — asking Escolent questions over WhatsApp

**Status: Designed, blocked on a third party's approval process — held, not
committed (§14).**

**What it is.** A teacher asks "how's this student doing?" or a parent asks for
an update, both over WhatsApp, instead of opening a separate app.

**Why this is blocked, and why the blocker is different in kind from LTI's.**
Unlike LTI, the design work here is genuinely complete and the risk is not
technical uncertainty. The blocker is that WhatsApp's owner, Meta, has to verify
Escolent as a legitimate business and approve the specific message templates
that would be used — a step entirely on Meta's own timeline, outside the team's
control. This can't meaningfully start until the team is actually ready to
build, and even then, when it clears is not up to Escolent.

**Functional requirements, at PRD altitude (see
`specs/2026-W03-full-mvp-prd.md` §11.3 for FR-ID-level detail):**
- A teacher's conversational query resolves to a real, session-bound identity,
  and to a single, deterministically-matched student — never a model guess (the
  same entity-resolution discipline as attendance and the understanding engine,
  §8.3/§8.10).
- A teacher-facing suggestion surfaced via WhatsApp still requires approval
  through an authenticated web/app session, reached by a deep link — **a
  WhatsApp reply, of any kind, including a quick-reply button, never itself
  constitutes approval.** If in-channel approval is ever wanted, it needs its
  own spec and its own threat model — not designed here.
- A parent's query can only ever return already-published, already-approved
  content — never a draft, zero exceptions.
- A phone number must be bound to exactly one identity through an explicit
  opt-in flow started from an authenticated web/app session — never established
  or changed from an inbound message. If one phone number could resolve to more
  than one identity (a shared household phone, a guardian who's also staff at a
  different school), the system must refuse and require a normal login rather
  than guess.
- Only Meta's "Utility" template category is used — no marketing or broadcast
  messaging of any kind.
- Class-level or topic-level summaries are explicitly out of scope — only
  single, named-student queries.
- A technical subtlety worth surfacing at PRD altitude because it affects
  design: WhatsApp's "24-hour customer service window" rule means a free-form
  reply is only allowed within 24 hours of a user-initiated message; outside
  that window, only pre-approved templates apply. Given approval always
  requires a deep link into a session rather than an in-channel reply, the
  conversational flow needs to be designed assuming replies will often arrive
  outside that window.
- Meta charges per conversation/message — a real, separate cost line from AI
  token cost, and one whose current rate is not yet verified for this market.

**Rough size, once unblocked:** 5–7 engineering days, on top of the same shared
5–6 day identity-resolution slice as LTI (§8.11).

**Why it's held, not committed.** No school has asked for it, and it carries a
permanent, ongoing maintenance cost — Meta can deprecate API versions or
reclassify template categories on its own schedule, which lands on a solo
founder maintaining an external integration indefinitely. See §14.

### 8.13 Payments — a parent's payment automatically unlocking access

**Status: Blocked — an entire missing system, not a small integration gap. Held,
not committed (§14).**

**What it is.** When a parent pays a fee, something in Escolent unlocks
automatically (for example, exam results), instead of a Bursar manually checking
and flipping a switch.

**Why this is genuinely different from "add a payment button," explained
technically, not just asserted.** A repository-wide, case-insensitive search for
`invoice`, `billing`, and `ledger` across every migration file, every web-app
route, and every library file returns **zero hits.** There is no `invoices`
table. There is no billing table. There is no payment-ledger table. Not a simple
one, not a manual one — genuinely none, anywhere in this codebase, as of this
writing (independently re-confirmed for this revision, matching the same finding
already documented in `specs/2026-W03-full-mvp-prd.md` §3.8 and §11.4's banner).
This is not "the payments feature is coming soon" — it means the fee-tracking
module itself (§8.8), which this feature would sit on top of, does not exist
either. Before the payments-unlock feature can even be scoped in engineering
detail, someone has to design an entire invoicing domain from scratch, as its
own separate project, get it reviewed, and build it. **That project has not
started.** Only once it exists does building "payment unlocks access" on top of
it become possible at all.

**What it would functionally do, once the invoicing schema exists and is
sequenced (at PRD altitude — see `specs/2026-W03-full-mvp-prd.md` §11.4 for
FR-ID-level detail, all of it explicitly written against the not-yet-built
schema):**
- Peach Payments is the sole payments processor scoped for this direction.
  **Escolent never holds or moves funds itself** — it only ever reacts to
  webhook events Peach sends it.
- A webhook receiver verifies Peach's cryptographic signature before parsing
  anything, and deduplicates on Peach's own event ID (webhooks can be delivered
  more than once by design — a naive receiver would otherwise create duplicate
  actions from a single real payment).
- A clean-match case — a payment that maps 1:1 to exactly one open invoice for
  the exact amount owed — is matched **deterministically, with no AI call at
  all.** This is deliberately named as *not* an AI feature: a rules engine
  solves this correctly today, at zero marginal cost and zero hallucination
  risk, and routing it through a model would be exactly the kind of
  "AI bolted on for no reason" pattern non-negotiable #7 warns against.
- An ambiguous or anomalous case — a partial payment against two open invoices,
  an amount that doesn't match any invoice, a payment pattern that deviates from
  a family's own history — is where genuine AI reasoning is designed in: the
  model synthesizes the fee schedule, the family's payment history, and the
  event into a plain-language explanation a Bursar can act on in seconds instead
  of manually reconciling. This is honestly a minority of events, and the
  feature must not be sold as if this were the primary payments feature on the
  strength of the majority deterministic path.
- **Every proposed action — clean-match or ambiguous — always requires human
  approval before anything changes. No auto-apply, even for the "obviously
  clean" case.** This is a deliberate position, not a deferred decision: "clean"
  (matches exactly one invoice for the exact amount) is not the same as "final"
  — a reversal, chargeback, or credit note can arrive within the same hour, and
  the human checkpoint is currently the only thing that catches that before an
  access change ships.
- A snapshot of the facts an action was approved against is re-checked at the
  moment it's actually applied, not just at approval time — if the underlying
  invoice state moved between approval and apply (a reversal arrived in
  between), the apply is refused and the Bursar is told circumstances changed,
  rather than silently applying a decision made against stale facts.
- Approval requires the `owner` or `admin` role — there is currently no
  `bursar`-specific role in the schema; adding one is a real, separately-scoped
  schema change with system-wide security implications, named here rather than
  invented silently.

**A real, open legal question, named rather than assumed away.** Does relaying
Peach's webhook payment data — even though Escolent never holds funds — make
Escolent a regulated payments-facilitation party? Does it clear `CLAUDE.md`'s
own "payment processing and fee collection rails" OUT line? This needs real
legal input before any of this is sequenced, not after.

**Rough size, once unblocked and once the invoicing schema exists:** 6–8
engineering days for the webhook/approval-gate work itself — **on top of an
entirely separate, unsized project to design and build the invoicing schema
first**, which could itself be multiple weeks and has no estimate anywhere in
this document or the engineering spec.

**Why it's held, not committed.** No school has asked for it. It is blocked on
an entire missing subsystem. It carries an unresolved legal question. It
introduces a permanent, external maintenance dependency (Peach can change
webhook schemas on their own schedule). See §14.

### 8.14 What all three held directions actually need before they become real

- **LTI** needs the technical spike to come back positive, and the `ltijs`
  MongoDB question resolved acceptably.
- **WhatsApp** needs Meta's business-verification and template-approval process
  to clear.
- **Payments** needs the entire fee-invoicing domain designed and built first,
  as its own project — which itself needs to be scoped and sequenced before
  Payments can even be estimated.

And underneath all three, one more thing is genuinely missing: real
conversations with real schools. `research/` is still empty. None of these three
directions has been asked for by an actual Deputy Head, teacher, or Bursar.
That's not a footnote — it's the primary reason none of the three is committed
work (§14, §16).

---

## 9. Non-functional requirements

This section pulls directly from `CLAUDE.md`'s non-negotiables and gives each one
real technical substance — the standard the Architect asked for: a technical
co-founder should find usable substance here, not a restatement of the rule.

### 9.1 Security and tenant isolation

**The rule:** every table holding student data is protected by Postgres
**Row-Level Security (RLS)** — a database feature that decides, row by row,
which rows a given database connection is even allowed to see or touch, before
any application code runs a single line. Isolation is enforced by the database
itself, never by application code remembering to filter — because application
code forgets, and the database does not.

**How it actually works, technically:**
- Every row in almost every table carries a `school_id` column.
- A small set of helper functions (checking who is currently signed in, what
  school they belong to, and in what capacity — staff, admin, or guardian)
  answer "does the person asking actually belong to this school, and in what
  role?" by checking a `memberships` join table.
- Every table has a policy — a rule, written once and attached to the table
  itself — that says "you may only see, insert, or change a row if one of those
  helper functions returns true for that row's school." Postgres checks this on
  every single query, automatically. There is no code path that can skip it,
  because the rule is not in application code at all.
- **Layer two** exists for one specific, sensitive case: a parent must see their
  *own* child's records and nobody else's, even though every family at the same
  school shares the same `school_id`. A second helper function checks a link
  table recording exactly which adults are guardians of exactly which children.
- Every table is turned on with RLS **enabled and forced** in the exact same
  statement that creates it — there is no window, not even for the length of one
  migration, where a table exists unprotected. "Forced" matters specifically
  because, by default, Postgres lets a table's owner (including some
  administrative connections) skip RLS; forcing closes that hole too.
- **The one mistake the schema is designed to make impossible is the dangerous
  one.** Forgetting to turn RLS on at all is silent and catastrophic — everything
  works perfectly in every normal test, right up until a stranger or a bug reads
  data that was never meant to leave one school's boundary, with no error
  message at all. Turning RLS on but forgetting a policy is the opposite: safe by
  default (Postgres denies everyone, including the table's own owner), loud, and
  caught immediately in testing. The migration convention here guarantees every
  new table starts in the safe failure mode.
- An automated check runs on every deploy, confirming every table still has RLS
  both enabled and forced, that no policy is accidentally wide open, and that
  the anonymous (not-signed-in) role has zero access anywhere.
- **Behavioural proof, not just structural proof:** a 1,800+ line automated test
  suite, running in CI on every push, signs in as different real users and
  proves School A genuinely cannot read, insert, update, or link to School B's
  data through any real table — and that a guardian genuinely cannot see another
  family's child at the same school. This is the "Hello School" proof `PROGRAM.md`
  named as the non-negotiable gate before any later phase's work was allowed to
  proceed, and it passed.
- **Two additional, independent layers underneath RLS:** composite foreign keys
  (a database rule that a related row must belong to the *same* school as its
  parent, not just exist somewhere) make some cross-tenant links structurally
  impossible to insert at all, not just policy-forbidden. And **soft deletes**
  (marking a row gone with a timestamp rather than physically removing it) mean
  nothing is ever unrecoverably lost, which matters because a wrong or missing
  mark on a child's record is treated as a company-ending mistake.
- **Surfaces with no login at all — a webhook, an LTI launch, a WhatsApp
  message — have no `auth.uid()` (Postgres's notion of "who is signed in") to
  check RLS against in the first place.** RLS alone does not make these surfaces
  safe; each one needs an explicit identity-resolution step before it reads any
  tenant data — either minting a real, scoped session for the resolved person,
  or an explicit, narrowly-scoped, Architect-approved exception that reads the
  tenant key back from a trusted row by its primary key, never from anything
  the inbound request itself claims. This is specified in full technical depth
  in `specs/2026-W03-full-mvp-prd.md` §11.6, for exactly the three surfaces
  (§8.11–§8.13) that need it.

### 9.2 Teacher-in-the-loop (AI safety, non-negotiable #2)

**The rule:** no AI-generated content about a child reaches a parent without a
human approving it first. This is built into how the system works, not a
setting someone could accidentally turn off.

**How it's actually enforced, technically:** content starts as a `draft` and can
only become `published` (visible to a parent) by passing through `approved`
first, with approval requiring a real, currently-active staff member's sign-off.
This is enforced by a **database trigger** — code that runs automatically on
every attempted row change, for every connection, with no exceptions — rather
than an application-level `if` statement. The distinction matters concretely:
Escolent's AI gateway realistically runs as a trusted backend connection that
can legitimately skip RLS checks (a backend job needs broader access than an
individual signed-in user, which is normal). If the only thing enforcing
"AI content starts as draft" were an RLS policy, a bug in that trusted backend
code could bypass it entirely. A trigger fires no matter who's asking — the only
way around it is an explicit, logged database change to turn it off, not an
accident somewhere in application code.

### 9.3 Provider-agnostic AI gateway (non-negotiable #3)

**The rule:** every AI call goes through one internal function,
`ai.run(task, input)`. No file outside that gateway imports an AI provider's SDK
directly. Prompts live in the database, versioned — never hardcoded.

**Why:** switching providers becomes a one-file change rather than a
codebase-wide rewrite, and a logged history of every real call means an
alternative provider can be *tested* against real past work, rather than
switched to on faith. Lock-in is usually caused by fear of the unknown, not by a
contract — the evaluation harness removes the fear by making the comparison
concrete.

### 9.4 Log every AI call (non-negotiable #4)

**The rule:** every single AI call is logged — input, output, which model, how
many tokens, how much it cost, how long it took, and whether a human later had
to correct the result. This is the company's most valuable asset, and the
mechanism by which the $2/student/year cost target is actually tracked rather
than assumed.

**A real, technical nuance worth stating here rather than glossing over:** for
content about a specific child's cognition or performance (like §8.10's
understanding-engine judgements), logging the raw input and output verbatim into
a widely-readable call log would itself become an unintended, wide-open read
path into the most sensitive data in the product — the call log's own read
policy is broader than the content's own access policy needs to be. The
resolved approach for that specific case: log a content hash plus every
cost/performance metric non-negotiable #4 actually needs, while the sensitive
verdict itself lives only on its own, tightly access-controlled table. This
still satisfies what the non-negotiable is actually for (cost, token, latency,
and correction tracking) without making the log itself the widest read path to
the most sensitive content in the system.

### 9.5 Data is never lost; migrations reversible; deletes are soft (non-negotiable #5)

**The rule:** nothing is ever truly deleted, and every change can be undone. A
"delete" hides a record; it doesn't destroy it. Backups are actually tested, not
assumed to work.

**How it's enforced, technically:** almost every table has a `deleted_at`
column instead of physically removing rows — a row disappears from normal
views (which filter it out) but stays recoverable, investigable, and explainable
in an audit. Every RLS policy on a table with soft deletes must itself be
written to respect `deleted_at` — relying on the column existing alone, without
the policy checking it, is not sufficient, and this is written into the schema
conventions every new table must follow. A separate, append-only audit log
(partitioned by month, with three independent locks preventing any update or
delete, ever, even by an administrative connection) records who changed what,
when, with a before/after snapshot — the evidence the company would rely on if
something ever genuinely went wrong. Backups are tested against real
dev/staging environments, not assumed to work; a real backup-restore drill is a
named gate before the product goes live with a real school (`PROGRAM.md` Phase
5's final gate: "restore the database from a backup, actually do it, time it").

### 9.6 Never train on customer data (non-negotiable #6)

**The rule:** Escolent never trains its AI on customer data. Said loudly,
because it's a genuine, differentiated answer to the question every
security-conscious IT Manager asks.

### 9.7 AI-native at the core (non-negotiable #7)

**The rule:** every feature is reasoned from "how does AI make this
fundamentally different?" — never a CRUD screen (a plain create/read/update/
delete admin form) with AI bolted on for the sake of it. If a feature would look
the same without AI, it isn't designed yet.

**Where this document applies the test honestly, in both directions:**
multiple-choice grading (§8.10) and the clean-match payment case (§8.13) are
both explicitly named as places where a deterministic rules engine, not a model
call, is the right tool — the honest failure of this test would be routing
either through an LLM anyway because AI is the company's story. The
understanding engine (§8.10) and the ambiguous-payment case (§8.13) are named as
the places where this test is honestly passed — reasoning that genuinely
requires synthesizing unstructured evidence, not table lookups.

### 9.8 Reliability and performance targets

- **Attendance:** a full class register marked in under 10 seconds on a phone
  (§8.3) — a hard usability target, not a soft aspiration, because this is the
  single most frequent teacher-facing interaction in the product and the one
  most likely to get silently abandoned if it's slow.
- **Report writing:** target reduction from roughly 14 hours to under 2 hours
  for a full teaching load — ⚠️ the 14-hour baseline is founder judgement, not a
  measured figure, and needs confirming with a real school (§16).
- **Migration:** a real school's real mess into a working system in under 72
  hours.
- **Scale target:** the product needs to perform correctly at roughly 2,000
  students per school (the upper end of the beachhead's stated range, §6) —
  named explicitly as a Phase 5 hardening checkpoint, not assumed to be fine by
  default. A concrete, already-identified example of why this matters
  technically: the AI call log table currently has no index or partitioning on
  its timestamp column, which would make any time-windowed reporting view a full
  table scan by construction at real scale — a known, named fix, not a
  hypothetical risk.
- **AI cost:** under $2 per student per year, all-in, across every AI feature in
  production (`COST-DISCIPLINE.md`). Every individual AI feature states its own
  cost arithmetic explicitly before it's considered "done" (§4.3).

### 9.9 Accessibility, offline tolerance, and mobile-first design

Per `CLAUDE.md` non-negotiable #7 (as applied to design) and the persona work in
§6: teachers and parents cannot be assumed to have a laptop or a reliable
connection. Concretely:
- The teacher and parent apps are built mobile-first (React Native / Expo),
  not as an afterthought to a desktop web product.
- Admin-facing tools (the ones the Deputy Head, Bursar, and IT Manager use) can
  reasonably be desktop-first — the people who matter most for adoption risk
  (§6.5, §6.6) are teachers and parents, not administrators.
- Features that touch the record on a bad connection (attendance, mark entry)
  need to behave sensibly when a request is slow or fails — this is stated as a
  real requirement (`PROGRAM.md` Phase 4's gate question: "what happens on bad
  internet?") rather than assumed to be solved by React Native alone.

### 9.10 Data protection and environment discipline

Per `TEAM-OS.md` §7: **real children's data never touches a development or
testing environment. Ever. No exceptions.** Three environments exist by design —
development (synthetic data only), staging (synthetic data plus, eventually, one
consenting pilot school), and production (real, EU region, encrypted, backed
up). A synthetic-school generator exists specifically so the team never has a
reason to reach for real data during development. A school's real data may only
ever be migrated into production, under a signed data-processing agreement.
Before a single real record enters the system: a written data-processing
agreement, a breach-response plan, a documented deletion path, and an export
path must all exist — "you can leave any time" is a genuine sales feature, and
the team is committed to making it actually true, not just a claim.

---

## 10. Technical architecture & data considerations

### 10.1 The stack

- **Postgres via Supabase**, EU region. Row-Level Security enforces tenant
  isolation, as described in full in §9.1. Supabase is open-source, which
  matters concretely: if Escolent ever needed to leave Supabase as a hosting
  provider, the underlying Postgres database and its RLS policies come along
  unchanged — this is not a proprietary lock-in the company is exposed to.
- **Next.js + TypeScript + Tailwind** for the web application (admin-facing
  screens, teacher gradebook/attendance/report screens today).
- **React Native / Expo** for the parent and teacher mobile apps (§8.7 — not yet
  built).
- **Google Cloud Run** for long-running agent jobs — migration processing,
  overnight batch report generation, and similar background work that doesn't
  fit a normal web request's timeout.
- **pgvector** — a Postgres extension that stores and searches AI "embeddings"
  (numeric representations of meaning, used for semantic matching/search)
  *inside the same Postgres database*, deliberately avoiding a second, separate
  vector database as an extra piece of infrastructure to run and secure.
- **Claude**, for every AI feature, accessed exclusively through one internal
  gateway function — `ai.run(task, input)` — never called directly from
  anywhere else in the codebase. This is enforced by a lint rule, not just
  convention, so a stray direct API call is caught automatically rather than
  relying on every future contributor remembering the rule.
- **Cost discipline built into the stack, not bolted on afterward:** Haiku (the
  cheapest, fastest Claude model) is the default wherever it's good enough,
  prompt caching is used for anything repeated (a school's house style, a
  rubric, a syllabus — cached reads cost roughly a tenth of a fresh read), and
  the Batch API (a 50%-cheaper, overnight-processing mode) is used for anything
  that doesn't need an instant response, like overnight report-card generation.

### 10.2 How tenant isolation actually works in the schema (summary — full detail in `docs/DATA-MODEL.md`)

See §9.1 for the conceptual explanation. This subsection summarizes the actual
shape of the schema `docs/DATA-MODEL.md` documents in full — this document does
not duplicate that file's depth; it represents its real shape honestly so a
reader doesn't need to open a second document to understand what's actually
built.

**Area 1 — the spine.** `schools` (the one table with no `school_id`, because it
*is* what every other table's `school_id` points at), `memberships` (the join
table recording who has what relationship — owner/admin/staff/guardian — to
which school, explained in §8.2), `students`, `guardians`, `staff`,
`student_guardians` (the tightly-locked-down link table, §8.2), `classes`,
`enrolments`, `invites`.

**Area 2 — the audit log.** `audit_events`: append-only (enforced three
independent ways — no policy allows update/delete for anyone; the underlying
database permission to update/delete is separately revoked; a trigger refuses
any attempted update/delete unconditionally, the one lock that also covers
Escolent's own trusted backend connections), partitioned by month from day one
rather than retrofitted later, recording who changed what, when, with a
before/after snapshot.

**Area 3 — AI.** `prompts` (versioned, keyed, with a global default and
optional per-school overrides), `ai_generations` (the log of every AI call —
§9.4), `ai_content` (the actual generated content, with the draft →
approved → published state machine described in §9.2, currently the table
`report_card.comment`s live in, and the table the understanding engine's own
content type, once built, either shares or extends via the same generalized
approval-gate mechanism).

**Area 4 — ingestion.** `import_batches`, `import_rows`, `external_id_map` — the
Migration Agent's working tables, described in §8.1: nothing from a messy old
system writes directly into the real spine tables without passing through
quarantine and human review first.

**Deliberate design choices worth a technical co-founder knowing about, stated
plainly rather than assumed obvious:**
- `school_id` is deliberately **repeated** onto almost every table, even where
  it could technically be looked up through a parent row instead — because a
  direct, indexed equality check on every table is faster and simpler than a
  multi-table join on every single request, forever, in the part of the system
  that runs on literally every query.
- **Composite foreign keys** (a database rule checking "this related row exists,
  *and* belongs to the exact same school as its parent," not just "this related
  row exists somewhere") make some cross-tenant relationships structurally
  impossible to create, independent of RLS — a second, independent layer of
  protection underneath the policy layer.
- **Provenance is a first-class field, not an afterthought** — AI-generated
  content tracks exactly which prompt, which version, which model, and which
  underlying call produced it; imported records carry which source system and
  which original ID they came from. When something looks wrong later, the
  answer to "where did this actually come from" is always answerable, not a
  guess.

### 10.3 What's genuinely stale between `docs/DATA-MODEL.md` and the live schema

Stated honestly, because this document's own honesty culture would be
undermined by pretending otherwise: `docs/DATA-MODEL.md` describes "eight files"
in the migrations folder, all from mid-July 2026. As of this writing, more than
twenty exist, and the document does not cover the gradebook, attendance, or
migration-agent-review-UI work added since it was written. This PRD does not
attempt to re-derive that missing coverage — `specs/2026-W03-full-mvp-prd.md` §3
does that verification work in full, module by module, against the actual
migration files, and is the more current source for exactly which tables exist
today. `docs/DATA-MODEL.md` remains the right place to go for *why* the schema
is shaped the way it is (the reasoning behind RLS, composite FKs, soft deletes,
and provenance); it is not the right place to go for a complete, current table
inventory.

### 10.4 The integration model for LTI, WhatsApp, and Payments — and their real technical uncertainty

All three surfaces share one structural problem, worth stating once, technically,
rather than three separate times: **none of them arrives with a normal, logged-in
Supabase session.** An LTI launch is a signed token asserting identity, handed
off from a different system. A WhatsApp message is an HTTP request from Meta's
servers. A payment webhook is an HTTP request from Peach's servers. In all three
cases, Postgres's notion of "who is signed in" is null — which means, by design,
**every single RLS policy in the schema evaluates to false** for that request,
until something resolves a real identity first. RLS is not a safety net that
happens to also cover these surfaces; each one needs its own, explicit
identity-resolution step before it can read any tenant data at all, specified in
full in `specs/2026-W03-full-mvp-prd.md` §11.6.

- **LTI (§8.11):** the specific, concrete technical uncertainty is whether a
  generic LTI 1.3 launch carries enough to retrieve real submission text from
  the host platform, or whether that requires bespoke, per-platform API
  integration work. The team's own honest expectation is that it does. A
  time-boxed spike is the only way to know for certain, and nothing should be
  built past that spike until it returns a real answer.
- **WhatsApp (§8.12):** no technical uncertainty of the same kind — the design
  is complete. The blocker is entirely a third party's approval process (Meta's
  business verification and template review), on a timeline Escolent does not
  control.
- **Payments (§8.13):** no technical uncertainty about *how* a webhook receiver
  would work — that part is well-understood, standard practice. The blocker is
  that the schema it would need to write into (fee invoicing) does not exist,
  has not been designed, and is not scoped anywhere as engineering days. This is
  a missing *system*, not a missing *integration*.

---

## 11. Design principles / UX requirements

These principles apply across every module in §8, and are the brief
`product-designer` should treat as the standing constraint on every screen, not
just the newest one.

1. **Mobile-first for teachers and parents; desktop-first is acceptable for
   admin tools.** The people whose adoption actually determines whether this
   product survives (§6.5, §6.6) are on phones, often on a bad connection.
   Admin screens for the Deputy Head, Bursar, and IT Manager can reasonably
   assume a laptop.
2. **Tolerate bad connectivity as a first-class case, not an edge case.** A
   register marked on a train, a report reviewed on load-shedding-affected wifi
   — the product needs a real answer for what happens when a request is slow or
   fails, not silence or a spinner that never resolves.
3. **The approval-gate pattern is a UX pattern, not just a database rule.**
   Every screen showing AI-generated content about a child must make the
   draft/approved/published state visually unambiguous, and must never let an
   approve action succeed silently against content the approver didn't actually
   see (the race-guard requirement in §8.4, §8.6, §8.10) — a real design
   requirement, not an implementation detail invisible to the UI.
4. **Every screen needs all four states: empty, loading, error, and full** — per
   `TEAM-OS.md`'s Definition of Done. An empty state must not imply something is
   coming if it isn't (e.g. an unsupported submission type in §8.10 must not
   show a spinner that never resolves into a suggestion). An error state must
   be visible and explain itself, never silently show nothing.
5. **A human is always the final voice reaching a parent.** AI output is
   evidence a teacher can draw on, never the delivered word — this shapes tone
   and copy guidance as much as it shapes the backend: the parent-facing surface
   of any AI-influenced content should read as the teacher's own words, not a
   pass-through of a model's raw output or internal labels (a concrete example:
   a parent should never see the raw internal taxonomy the understanding engine
   uses internally — "genuine_understanding" vs. "surface_pattern_matching" —
   only the teacher's own published sentence, informed by that judgement).
6. **Provenance should be visible wherever it matters**, not just tracked in the
   database — a synced Google Classroom assignment should read as synced, not
   indistinguishable from something entered directly in Escolent (§8.9).
7. **Entity-resolution ambiguity is surfaced to a human, never silently
   guessed** — this is a UX requirement as much as a backend one: a screen or
   conversational flow that can't tell which of two same-named students is
   meant must show a disambiguation prompt, never silently pick one (§8.3,
   §8.10, §8.11, §8.12).

**Explicitly not specified by this document:** exact screen layouts, navigation
structure, specific copy, or visual design — that's `product-designer`'s job,
handed off per `TEAM-OS.md` §2's chain, once this document (or the relevant
parts of it) is greenlit by the Architect.

---

## 12. Pricing & packaging

**Published on the website, in the open. Almost nobody in this market does
that.**

The company's actual locked pricing structure, as of 24 July 2026
(`PROGRAM.md`), is:

- **Core — free.** Enrolment, basic attendance, basic gradebook. The
  door-opener, not the product — the point is to get a school using Escolent at
  all, deliberately excluding the LMS-lite/coursework layer.
- **Standard — $1 per student per month.** The full record spine: SIS, LMS-lite
  coursework tools, attendance, gradebook, parent and family messaging.
- **Advanced — $1.67 per student per month.** Everything in Standard, **plus the
  understanding engine (§8.10) once it's actually built** (not yet, as of this
  writing), plus deeper analytics and admissions/enrolment management.
- **Payments — 1% of tuition collected, optional, on top of any tier.** Cannot
  be sold or turned on until the payments system described in §8.13 actually
  exists — currently a missing system, not a flag to flip.

**Three honesty notes, stated as plainly as the pricing itself:**

- **The Advanced tier's headline feature is not built yet.** Nobody should be
  sold Advanced pricing on the promise of a feature that doesn't exist in the
  product today. Once §8.10's near-term build ships with real results, this
  changes; until then, treat Advanced as a planned tier, not an available one.
- **A second, unreconciled framing exists in the engineering-grade spec** — an
  "Add-on" tier built around LTI plus WhatsApp, and a "Full School-OS" tier for
  schools using Escolent's own native gradebook — that does not map cleanly onto
  the Core/Standard/Advanced/Payments structure above. This has not been
  reconciled and is named here rather than papered over (§14, §15).
- **On the numbers themselves:** the exact right price for Escolent is
  unconfirmed. Comparable tools in this market (SIS, curriculum/assessment
  platforms, admissions tools, sold separately) run roughly $3–$12 per student
  per year depending on scope, which suggests the current range sits in the
  right neighbourhood but proves nothing on its own. Getting three real school
  invoices to check pricing against is one of the most valuable things anyone on
  this team can do in the near term.

**Illustrative growth model, for context (`PROGRAM.md`, ADR-006/007 for the
reasoning behind the numbers, not just the figures):** a total addressable
market of roughly 1.67B students globally (every enrolled student, primary
through tertiary, public and private, worldwide — the long-run ceiling stated in
`CLAUDE.md`); a serviceable segment of roughly 314M students (the fee-paying,
independent/private/international beachhead); a Year 6 target of 1% of that
segment (~3.14M students, ~$67.4M ARR at a rising blended price per student as
trust and tenure build). This is a derived, illustrative curve reconciling two
locked anchors, not an independently-sourced figure for each intermediate year —
read it that way.

---

## 13. Rollout plan / phasing / milestones

### 13.1 The overall calendar (`PROGRAM.md`)

- **Sprint:** 60 hours/week (Mon–Sat, Sunday off), Weeks 1–8, then 40 hours/week
  from Week 9.
- **v1.00 code-complete target:** 6 November 2026.
- **Buffer, pilots, and sales:** 9 November – 4 December 2026.
- **Live in schools:** January 2027 academic year.

### 13.2 The gating model — phases are gated, not calendar-blocked

`PROGRAM.md`'s own explicit operating model (decided 2026-07-20): a phase's
build list is a target, not a checklist that must be 100% complete before the
next phase starts. What actually blocks progression is each phase's one named,
trust-critical gate item — for the foundational phase, specifically the RLS/
tenant-isolation proof described in §9.1, nothing broader. This is why later-
phase work (the AI gateway, attendance, gradebook) has already started ahead of
its nominal calendar slot as of this writing — running ahead of schedule banks
as buffer, not as licence to add scope.

### 13.3 Phase-by-phase, translated from `PROGRAM.md`

| Phase | Window | Headline scope | Status as of this writing |
|---|---|---|---|
| **0 — Foundations** | Weeks 1–2 (20–31 Jul) | Repo, multi-tenant schema with RLS, synthetic-data generator, three environments, CI, tested backups | **Gate passed** — RLS/tenant-isolation proven both structurally and behaviourally (§9.1); synthetic schools built and reviewed |
| **1 — Record spine + AI gateway** | Weeks 3–5 (3–21 Aug) | Students/guardians/staff/classes/enrolment/admissions; the AI gateway; prompt store; AI call log; evals harness | **In progress, started ahead of schedule** — core tables, AI gateway (sync + batch paths), prompt store, and a calibrated evals harness for report cards all exist as of this writing |
| **2 — Migration Agent** | Weeks 6–8 (24 Aug–12 Sep) | Ingest every format; confidence-flagged mapping; human review; reversible migrations; the data-problem report | Tables and review UI already exist (started ahead of schedule); **not yet proven against a real school's real mess** — the actual ship target |
| **3 — Attendance, gradebook, report cards** | Weeks 9–12 (14 Sep–9 Oct) | Attendance (<10s/class); gradebook; AI report-card generation with teacher approval | Attendance and gradebook already shipped ahead of schedule; AI report-card generation and its approval gate are built |
| **4 — Parents, money, LMS-lite** | Weeks 13–15 (12–30 Oct) | Parent portal + app + messaging; fee invoicing & tracking; assignments/submissions; Google Classroom sync | **Not yet started as of this writing** — this is where §8.7, §8.8, and §8.9's Classroom-sync gap get closed |
| **5 — Hardening, trust, pilots** | Week 16 + buffer (2 Nov–4 Dec) | Security hardening; full RLS audit; a paid external security review; tested backup restore; performance at 2,000 students; the public pricing page | Not yet started |

### 13.4 Where the understanding engine, LTI, WhatsApp, and Payments sit

None of §8.10–§8.13 is currently placed on `PROGRAM.md`'s calendar. The
engineering-grade spec's own recommendation, carried forward unchanged into §14
below: commit engineering time to §8.10's core slice now (14–18 days, cheap,
reversible, directly serves the company's stated long-run differentiator), and
hold §8.11–§8.13 until their respective prerequisites clear.

### 13.5 If the team falls behind — the pre-agreed cut order (`PROGRAM.md`)

Decided in advance, while calm, specifically so this decision doesn't get made
under pressure later:

1. **Migration Agent** — never cut. It is the company (§13, the bet).
2. **Report cards** — never cut. It is the sale.
3. **Record spine + RLS** — never cut. It is the trust.
4. Parent app → v1.1.
5. Billing (fee tracking) → v1.1.
6. LMS-lite + Classroom sync → v1.1.
7. Admissions → v1.1.

**A school can run in January on 1–3. It cannot run on 4–7.**

---

## 14. Risks, mitigations, dependencies

### 14.1 The company's central bet, stated so it can be proven wrong

> **Escolent wins because moving to it is free and fast, not because its
> features are individually better.** Legacy systems' real advantage was never
> their product — it was the fear of switching. AI has made that fear crossable
> for the first time. **If the migration feature does not work on a real
> school's real mess by mid-September, this whole thesis is wrong, and the team
> needs to stop and rethink — not push through.**

### 14.2 Standing risk register (`RISKS.md`, reviewed at every phase end)

| Risk | Impact | Likelihood | Mitigation | Owner |
|---|---|---|---|---|
| Cross-tenant data leak — School A sees School B's children | 🔴 Company-ending | Low | RLS in the database (§9.1); `staff-reviewer` traces isolation every phase; a paid external security review before the first live school | Architect |
| Migration corrupts a school's records | 🔴 Company-ending | Medium | Confidence flags; human review screen; fully reversible migrations; tests before any real data (§8.1) | Engineer |
| An AI comment reaches a parent unreviewed and is wrong about a child | 🔴 Reputation-ending | Medium | Teacher approval is architecturally required, not a setting — never auto-sent (§9.2) | Engineer |
| The team misses the January window | 🟠 Lose a full year | Medium | 6 Nov code-complete target with real buffer; pre-agreed scope-cut order (§13.5) | program-director |
| ARPU never grows past ~$25/student/year — a much smaller company than the stated ambition | 🟠 Strategic | Medium | Ship LMS, finance, and admissions modules on schedule; measure ARPU per cohort from Year 1 | Architect |
| No co-founder found — weak distribution, weak fundraising narrative | 🟠 High | Medium | Search starts now, not at month six | Architect |
| Migration Agent doesn't actually work on real school mess | 🔴 Thesis-ending | Medium | Test on 3 real schools by Week 10; **if it fails, the thesis is wrong — stop and rethink, don't push through** (§14.1) | Architect |
| Founder burnout / runway pressure leading to panicked decisions | 🟠 High | Medium | Hard weekly hour caps; ship weekly for visible progress; one paying school early for certainty | program-director |
| A competitor enters the international-school segment | 🟠 Strategic | Medium-High | Roughly an 18-month window is assumed; speed is the only stated mitigation | Architect |
| Security questionnaire blocks a deal — solo founder, no formal certification (e.g. SOC 2) | 🟠 Sales | High | Written answers prepared in Phase 5; EU hosting; a real data-processing agreement; "we never train on your data" stated as a real differentiator | Architect |
| Token/AI build-spend exceeds budget during the build itself | 🟡 Cash | Medium | Model-per-agent discipline (`COST-DISCIPLINE.md`); don't spawn the full agent team for small work | program-director |

### 14.3 Risks specific to §8.10–§8.13 (the held/designed-not-committed work)

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| No school has validated any part of the understanding engine, LTI, WhatsApp, or Payments | High — certain, as of this writing | High — could spend real weeks building a differentiator nobody asked for | Do not sequence §8.11–§8.13 until `research/` has real entries (§16) |
| The entire Payments direction is specified against a fee-invoicing schema that doesn't exist | Certain, as of this writing | High — §8.13 cannot start until an entire, currently-unscoped domain is designed, built, and reviewed | Named explicitly as a hard prerequisite; do not let the invoicing schema get invented as a side effect of building the webhook receiver — it needs its own PRD |
| Generic LTI 1.3 launch may not carry real submission text without host-platform-specific work | Medium–High — the team's own working assumption is that the answer is negative | High — could make the whole LTI direction depend on unscoped, per-platform work | Run the spike before any Slice 6 engineering day is committed (§8.11) |
| `ltijs`'s default MongoDB dependency; the community Postgres plugin's security posture is unverified | Medium | Medium-High — a second, less-trusted datastore in an RLS-centric security story | If the plugin proves untrustworthy at spike time, the live option is "do not build the LTI surface at all," not "accept it as a cost of doing business" |
| Meta's WhatsApp Business verification and template approval are on Meta's own timeline | Medium — external, common | Medium — delays the WhatsApp surface | Start business verification only once the surface is actually being sequenced |
| Peach Payments merchant/sandbox onboarding lead time | Medium — external | Medium | Same treatment |
| Unclear regulatory status: does relaying Peach webhook data make Escolent a regulated payments-facilitation party? | Unknown | High if yes — could require licensing/compliance work not scoped at all | Needs real legal input, explicitly required before Payments is sequenced, not assumed clear |
| Human teacher labellers may disagree with each other often on genuine-vs-surface judgements — and even a passing agreement score may only reflect a constructed test corpus's legibility, not real-world measurability | Unknown until tested | High if so | A stated kill criterion halts the understanding engine's core-service work if inter-rater agreement is too low on the first constructed test batch; a second check against real pilot data is required before general availability |
| A parent-facing WhatsApp identity leak (wrong child, wrong family, a stale phone-number binding) | Specified against, not eliminated by specification alone | Company-ending if it happens — a reportable data-protection incident | Binding rules and the identity-resolution mechanism (§10.4), attacked by `staff-reviewer` before the surface ships |
| A payments action applied against a payment that has since reversed | Specified against | High — a locked-out child on results day, or a silently-unlocked debtor | A re-checked snapshot at apply time, attacked by `staff-reviewer` before the surface ships — and only buildable once the invoicing schema exists |
| Pricing-tier framing (§12's "Add-on"/"Full School-OS" language) does not map cleanly onto the locked Core/Standard/Advanced/Payments structure | Certain | Medium | The Architect reconciles before go-to-market (§15) |
| Three permanent third-party maintenance contracts (LTI host platforms, Meta, Peach) stacked on a solo founder | Certain, if all three are ever built | Medium-High, ongoing, not one-time | A real, independent reason to hold, separate from the build-time cost itself |

### 14.4 The team's own recommendation, stated once, plainly

Ship the understanding engine's core slice (§8.10) now — cheap, reversible,
opens no new external attack surface, directly serves the company's stated
long-run differentiator. Hold LTI, WhatsApp, and Payments (§8.11–§8.13) until
each surface's own named prerequisite clears, and write each one its own,
separately-reviewed spec when that happens — not silently re-absorb it back into
a general roadmap later. Run the LTI spike standalone and soon, specifically
because it's the cheapest way to convert "we think this probably doesn't work"
into a confirmed, actionable answer rather than an open question that quietly
lingers on a roadmap.

---

## 15. Open decisions — addressed to each role directly

**To the technical co-founder:** the decision in front of you is whether to
greenlight the understanding-engine core build (§8.10) — roughly three to
three-and-a-half weeks of solo-founder time — now, before any of it has been
validated with a real school. The case for yes: it's cheap, it's reversible if
wrong, it doesn't open any new security surface, and it directly serves the
company's long-run bet. The case for waiting: nobody has asked for it yet. A
second, smaller decision sits alongside it: whether it's worth spending the 1–2
day LTI spike (§8.11) now, purely to get a real answer — yes or no — on the
Add-on tier question (§12), rather than leaving it an open guess.

**To the go-to-market co-founder:** you need to decide how you talk about §8.11
and §8.12 to a prospect. Right now both are unproven and unpriced. The honest
options are: (a) don't mention them at all until the LTI spike returns a real
answer and Meta's process clears, or (b) mention them as "something we're
exploring" without any promise attached. What you should **not** do is let a
prospect think either is available, priced, or coming on a specific date —
because right now, nobody on the team can honestly tell you when, or whether,
either will exist. Your read on how that affects a sales conversation is worth
more here than anything in this document.

**To the co-founder who is also a teacher:** this whole document rests on one
guess it has not checked with a real teacher — the idea, from §3 and §6.5, that
report writing is genuinely painful because you're forming a judgement about
whether a student really understood something or just got lucky, mostly from
memory, under time pressure, and that having real evidence from their own
written work would actually help. **This has not been validated with you or
anyone like you. It is currently a guess, not a fact.** Does that match your
actual day-to-day experience — is that really the hard part, or is the real pain
somewhere else entirely (the sheer volume of comments, the formatting,
something else)? Your honest answer matters more than any number, table, or
estimate in this document.

**To the Architect specifically, a housekeeping item worth naming here rather
than losing it in a risk table:** `DECISIONS.md`'s ADR-009 entry is still an
empty, unstarted stub, but shipped code already cites ADR-009, ADR-010, and
ADR-011 as already-locked decisions, thirteen, two, and seven times respectively
across real migration files and application code (`specs/2026-W03-full-mvp-prd.md`
§19, Prerequisite #6, which re-counted every citation directly). `DECISIONS.md`
is stale relative to the code and needs reconciling **before** any new ADR is
written for the understanding-engine scope decision — a new ADR for that
decision should be numbered ADR-012 or later, not ADR-009, to avoid two
mutually contradictory ADR-009 entries existing in the repository at once.

---

## 16. Open questions — to answer with real schools, not by guessing

1. Is report writing really the #1 pain, or is it fee collection, admissions,
   or timetabling instead?
2. What is a school's actual total annual software spend? (Get three real
   invoices.)
3. What would actually make a school switch systems — and what would stop
   them?
4. Who really makes the decision to buy, and who can veto it?
5. Would a school let AI draft comments about their children — and what would
   have to be true for that to feel safe to them?
6. When in the year do schools actually decide? (Current belief:
   September–November, for a January start. ⚠️ Unconfirmed.)
7. Does the understanding-engine hypothesis in §3, §6.5, and §8.10 match what a
   real Deputy Head, teacher, and Bursar actually experience? (§15's direct
   question to the team's own co-founder who is also a teacher is the first real
   data point toward answering this.)
8. Should the clean, unambiguous payment-match case (§8.13) require human
   approval forever, or should there eventually be a deterministic auto-apply
   path once trust is established through real production history? The current
   position (§8.13) is approval-always-required; this should be revisited only
   once real production data exists showing the reversal/anomaly rate is
   genuinely negligible — not decided in the abstract.
9. What would a real Deputy Head, teacher, and Bursar say about the LTI/
   WhatsApp/Payments directions specifically — has anyone actually asked for
   coursework to live inside their existing learning platform, for a WhatsApp
   interface, or for payment-triggered automatic unlocking? As of this writing,
   the honest answer is: nobody has asked.

**This document is not final until at least the first three of those
conversations — a Deputy Head, a teacher, and a Bursar — are logged in
`research/`.**

---

## 17. Glossary

Terms are explained inline on first use throughout this document; they're
collected here for reference.

- **RLS (Row-Level Security)** — a Postgres feature that restricts which rows a
  database query can see or change, evaluated by the database itself, row by
  row, before any application code runs. Escolent's primary mechanism for
  guaranteeing one school can never see another's data (§9.1).
- **Tenant isolation** — the guarantee that one school ("tenant") can never see,
  touch, or accidentally receive another school's data.
- **Supabase** — an open-source hosting/tooling layer built on top of Postgres,
  providing authentication, RLS tooling, and managed infrastructure. Escolent's
  database host.
- **Gateway (the AI gateway, `ai.run(task, input)`)** — the single internal
  function every AI call in Escolent must go through, so no other file needs to
  import an AI provider's SDK directly, and every call is uniformly logged
  (§9.3, §9.4).
- **Embedding** — a numeric representation of the meaning of a piece of text
  (or other content), used for tasks like semantic search or matching. Stored
  and searched via **pgvector**, a Postgres extension, inside the same database
  rather than a separate vector database.
- **pgvector** — the Postgres extension used to store and search embeddings.
- **Prompt** — the instructions sent to an AI model for a given task. Stored,
  versioned, in the database (the `prompts` table) rather than hardcoded in
  application code, so wording can change without a code deploy and every piece
  of AI content stays traceable to the exact wording that produced it.
- **Draft / approved / published (the approval-gate state machine)** — the
  three-step lifecycle every piece of AI-generated content about a child must
  pass through: born as a draft, requires a real staff member's sign-off to
  become approved, and only then can become published (visible to a parent).
  Enforced by a database trigger, not just application logic (§9.2).
- **Migration Agent** — the system that ingests a school's existing
  spreadsheets, PDFs, and photographed paper records and turns them into a
  working Escolent instance, with uncertain rows quarantined for human review
  rather than silently committed (§8.1).
- **Composite foreign key** — a database rule requiring a related row to belong
  to the *same* school as its parent row, not merely to exist somewhere —
  making certain cross-tenant links structurally impossible to create, as a
  second, independent layer of protection underneath RLS.
- **Soft delete** — marking a row as deleted (a timestamp column) rather than
  physically removing it, so it disappears from normal use but remains
  recoverable and auditable.
- **Spike** — a short, deliberately time-boxed technical experiment (here,
  1–2 days) whose entire purpose is to answer one specific technical question
  honestly, before committing real weeks of engineering time to an assumption.
- **LTI (Learning Tools Interoperability), specifically version 1.3** — a
  standard that lets an external tool be securely launched from inside a host
  learning platform (Canvas, Google Classroom, and similar), with the host
  platform asserting the launching user's identity and role. Includes an
  optional grade-passback service (AGS) not used in Escolent's scoped version.
- **LTI launch** — the specific, signed handoff moment in which a host learning
  platform hands a user off into an embedded external tool.
- **`ltijs`** — an open-source Node.js library implementing the LTI 1.3
  provider side, referenced in §8.11's technical-risk discussion because it
  defaults to a MongoDB dependency in an otherwise Postgres-only stack.
- **WhatsApp Business Cloud API** — Meta's hosted API for business messaging
  over WhatsApp, requiring a verified business account and pre-approved message
  templates for business-initiated messages.
- **Webhook** — an HTTP request a third-party system (Meta, Peach Payments)
  sends to Escolent automatically when a relevant event happens on their end
  (a message arrives, a payment is made) — the opposite direction of a normal
  API call.
- **Peach Payments** — the payments processor scoped for Escolent's (not yet
  built) payments-unlock direction. Peach holds and moves funds; Escolent never
  does (§8.13).
- **Fee invoicing / billing / ledger** — the entirely missing schema and
  feature set (no such table exists anywhere in the codebase as of this
  writing) that both fee tracking (§8.8) and payments (§8.13) depend on.
- **`auth.uid()`** — Postgres/Supabase's built-in way of asking "who is
  currently signed in for this request?" RLS policies check against this value;
  it is null for surfaces with no normal login (a webhook, an LTI launch),
  which is why those surfaces need their own identity-resolution step (§10.4).
- **ADR (Architecture/product Decision Record)** — a short, permanent written
  record of a decision that would be expensive to reverse, or that someone will
  later ask "why did we do it this way?" about. Kept in `DECISIONS.md`.
- **JTBD (job to be done)** — a framing for describing user need as a task the
  user is trying to accomplish, in their own words, rather than as a feature
  description (§6).

---

## 18. Appendix / references

**For engineering-grade detail this document deliberately does not duplicate:**

- **`specs/2026-W03-full-mvp-prd.md`** — the full engineering blueprint for the
  work described in §8.9–§8.13 (the understanding engine, LTI, WhatsApp, and
  Payments): exact schema-level requirements with FR-ID-by-FR-ID acceptance
  criteria (§11), the full data/architecture requirements including exact
  trigger/state-machine design (§13), the complete AI evaluation methodology and
  cost arithmetic (§15), instrumentation plan (§16), timeline/sequencing with
  engineering-day-level sizing (§19), the full risk register and open-questions
  list (§20–§21), and a foundation summary of everything already built (§3),
  independently re-verified against the live codebase as of this writing. Go
  here for anything below PRD altitude on any of these five topics.
- **`docs/DATA-MODEL.md`** — the full schema reference and its reasoning: every
  table, why RLS is structured the way it is, why composite foreign keys exist,
  why soft deletes are universal, and where the team used judgement beyond a
  literal spec while writing the SQL. Note its staleness relative to the live
  schema (§10.3) — for a *current* table inventory, `specs/2026-W03-full-mvp-prd.md`
  §3 is the more recently re-verified source.

**Other documents this PRD assumes and draws on, for orientation:**

- **`CLAUDE.md`** — the company constitution: identity, the one-sentence
  promise, the six personas, the seven non-negotiables, the technical stack,
  how the team works, and the current phase's IN/OUT list.
- **`TEAM-OS.md`** — how the team actually works: communication, artifacts, the
  weekly rituals, the Definition of Done (§4.3 of this document), data-
  protection rules (§9.10), and how a co-founder plugs in.
- **`PROGRAM.md`** — the phased build plan, phase gates, the pricing lock, the
  growth model, and the live scoreboard.
- **`DECISIONS.md`** — every architecture and product ADR, including ADR-004
  (the beachhead), ADR-006 (the full-market ambition), ADR-007 (the Francophone
  Africa parallel beachhead), and ADR-008 (the understanding engine as the
  named long-run differentiator) — all cited throughout this document.
- **`RISKS.md`** — the standing risk register, reviewed at every phase end,
  reproduced and extended in §14.
- **`COST-DISCIPLINE.md`** — the reasoning behind every cost constraint cited in
  §9.8 and §10.1.
- **`INDEX.md`** — the map of where everything in the company lives.

**A note on this appendix's own honesty, matching the rest of the document:**
this list is deliberately not exhaustive of every file in the repository — it
points to the documents a reader of this PRD would actually need next, not
every artifact that happens to exist.

---

*End of document. This PRD authorizes design and engineering work on the record
spine (§8.1–§8.9) as already-sequenced or already-underway per `PROGRAM.md`.
It does **not**, on its own, authorize engineering work to begin on §8.10's
understanding-engine core, and it explicitly does not authorize any work on
§8.11–§8.13 (LTI, WhatsApp, Payments) — those require the Architect's explicit
decision, informed by §14's recommendation and §15's open decisions, and (per
§16) real school validation before any of the held scope is committed to a
calendar.*
