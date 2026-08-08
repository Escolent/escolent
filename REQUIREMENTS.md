# Escolent — Engineering Requirements Document

**Status:** v1.0 — active build reference
**Last updated:** 7 August 2026
**Owner:** technical co-founder
**Maintained by:** product-manager
**Primary audience:** fullstack engineer, AI coding tools, product designer

---

## How to read this document

Every functional requirement uses the form:

> **WHEN** [trigger/condition] **THEN** [observable, testable outcome]

Requirements are grouped by module. Each module opens with its build status, its tier gate (which pricing tier unlocks it), and who the primary users are.

Build statuses used throughout:
- **AS-BUILT** — already exists in the codebase; requirements here describe intended/correct behaviour to build against from scratch.
- **CURRENT BUILD TARGET** — the active development focus; requirements here drive the next engineering sprint.
- **NEXT TIER** — real, scoped, sequenced work; not started yet; requirements are complete enough to begin design.

Every persona's job-to-be-done is flagged ⚠ UNVALIDATED where it has not yet been confirmed with a real school.

---

## Table of contents

1. [Scope overview & tier/feature map](#1-scope-overview--tierfeature-map)
2. [Personas](#2-personas)
3. [R1 — Migration Agent](#3-r1--migration-agent) · AS-BUILT
4. [R2 — SIS: student, guardian & staff records](#4-r2--sis-student-guardian--staff-records) · AS-BUILT
5. [R3 — Attendance](#5-r3--attendance) · AS-BUILT
6. [R4 — Gradebook](#6-r4--gradebook) · AS-BUILT
7. [R5 — AI-drafted report-card generation](#7-r5--ai-drafted-report-card-generation) · AS-BUILT
8. [R6 — Understanding Engine](#8-r6--understanding-engine) · CURRENT BUILD TARGET
9. [R7 — LTI embed](#9-r7--lti-embed) · CURRENT BUILD TARGET
10. [R8 — WhatsApp surface](#10-r8--whatsapp-surface) · CURRENT BUILD TARGET
11. [R9 — Parent portal + app](#11-r9--parent-portal--app) · NEXT TIER
12. [R10 — Admissions workflow](#12-r10--admissions-workflow) · NEXT TIER
13. [R11 — Fee tracking & payments](#13-r11--fee-tracking--payments) · NEXT TIER
14. [R12 — LMS-lite / Google Classroom sync](#14-r12--lms-lite--google-classroom-sync) · NEXT TIER
15. [Non-functional requirements](#15-non-functional-requirements)
16. [Data model summary](#16-data-model-summary)
17. [Definition of Done, prerequisites & open items](#17-definition-of-done-prerequisites--open-items)

---

## 1. Scope overview & tier/feature map

### 1.1 What Escolent is

A single, multi-tenant school operating system for fee-paying independent, private, and international schools (200–2,000 students, English-medium, initially South Africa and Francophone Africa in parallel). The core promise: a school's staff type any piece of data once, and every downstream document — attendance record, gradebook, report card, parent notification, compliance return — is fed from that single entry automatically.

### 1.2 What is explicitly out of scope (v1.00)

| Out of scope | Reason |
|---|---|
| Full learning-platform content authoring | Escolent syncs with Google Classroom; it does not replace it |
| Full timetabling engine | Too large to build alongside v1.00 scope |
| Adaptive learning / AI tutor for students | AI content always goes through a teacher first; no direct student AI interaction |
| Deep finance, accounting, HR, payroll | Escolent tracks fees; it is not a finance system |
| Wellbeing / safeguarding module | Not this product's job in v1.00 |
| Holding or moving money | Escolent reacts to payment events; it never holds funds |
| Higher education or US public school districts | Different buyers, different regulatory regime |
| Hardcoded English-only UI | Strings must be externalized now even though French translation is deferred |

### 1.3 Tier / feature map

This table maps every module to the pricing tier that gates it. It is the authoritative cross-reference for any screen that needs to show, hide, or upgrade-prompt a feature.

**Current pricing tiers:**

| Tier | Price | Who it's for |
|---|---|---|
| **Free** | $0 | Sign-up gate only — no school-wide features, no revenue. A Free-tier user sees an upgrade prompt; there is no feature access and no demo mode. Free exists to lower the friction of signing up before a school commits to a paid tier, not to provide a working product experience. |
| **Add-on** | ~$8–10/student/year, billed to school | Standalone product: Understanding Engine + LTI + WhatsApp, for schools keeping their existing SIS/gradebook elsewhere. Does NOT include or require the Full School-OS record spine. |
| **Full School-OS** | ~$15–20/student/year | One tier (not split). Everything: full record spine (SIS, Attendance, Gradebook, Report Cards, Parent Portal, Fee Tracking, LMS-lite) plus Understanding Engine + LTI + WhatsApp. |
| **Payments** | ~1% of tuition processed | Add-on to either Add-on tier or Full School-OS. Not a standalone product. |
| **Enterprise/district** | TBD | Layered on top of Full School-OS for large accounts. Not yet specified. |

> **Free tier — RESOLVED (7 August 2026):** Free is individual-teacher-only. There is no free whole-school Core tier. SIS (R2), Attendance (R3), and Gradebook (R4) are Full School-OS and above only. A Free-tier user who signs up without a school subscription sees an **upgrade prompt** — not a sandboxed demo of school features. Free exists as a sign-up wedge and individual trial mechanism, not as a product experience in its own right. The design document MUST include exactly one screen for the Free-tier state: an upgrade prompt directing the user to purchase Full School-OS.

| Module | Free | Add-on (~$8–10/student/yr) | Full School-OS (~$15–20/student/yr) | Payments add-on (~1% tuition) | Enterprise |
|---|:---:|:---:|:---:|:---:|:---:|
| Migration Agent (R1) | — | — | ✓ | ✓ | ✓ |
| SIS — student/guardian/staff records (R2) | — | — | ✓ | ✓ | ✓ |
| Attendance (R3) | — | — | ✓ | ✓ | ✓ |
| Gradebook — mark entry (R4) | — | — | ✓ | ✓ | ✓ |
| AI-drafted report-card generation (R5) | — | — | ✓ | ✓ | ✓ |
| Parent portal + messaging (R9) | — | — | ✓ | ✓ | ✓ |
| LMS-lite / Google Classroom sync (R12) | — | — ² | ✓ | ✓ | ✓ |
| Understanding Engine (R6) | — | ✓ | ✓ | ✓ | ✓ |
| LTI embed (R7) | — | ✓ | ✓ | ✓ | ✓ |
| WhatsApp surface (R8) | — | ✓ | ✓ | ✓ | ✓ |
| Admissions workflow (R10) | — | — | ✓ | ✓ | ✓ |
| Fee tracking — invoices, who paid (R11) | — | — | ✓ | ✓ | ✓ |
| Payment-event unlock — Peach webhook (R11) | — | — | — | ✓ | ✓ |
| Enterprise/district features | — | — | — | — | ✓ |

> **Note — Add-on tier availability:** The Understanding Engine, LTI, and WhatsApp are not yet live. No school should be sold the Add-on tier until at least the Understanding Engine ships with real results.

> **Note — Fee tracking build status: CONFIRMED NOT BUILT.** Verified by a complete repository audit on 7 August 2026: `grep -ri "invoice\|billing\|ledger"` across all migrations and web source files returns zero matches; full git history across all four branches returns only two "fee" commits, both landing-page marketing copy with no schema or application code. Fee tracking is unbuilt. R11 status, this tier map row, and R9-15 are correct as written.

> ² **R12 (LMS-lite / Google Classroom sync) under the Add-on column:** R12 syncs Classroom data into Escolent's own `assignments` and `submissions` tables. The Add-on is a standalone product for schools with no Escolent gradebook — there are no Escolent `assignments` or `submissions` tables to sync into under that scenario, so R12 is not available under Add-on. R12 is Full School-OS only. See §1.5 (Option B resolved) for the reasoning.

### 1.4 Build priority order (cut order)

If the team must cut scope to hit the January 2027 school-year launch, items cut in this sequence:

1. **Migration Agent** — never cut. It is the company's central bet.
2. **Report cards (AI generation + approval gate)** — never cut. It is the sale.
3. **Record spine + RLS** (SIS, Attendance, Gradebook) — never cut. It is the trust.
4. Parent portal → v1.1
5. Fee tracking (billing) → v1.1
6. LMS-lite + Classroom sync → v1.1
7. Admissions workflow → v1.1

Understanding Engine, LTI, and WhatsApp are the current active build direction and sit outside this cut list — they are the Add-on tier product line being built in parallel.

### 1.5 RESOLVED: Add-on is standalone (Option B)

The Add-on tier (Understanding Engine + LTI + WhatsApp) is a standalone product at its own price point (~$8–10/student/year), for schools keeping their existing SIS and gradebook elsewhere. It does not require and does not include Escolent's own record spine.

This resolves the schema question that was previously marked open:

- `ai_content` records and understanding-engine suggestions MUST support a nullable or LTI-resolved identity reference — they cannot require a hard FK into Escolent's own `students` table, because Add-on schools have no such records.
- The `submissions` table MUST support an alternative identity-binding path (e.g. from an LTI launch context) alongside the existing `student_id` FK used by Full School-OS schools.
- The Add-on's tables are a separable overlay that works without the Full School-OS record spine. The architecture document MUST be designed against this confirmed answer.

**What this means for R12 (LMS-lite):** R12 syncs data *into* Escolent's own `assignments` and `submissions` tables. Add-on schools have no such tables, so R12 is structurally not applicable to Add-on. R12 is Full School-OS only — confirmed, not TBD.

**What this means for R2/R3/R4 (SIS, Attendance, Gradebook):** These are Full School-OS features. Free is individual-teacher-only with no whole-school features — resolved 7 August 2026, see §1.3.

> **Note for the architecture document — NFR-SEC-05 and nullable FKs:** NFR-SEC-05 requires composite foreign keys enforcing same-school membership on every reference. Now that `student_id` is nullable on `submissions` and `ai_content`, the composite FK constraint (`student_id, school_id`) MUST be written to apply only when `student_id` IS NOT NULL — standard nullable-FK behaviour in Postgres, but worth stating explicitly in the architecture document rather than assumed. When `student_id` IS NULL (Add-on path), school-level isolation is still enforced by the `school_id` column on every row and by the RLS policy — the nullable FK does not create an isolation gap.

---

## 2. Personas

No named individuals appear in this document. Every persona is a role. All jobs-to-be-done below are marked ⚠ UNVALIDATED unless a real school conversation has been logged in `research/`.

Escolent is **designed for #1, sold to #2 and #3, must survive #4, must win #5, and gets amplified by #6.**

---

### 2.1 Deputy Head / Director of Studies — the champion

**Who they are.** Owns report cycles, timetables, and exam entries. The person most likely to advocate for Escolent internally because the pain lands hardest on them.

**⚠ UNVALIDATED job to be done:** "I need every teacher's report comments in one document, on time, without personally chasing thirty people through email — and I need to trust that what's on the report matches what's actually in the gradebook."

**What they do today without Escolent (⚠ unconfirmed):** chase teachers individually for comments via email or shared spreadsheet; manually copy-paste comments into a report template; manually cross-check marks against a separate gradebook system; manually reformat for consistency of tone and length before the Head signs off.

**Primary surfaces:** gradebook overview, report-cycle dashboard, class roster, attendance aggregate.

---

### 2.2 Bursar / Business Manager — the economic buyer

**Who they are.** Cares about total cost, audit trail, and financial risk. Not persuadable by an AI pitch — persuadable by a total-cost-of-ownership argument and clean audit trail.

**⚠ UNVALIDATED job to be done:** "I need to know exactly what this school spends on software in one number, and I need fee collection and who's-paid-what to be trustworthy without me personally reconciling three systems."

**What they do today without Escolent (⚠ unconfirmed):** reconcile fee payments against a separate finance system by hand; cannot produce a single all-in software cost figure because it is spread across eight to twelve vendor invoices; has no single source of truth for who owes what.

**Primary surfaces:** fee tracking dashboard, invoice list, payment-event approval screen.

---

### 2.3 Head — signs the contract

**Who they are.** Cares about teacher burnout, parent satisfaction, and not being the school whose data leaked.

**⚠ UNVALIDATED job to be done:** "I need to know this won't make my teachers' lives harder, won't embarrass the school with parents, and won't put a child's data at risk."

**What they do today without Escolent:** relies on the Deputy Head and IT Manager to vet new software; ultimately signs based on trust in those two roles' sign-off, not a personal product evaluation.

**Primary surfaces:** none directly — reads the IT Manager and Deputy Head's confidence in the product.

---

### 2.4 IT Manager — the blocker

**Who they are.** Can kill the deal on security grounds alone, regardless of how much every other persona likes the product.

**⚠ UNVALIDATED job to be done:** "I need a straight, technical answer to where our data lives, who can see it, what happens if you're breached, and whether we can leave and take our data with us — and I need that answer before I let this near a child's record."

**What Escolent gives them concretely:** Postgres via Supabase, EU region; Row-Level Security enforcing school-level and family-level isolation at the database layer; an automated CI-run test suite proving cross-tenant isolation on every push; a documented breach/incident process; a contractual, technical export path; no training of AI models on customer data, ever.

**Primary surfaces:** security documentation, data export tool, breach/incident runbook.

---

### 2.5 Teacher — the persona most likely to quietly kill the product

**Who they are.** Hates new software — not out of stubbornness, but because every piece of software a school has ever bought has meant more typing, more logins, more admin on top of an already full day. A teacher asked to adopt one more tool does not file a complaint — they quietly stop using it, and that is the end of the rollout.

**⚠ UNVALIDATED job to be done (single most important hypothesis in this document):** "I need to know by report time whether a student actually understood the material or just got lucky, and right now I'm reconstructing that judgement from memory, at night, under time pressure, across 150 students — Escolent needs to make that easier without adding one more step to my evening."

**What they do today without Escolent (⚠ unconfirmed):** report-writing season is the sharpest version of the pain — dozens of comments written from memory, at night, after everything else is done.

**Primary surfaces:** attendance register (phone), gradebook (phone and web), report-card drafting screen, understanding-engine suggestion panel.

---

### 2.6 Parent — the loudest amplifier

**Who they are.** Hundreds per school, on a phone, mostly on a mediocre connection, and the persona most likely to talk about the product to other parents — for better or worse.

**⚠ UNVALIDATED job to be done:** "I want to know how my child is doing, when fees are due, and whether they were at school today — on my phone, without learning a new interface every time a different department sends me something."

**What they do today without Escolent (⚠ unconfirmed):** juggle a separate app or portal per function — one for attendance notifications, one for fee payment, one for report cards emailed as PDFs, one for general school communication.

**Primary surfaces:** parent mobile app (attendance feed, published reports, fee status, school messaging).

---

---

## 3. R1 — Migration Agent

**Status:** AS-BUILT
**Tier gate:** Full School-OS and above (migration is the onboarding step into the full school product; Add-on schools onboard differently — their data context is provided via LTI launch, not migrated)
**Primary users:** Onboarding team (runs the migration on the school's behalf); school administrator (reviews quarantined rows)
**Double-entry eliminated:** A school's entire existing record — spreadsheets, PDFs, photographed paper registers, legacy system exports — is captured once automatically, from whatever form it already exists in, without any manual re-keying.

---

### 3.1 Ingest

| ID | Requirement |
|---|---|
| R1-01 | WHEN a user uploads a file, THEN the system MUST accept Excel (.xlsx, .xls), CSV, PDF, and common image formats (JPEG, PNG) as source documents. |
| R1-02 | WHEN a file is uploaded, THEN every source row MUST be written to a staging table (`import_rows`) before any attempt to map it to the real schema — nothing is written directly to any spine table during ingest. |
| R1-03 | WHEN a file cannot be parsed at all (corrupt binary, unrecognised encoding, empty file), THEN the system MUST reject it immediately with a plain-language error describing the problem, and MUST NOT create a partial `import_rows` batch. |
| R1-04 | WHEN an image of a handwritten register is uploaded, THEN the system MUST attempt OCR extraction; rows where OCR confidence falls below the system threshold MUST be quarantined rather than silently committed. |

### 3.2 Mapping and confidence scoring

| ID | Requirement |
|---|---|
| R1-05 | WHEN source rows are staged, THEN the mapping engine MUST propose how each source column maps to Escolent's schema fields, and MUST attach a confidence flag (`high`, `medium`, `low`, `unresolvable`) to every field-level mapping. |
| R1-06 | WHEN the mapping engine is uncertain about a field (confidence `low` or `unresolvable`), THEN it MUST NOT silently guess past that threshold — the row MUST be quarantined for human review. |
| R1-07 | WHEN a source row matches a student record already in the system (by name, date of birth, or a known external ID), THEN the mapping engine MUST flag it as a potential duplicate and quarantine it for human confirmation rather than creating a second record. |
| R1-08 | WHEN a source row contains a field that appears to be a date but cannot be parsed into a valid calendar date, THEN the row MUST be quarantined with a reason of `unparseable_date`. |
| R1-09 | WHEN a source row is missing a field that is required for the target schema entity (e.g. a student with no surname), THEN the row MUST be quarantined with a reason of `missing_required_field`. |
| R1-10 | WHEN a prior migration has already imported a record from a given source system, THEN the `external_id_map` table MUST be consulted so that re-running the same import does not create a duplicate. |

### 3.3 Human review

| ID | Requirement |
|---|---|
| R1-11 | WHEN quarantined rows exist, THEN the review UI MUST surface each row with: the original source values, the proposed mapping, the quarantine reason, and the available resolution actions (confirm, correct, or discard). |
| R1-12 | WHEN a reviewer corrects a quarantined row, THEN the corrected values MUST replace the staging values before the row is eligible to commit — the original source values MUST be preserved in the staging record for audit purposes. |
| R1-13 | WHEN a reviewer discards a quarantined row, THEN it MUST be marked discarded and excluded from the final commit, but MUST remain in the staging table (soft-discarded, not deleted). |
| R1-14 | WHEN a reviewer confirms a quarantined row without changes, THEN the system MUST treat it as ready to commit exactly as staged. |

### 3.4 Commit

| ID | Requirement |
|---|---|
| R1-15 | WHEN a batch is committed, THEN only rows with status `ready` (either automatically mapped with high confidence, or human-confirmed) MUST be written to the real spine tables. |
| R1-16 | WHEN a batch commits, THEN the commit MUST be transactional: either all ready rows commit or none do — a partial commit that leaves the database in an inconsistent state MUST NOT occur. |
| R1-17 | WHEN a batch commits, THEN a mapping record in `external_id_map` MUST be written for every committed row that carries an external system ID, so future re-imports can match against it. |

### 3.5 Reversibility

| ID | Requirement |
|---|---|
| R1-18 | WHEN a committed migration batch is found to be wrong, THEN a staff member with admin rights MUST be able to reverse the entire batch — setting all committed rows back to their pre-migration state. |
| R1-19 | WHEN a migration is reversed, THEN the reversal MUST be logged in the audit table with the actor's identity, timestamp, and the batch ID. |
| R1-20 | WHEN a batch is reversed, THEN the `external_id_map` entries created by that batch MUST also be removed, so a subsequent re-import is treated as a fresh import rather than matching against stale mappings. |

### 3.6 Data-problem report

| ID | Requirement |
|---|---|
| R1-21 | WHEN a migration batch completes (committed or partially committed), THEN the system MUST generate a structured data-problem report listing: every duplicate found, every missing required field, every unparseable date, and every row discarded by a reviewer. |
| R1-22 | WHEN the data-problem report is generated, THEN it MUST be downloadable as a structured file (CSV or PDF) by any admin or owner-role user for that school. |
| R1-23 | WHEN the data-problem report is presented in the UI, THEN it MUST be shown before the school is onboarded as live — it is part of the onboarding handoff, not a background artifact. |

### 3.7 Cost discipline

| ID | Requirement |
|---|---|
| R1-24 | WHEN a migration uses AI calls (e.g. for OCR, field matching, or natural-language column-name interpretation), THEN the total AI spend for a single migration MUST be tracked and MUST target staying under $10. If a migration batch's estimated cost would exceed $10 before any AI call is made, the system MUST warn the operator and require explicit confirmation to proceed. |

---

## 4. R2 — SIS: student, guardian & staff records

**Status:** AS-BUILT
**Tier gate:** Full School-OS and above. (Free is individual-teacher-only with no whole-school features — resolved 7 August 2026.)
**Double-entry eliminated:** A student's name, date of birth, guardian contact details, and enrolment status are entered once and read by every downstream module — attendance, gradebook, report cards, the parent portal, and any compliance return.

---

### 4.1 Core record types

| ID | Requirement |
|---|---|
| R2-01 | WHEN a student record is created, THEN it MUST store at minimum: first name, last name, date of birth, gender, enrolment status (`applicant`, `enrolled`, `withdrawn`, `alumnus`), and the school it belongs to. |
| R2-02 | WHEN a guardian record is created, THEN it MUST store: first name, last name, at least one contact method (email or phone), relationship type (mother, father, legal guardian, emergency contact, or custom), custody status, and contact priority order. |
| R2-03 | WHEN a staff record is created, THEN it MUST store: first name, last name, email, role within the school (`owner`, `admin`, `staff`), and the date they joined. |
| R2-04 | WHEN any of the above records are created or modified, THEN the change MUST be written to the audit log with actor identity and timestamp. |

### 4.2 Record–account decoupling

| ID | Requirement |
|---|---|
| R2-05 | WHEN a student, guardian, or staff record is created (including by migration), THEN the record MUST exist independently of any user login — a record and a login account are deliberately separate things. |
| R2-06 | WHEN a person who has a record but no login account later creates one, THEN their account MUST be linked to the pre-existing record, not create a duplicate. |

### 4.3 Guardian–student links

| ID | Requirement |
|---|---|
| R2-07 | WHEN a guardian is linked to a student, THEN only a user with `staff`, `admin`, or `owner` role at that school MAY create or modify that link — a guardian-role user MUST NOT be able to add themselves or anyone else as a guardian of any child. |
| R2-08 | WHEN a guardian–student link is created, THEN it MUST record: the guardian ID, the student ID, the relationship type, the custody status, and the contact priority. |
| R2-09 | WHEN the system needs to contact a student's guardians, THEN guardians MUST be returned in contact-priority order, not insertion order. |
| R2-10 | WHEN a guardian–student link is removed or modified, THEN the change MUST be logged in the audit table and MUST be reversible by an admin. |

### 4.4 Classes and enrolment

| ID | Requirement |
|---|---|
| R2-11 | WHEN a class is created, THEN it MUST belong to exactly one school, carry a human-readable name, optionally have a homeroom teacher, and an academic year or term scope. |
| R2-12 | WHEN a student is enrolled in a class, THEN an enrolment record MUST be created with a start date; an open end date MUST mean "currently enrolled." |
| R2-13 | WHEN a student is withdrawn from a class, THEN the enrolment record MUST be closed with an end date — the enrolment record itself MUST NOT be deleted. |
| R2-14 | WHEN a student's enrolment status changes (e.g. `enrolled` → `withdrawn`), THEN the change MUST be recorded in the audit log. |

### 4.5 Invitations and access

| ID | Requirement |
|---|---|
| R2-15 | WHEN a new person needs access to a school's data, THEN the only legitimate path MUST be an admin-created invite: an email address, a role, and a single-use cryptographically random token. |
| R2-16 | WHEN an invitee signs up using a valid token, THEN the system MUST grant exactly the role the invite specified — no more, no less — and the token MUST be invalidated immediately after use. |
| R2-17 | WHEN a new sign-up arrives without a valid invite token for a specific school, THEN the system MUST NOT attach that account to any existing school. |
| R2-18 | WHEN a person holds more than one relationship to Escolent (e.g. a teacher at School A who is also a parent at School B), THEN each relationship MUST be stored as a separate membership record — the account is shared; the role and school context are not. |

### 4.6 Data export

| ID | Requirement |
|---|---|
| R2-19 | WHEN a school with `owner` or `admin` access requests a full data export, THEN the system MUST produce a complete, machine-readable export of all records belonging to that school within 24 hours. |
| R2-20 | WHEN a school terminates its Escolent subscription, THEN the data export path MUST remain available for a minimum of 30 days after termination before any deletion occurs. |

---

## 5. R3 — Attendance

**Status:** AS-BUILT
**Tier gate:** Full School-OS and above. (Free is individual-teacher-only with no whole-school features — resolved 7 August 2026.)
**Primary users:** Teachers (daily register entry, phone-first); Deputy Head / Head (aggregate view); parents (read-only, own child only — via parent portal R9, not yet built)
**Double-entry eliminated:** Attendance is marked once per class per session and flows directly to aggregate reporting and the parent portal — it is never re-keyed into a separate management system.
**Hard performance target:** A full class register MUST be completable in under 10 seconds on a mid-range Android phone. This is a non-negotiable usability gate, not an aspiration — the attendance feature will be silently abandoned by teachers if it is slow.

---

### 5.1 Register entry

| ID | Requirement |
|---|---|
| R3-01 | WHEN a teacher opens the attendance screen for a class, THEN the system MUST present the full class roster for that session pre-loaded — a teacher MUST NOT have to search for students individually to mark a register. |
| R3-02 | WHEN a teacher marks a student's attendance status, THEN the system MUST support at minimum the states: `present`, `absent`, `late`, `excused_absent`, and `excused_late`. |
| R3-03 | WHEN a teacher submits a register, THEN the submission MUST be recorded with: class ID, session date, session period (morning/afternoon or a defined period label), the teacher's user ID, and a submitted-at timestamp. |
| R3-04 | WHEN the device has no internet connection at the time of submission, THEN the register MUST be queued locally and submitted automatically when connectivity is restored — the teacher MUST receive a clear "saved offline, will sync" indicator, not a failure message. |
| R3-05 | WHEN a register is submitted, THEN the system MUST prevent a second submission for the same class, date, and session period unless an amendment is explicitly opened (see R3-07). |

### 5.2 Conversational / free-text entry ("Ask Escolent")

| ID | Requirement |
|---|---|
| R3-06 | WHEN a teacher types or speaks a free-text attendance instruction (e.g. "Thabo and Sarah are absent today"), THEN the system MUST parse the instruction and propose matching students from the current class roster. |
| R3-07 | WHEN the conversational assistant matches a name to exactly one student in the current class roster, THEN it MUST apply the status to that student without further confirmation. |
| R3-08 | WHEN the conversational assistant cannot resolve a name to exactly one student (zero matches, or two or more possible matches), THEN it MUST surface the ambiguity to the teacher with the candidates listed — it MUST NOT silently pick one. |
| R3-09 | WHEN the conversational assistant proposes a set of status changes from a free-text input, THEN the teacher MUST be shown a summary of all proposed changes and confirm before they are applied — the assistant MUST NOT auto-submit the register. |

### 5.3 Amendments

| ID | Requirement |
|---|---|
| R3-10 | WHEN a teacher needs to change an already-submitted register entry, THEN the system MUST create an amendment record that stores: the original value, the new value, the reason (optional free text), and the amending user's ID and timestamp. |
| R3-11 | WHEN an amendment is created, THEN the original attendance record MUST NOT be overwritten — both the original and the amendment MUST be visible in the audit trail. |
| R3-12 | WHEN the effective attendance status for a student in a session is queried, THEN the system MUST return the most recent amendment if one exists, otherwise the original submission. |

### 5.4 Aggregate views

| ID | Requirement |
|---|---|
| R3-13 | WHEN a Deputy Head or admin views the attendance dashboard, THEN the system MUST show per-class and per-student attendance rates for a selectable date range. |
| R3-14 | WHEN a student's attendance rate for a rolling period falls below a configurable threshold (default: 80%), THEN the system MUST flag that student visually in the attendance dashboard. |
| R3-15 | WHEN attendance data is aggregated for reporting, THEN amendments MUST be reflected in the aggregated figures — aggregate views MUST NOT be based on original-only values. |

---

## 6. R4 — Gradebook

**Status:** AS-BUILT (mark entry). The following are explicitly NOT yet built and are scoped as CURRENT BUILD TARGET in R6: submission text storage, rubric/skill-tag tables, student-facing submission portal.
**Tier gate:** Full School-OS and above. (Free is individual-teacher-only with no whole-school features — resolved 7 August 2026.)
**Primary users:** Teachers (enter marks); Deputy Head (aggregate progress); Understanding Engine (R6) reads from it once built.
**Double-entry eliminated:** A mark is entered once and is what the report card, parent portal, and any compliance return reads directly — it is never re-keyed into a separate reporting tool.

---

### 6.1 Assignments

| ID | Requirement |
|---|---|
| R4-01 | WHEN a teacher creates an assignment, THEN it MUST store: title, instructions (optional), kind (`homework`, `classwork`, `project`, `assessment`, `test`, or custom label), points possible, due date, the class it belongs to, and the term it falls within. |
| R4-02 | WHEN an assignment is created, THEN a provenance field MUST record how it was created: `manual` (entered directly in Escolent) or `google_classroom` (synced in — reserved for the LMS-lite / Google Classroom sync integration in R12, not yet active). This field MUST be set and MUST NOT be nullable. |
| R4-03 | WHEN an assignment is edited after at least one submission has been graded, THEN the system MUST warn the teacher that existing grades were awarded under the previous assignment definition. |

### 6.2 Submissions and grading

| ID | Requirement |
|---|---|
| R4-04 | WHEN a submission is created for a student on an assignment, THEN it MUST support the lifecycle states: `not_submitted`, `submitted`, `graded`, `returned`, `resubmitted`. |
| R4-05 | WHEN a teacher grades a submission, THEN the grade record MUST store: numeric score, grade label (optional), grading status, the grading teacher's user ID, and graded-at timestamp. |
| R4-06 | WHEN two teachers attempt to grade or edit the same submission at the same time, THEN the system MUST detect the conflict using an optimistic concurrency check (e.g. a version counter or last-modified timestamp) and MUST reject the second write with a clear conflict error — it MUST NOT silently overwrite the first teacher's grade. |
| R4-07 | WHEN a grade is changed after it has been used in a report card, THEN the system MUST flag the report card as containing a stale grade reference until the report card is regenerated. |

### 6.3 What is explicitly not in the gradebook yet

The following gaps are named here precisely because they are the prerequisites for R6 (Understanding Engine). They are **not** present in the current schema and MUST be added as part of the R6 build:

| Gap | Notes |
|---|---|
| `submission_text` field on a submission | The student's actual written answer text — currently the mark exists but the prose it was given for has nowhere to live. |
| `work_kind` discriminator column | Indicates the type of work: `open_prose`, `multiple_choice`, `code`, `image`, `other` — needed so R6 can determine whether AI reasoning applies. |
| Rubric / skill-tag tables | No rubric, criteria, descriptor, or skill-taxonomy table exists yet. Building the full taxonomy is separately scoped and not part of R6 v1 — R6 v1 deliberately avoids needing it. |

---

### 6.4 Gradebook views

| ID | Requirement |
|---|---|
| R4-08 | WHEN a teacher views the gradebook for a class, THEN the system MUST show all assignments for the current term, with each student's submission status and grade in a grid view. |
| R4-09 | WHEN a Deputy Head views the gradebook overview, THEN the system MUST show per-class term averages and flag any class where fewer than 80% of students have a grade recorded for the current term's assessments. |
| R4-10 | WHEN a teacher or admin exports gradebook data, THEN the export MUST be in CSV format and MUST include student name, assignment title, score, grade label, and submission date for every graded submission in the selected scope (class + term). |

---

## 7. R5 — AI-drafted report-card generation

**Status:** AS-BUILT
**Tier gate:** Full School-OS and above
**Double-entry eliminated:** A teacher's own notes, typed once, become the report comment. No separate re-typing into a report template. Once the parent portal (R9) is built, no separate re-typing to surface it to a parent.

> **The non-negotiable rule this entire module is built around:** No AI-generated content about a child reaches a parent without a human staff member approving it first. This is architecturally enforced at the database layer — it is not a UI setting anyone can turn off.

---

### 7.1 Content state machine

Every piece of AI-generated content (a report-card comment) MUST pass through a three-state lifecycle enforced by a database trigger on every row change, for every connection, with no exceptions:

```
draft → approved → published
```

| ID | Requirement |
|---|---|
| R5-01 | WHEN AI generates a report-card comment, THEN it MUST be created in `draft` state. It MUST NOT be created in `approved` or `published` state under any circumstances, including background jobs and trusted backend connections. |
| R5-02 | WHEN a comment transitions from `draft` to `approved`, THEN the approving user MUST be a currently-active staff member at that school — a guardian-role user MUST NOT be able to approve, and the AI gateway MUST NOT be able to approve. |
| R5-03 | WHEN a comment reaches `approved` state, THEN it MAY be transitioned to `published` (visible in the parent portal) only by an explicit, separate publish action by an authorised staff member. |
| R5-04 | WHEN the body text of an `approved` comment is edited, THEN the comment MUST automatically revert to `draft` — an approval MUST NOT silently survive a subsequent, unreviewed edit. |
| R5-05 | WHEN the state machine is checked, THEN the transition rules MUST be enforced by a database trigger (not solely by application-layer code), so that the rule holds even if a bug in Escolent's own backend bypasses application checks. |

### 7.2 Approval race guard

| ID | Requirement |
|---|---|
| R5-06 | WHEN a teacher clicks "Approve" on a comment, THEN the approval request MUST include a hash or version token of the comment body the teacher was viewing at the time. |
| R5-07 | WHEN the approval is processed, THEN the system MUST verify that the stored comment body still matches the hash/token from the request — if the body has changed since the teacher opened the screen, the approval MUST fail with a clear error ("Comment changed since you opened it — please review again") and the comment MUST remain in `draft`. |

### 7.3 Generation

| ID | Requirement |
|---|---|
| R5-08 | WHEN a teacher initiates report-card comment generation for a student, THEN the system MUST use the teacher's own free-text notes for that student as the primary input to the AI prompt. |
| R5-09 | WHEN the prompt is constructed, THEN the system MUST include: the student's first name, the subject being reported on, and the school's configured house-style guidance (if set). |
| R5-10 | WHEN a prompt is sent to the AI, THEN it MUST be sent through the internal AI gateway (`ai.run(task, input)`) — no report-card generation code MUST import or call an AI provider SDK directly. |
| R5-11 | WHEN a comment is generated, THEN the `ai_content` record MUST store: the prompt version ID used, the model used, the generation timestamp, the raw output, and a reference to the AI call log entry. |

### 7.4 Prompt versioning and school customisation

| ID | Requirement |
|---|---|
| R5-12 | WHEN a prompt is stored, THEN it MUST be versioned with a unique version ID and stored in the `prompts` table — prompts MUST NOT be hardcoded in application code. |
| R5-13 | WHEN a school wants to customise the house-style wording for report-card generation, THEN the system MUST allow a per-school prompt override at the same prompt key — the school override MUST take precedence over the global default. |
| R5-14 | WHEN a report-card comment looks wrong or unexpected, THEN an admin MUST be able to look up which exact prompt version produced it from the AI call log — this lookup MUST always be possible, without contacting the engineering team. |

### 7.5 Evaluation harness

| ID | Requirement |
|---|---|
| R5-15 | WHEN the report-card generation prompt or model is changed, THEN an automated evaluation harness MUST be run against a fixed set of labelled examples (minimum 20) before the change is deployed to production. |
| R5-16 | WHEN the evaluation harness runs, THEN it MUST apply a two-tier check: (a) a zero-cost deterministic gate checking word count, absence of fabricated numeric data, absence of refusal markers, and presence of the student's name; and (b) a rubric-judge model scoring for groundedness, warmth, specificity, and tone. |
| R5-17 | WHEN the rubric-judge scores a batch, THEN the batch MUST achieve an average score of 0.85 or above to pass — a failing batch MUST block the prompt or model change from deploying. |
| R5-18 | WHEN the evaluation harness is run, THEN its results (pass/fail, per-example scores, and any failure reasons) MUST be stored and linked to the prompt version being evaluated — the history MUST be queryable. |

### 7.6 Cost tracking

| ID | Requirement |
|---|---|
| R5-19 | WHEN a report-card comment is generated, THEN the AI gateway MUST log: model name, input token count, output token count, cost in USD, latency in milliseconds, and the school ID (for per-school cost aggregation). |
| R5-20 | WHEN a teacher later edits and approves a comment (i.e. the AI output was corrected), THEN the log entry for that generation MUST be flagged `human_corrected: true` — this is the signal used to track quality degradation over time. |

### 7.7 Compiled report release

| ID | Requirement |
|---|---|
| R5-21 | WHEN all required comments for a class's report cycle have reached `approved` state, THEN an admin or Deputy Head MUST be able to trigger a compiled report for that class. |
| R5-22 | WHEN a compiled report is triggered, THEN the system MUST check that every required comment is in `approved` state before releasing — it MUST NOT silently skip students with unapproved or missing comments. |
| R5-23 | WHEN a compiled report is released, THEN it MUST transition all included comments to `published` state, making them visible in the parent portal (R9) once that module is built. |
| R5-24 | WHEN a compiled report is released to parents, THEN it MUST be immutable — subsequent edits to a comment body MUST create a new draft revision rather than silently altering a report a parent has already seen. |

---

---

## 8. R6 — Understanding Engine

**Status:** CURRENT BUILD TARGET
**Tier gate:** Add-on and above; also included in Full School-OS
**Rough size:** 14–18 engineering days
**⚠ UNVALIDATED:** No school has yet confirmed this is a felt need. It is a smaller, cheaper, faster-to-build bet than LTI/WhatsApp/Payments, and reversible if wrong — but it is still a bet, not a validated need.

**What it is, in plain terms.** Today when Escolent drafts a report-card comment, the only input is the teacher's own free-text notes. The Understanding Engine closes that gap for one specific, common kind of schoolwork — a student's own written answer to an open-ended question — so the AI's draft can be backed by real evidence ("this student's answer shows they confused X and Y," with the actual quoted sentence), not just the teacher's memory.

**What it deliberately does not do:**
- Talk to a student directly — teacher and parent only, always mediated.
- Reason about multiple-choice/auto-graded items (a statistical problem, not a language-reasoning one — routing it through an LLM here is the "AI bolted on for no reason" failure mode).
- Handle handwritten/scanned work, code, symbolic-math-only work, or images/diagrams.
- Use a rubric or skill/topic dimension — that schema does not exist yet; building it is separately scoped.
- Build a student-facing submission portal — students submit in Google Classroom; Escolent absorbs the record.

**Schema prerequisites (from R4 §6.3):** The `submission_text` field and `work_kind` discriminator column MUST be added to the submissions table before any Understanding Engine functionality can be built. These are listed in R4 explicitly; they are gating dependencies for every requirement in this section.

---

### 8.1 Scope of work the engine reasons about

| ID | Requirement |
|---|---|
| R6-01 | WHEN the Understanding Engine evaluates a submission, THEN it MUST only process submissions where `work_kind` is `open_prose` — short-answer responses, reflection prompts, and "explain your reasoning" answers. |
| R6-02 | WHEN a submission has `work_kind` of `multiple_choice`, `code`, `image`, or `other`, THEN the Understanding Engine MUST NOT attempt to generate a suggestion — it MUST return a clear "not applicable for this submission type" state, not a spinner that never resolves. |
| R6-03 | WHEN a submission has no text content (empty `submission_text`), THEN the engine MUST return a "no written content to analyse" state immediately, without making any AI call. |

### 8.2 Teacher-facing experience

| ID | Requirement |
|---|---|
| R6-04 | WHEN a teacher is grading a submission or writing a report comment, THEN they MUST be able to request an Understanding Engine suggestion for that submission via an explicit, teacher-initiated action — generation MUST NOT trigger automatically on submission turn-in. |
| R6-05 | WHEN an Understanding Engine suggestion is returned, THEN it MUST contain: (a) a plain-language judgement of whether the student's response shows genuine understanding or surface pattern-matching, (b) a confidence score, and (c) at least one verbatim quoted span from the student's own submission text as the evidence basis. |
| R6-06 | WHEN a suggestion is presented to the teacher, THEN it MUST be clearly labelled as a draft suggestion — the teacher MUST have three explicit options: accept as-is, edit before accepting, or discard entirely. |
| R6-07 | WHEN a teacher accepts or edits a suggestion, THEN the suggestion content MUST be made available as an optional additional input alongside the teacher's own notes when generating the report-card comment (R5-08) — it MUST NOT replace the teacher's notes or auto-populate the report card. |
| R6-08 | WHEN a teacher discards a suggestion, THEN no trace of it MUST appear in any parent-facing surface — discarded suggestions exist only in the teacher's working context and the audit/cost log. |

### 8.3 Evidence integrity

| ID | Requirement |
|---|---|
| R6-09 | WHEN a suggestion contains a quoted span as evidence, THEN the system MUST verify deterministically that the quoted span appears verbatim in the actual `submission_text` before the suggestion is shown to the teacher — a quoted span that does not appear verbatim in the source MUST cause the suggestion to be rejected and regenerated or flagged as failed. |
| R6-10 | WHEN the evidence check fails (quoted span not found in submission), THEN the teacher MUST be shown an error state explaining that the engine could not produce a verifiable suggestion for this submission — the teacher MUST NOT be shown a suggestion with unverified evidence. |

### 8.4 Caching and staleness

| ID | Requirement |
|---|---|
| R6-11 | WHEN a teacher requests a suggestion for a submission, THEN the system MUST check whether a valid cached suggestion exists for the current content of that submission before making an AI call. For **Full School-OS** submissions: the cache key is a hash of `submissions.submission_text`. For **Add-on-standalone** submissions: the cache key is `lti_submission_contexts.submission_text_hash` on the linked context row. In both paths, the cache lookup resolves to the same `submission_id` stable identifier — because R7-08's UPSERT on `(lti_registration_id, lti_user_id, lti_assignment_ref)` guarantees a repeated launch for the same student and assignment resolves to the same row, not a new one. |
| R6-12 | WHEN a valid cache hit exists, THEN the cached suggestion MUST be returned without a new AI call — this is both a cost control and a latency improvement. |
| R6-13 | WHEN the `submission_text` of a submission is edited after a suggestion has been generated, THEN the cached suggestion MUST be invalidated — a new request MUST trigger a fresh AI call against the updated text. |
| R6-14 | WHEN a suggestion has been approved but the underlying `submission_text` is subsequently changed, THEN the approved suggestion MUST be automatically reverted to `draft` and flagged as potentially stale — it MUST NOT remain in `approved` state silently against content it was not generated from. |

### 8.5 Entity resolution

| ID | Requirement |
|---|---|
| R6-15 | WHEN the engine resolves which student, class, and assignment a suggestion applies to, THEN this resolution MUST be deterministic and MUST NOT be left to the AI model to guess or infer. For **Full School-OS** schools: resolution is driven by database foreign keys — `submission.student_id` → `students`, `submission.assignment_id` → `assignments`. For **Add-on-standalone** schools: resolution is driven by the `lti_submission_context_id` FK to `lti_submission_contexts`, which was populated from the verified LTI launch (R7-08) — the student's host-platform `sub` claim and assignment context are the deterministic anchors, not any AI inference. In both paths the identity source is a verified, database-resident record, never a model guess. |
| R6-16 | WHEN entity resolution fails for any reason (e.g. the submission record cannot be found), THEN the engine MUST surface a clear error — it MUST NOT proceed with an ambiguous or assumed entity. |

### 8.6 Approval gate (same pattern as R5)

| ID | Requirement |
|---|---|
| R6-17 | WHEN an Understanding Engine suggestion is accepted by a teacher, THEN it MUST follow the same `draft → approved → published` state machine as report-card comments (R5-01 through R5-05), enforced by the same database trigger mechanism. |
| R6-18 | WHEN a suggestion reaches `published` state, THEN parent-facing surfaces MUST only ever show the teacher's own published sentence informed by that judgement — they MUST NOT expose the engine's internal classification labels (e.g. `genuine_understanding` vs `surface_pattern_matching`) directly to a parent. |

### 8.7 Evaluation harness (same methodology as R5)

| ID | Requirement |
|---|---|
| R6-19 | WHEN the Understanding Engine prompt or model is changed, THEN an automated evaluation harness MUST be run against a fixed set of human-labelled examples before the change is deployed. |
| R6-20 | WHEN the evaluation harness is built, THEN the labelling task MUST first measure inter-rater agreement between at least two independent human labellers on the `genuine_understanding` vs `surface_pattern_matching` judgement — using Cohen's Kappa (κ) as the agreement metric. If κ < 0.60 on the first constructed test batch of at least 50 examples, the understanding engine's core-service work MUST be halted: a κ below 0.60 indicates the distinction is not reliably perceivable by humans, which means no AI model can be meaningfully evaluated against it and any claimed accuracy figure would be noise. A κ of 0.60–0.79 is acceptable to proceed with documented caveats; κ ≥ 0.80 is the target for general availability. A second inter-rater check MUST be run against real pilot data (not just the constructed test corpus) before the Understanding Engine is made available to schools beyond the first pilot. |
| R6-21 | WHEN the harness runs a batch, THEN the results MUST be stored and linked to the prompt version — same requirement as R5-18. |

### 8.8 Cost tracking

| ID | Requirement |
|---|---|
| R6-22 | WHEN a suggestion is generated, THEN the AI gateway MUST log: model, input tokens, output tokens, cost, latency, school ID, and whether a human later corrected it — same fields as R5-19. |
| R6-23 | WHEN logging Understanding Engine calls, THEN the raw input (submission text) and raw output (suggestion) MUST NOT be stored verbatim in the AI call log — instead, a content hash MUST be logged alongside all cost/performance fields. The sensitive content MUST reside only on the suggestion's own, tightly access-controlled table. |

---

## 9. R7 — LTI Embed

**Status:** CURRENT BUILD TARGET — but gated on a technical spike
**Tier gate:** Add-on and above; also included in Full School-OS
**Rough size:** 5–7 engineering days for the embed itself, on top of a shared 5–6 day identity-resolution slice also needed by R8
**⚠ UNVALIDATED:** No school has asked for this. It is current build scope, but the spike prerequisite below must return a positive answer before any of the requirements in this section are implemented.

---

### 9.1 Mandatory prerequisite: the LTI spike

> **This is a hard gate. No requirement below this line may be implemented until the spike is complete and returns a positive answer.**

| ID | Requirement |
|---|---|
| R7-00 | BEFORE any LTI implementation work begins, THEN a time-boxed technical spike of 1–2 days MUST be run whose sole purpose is to answer: "Does a generic LTI 1.3 launch from at least one target host platform (Canvas, Google Classroom, or Moodle) carry enough context to retrieve the actual text of a student's submission, or does it require bespoke per-platform API work?" The spike result MUST be documented as a written finding. |
| R7-00a | IF the spike finds that retrieval of submission text requires custom, per-platform API work (the engineering team's own current expectation), THEN LTI implementation MUST be paused and the scope re-evaluated — the answer MUST NOT be "accept a bespoke integration for every platform." |
| R7-00b | IF the spike finds that the `ltijs` library's default MongoDB dependency cannot be replaced by a Postgres-backed alternative with a verified security posture, THEN the LTI surface MUST NOT be built at all — introducing a second, less-trusted datastore into an RLS-centric security architecture is not an acceptable trade-off. |

### 9.2 What LTI is and how it works

LTI (Learning Tools Interoperability) 1.3 is the current standard for embedding a third-party tool securely inside a host learning platform. Its core mechanism is a **launch**: a signed, cryptographically verified handoff from the host platform into Escolent, asserting the launching user's identity and role. Escolent is the **LTI Tool Provider**; the school's existing learning platform (Canvas, Google Classroom, etc.) is the **LTI Platform**.

### 9.3 Launch and identity resolution

| ID | Requirement |
|---|---|
| R7-01 | WHEN an LTI 1.3 launch request arrives, THEN Escolent MUST verify the JWT signature against the registered public key for that platform before doing anything else — an unverified or expired launch MUST be rejected with HTTP 401. |
| R7-02 | WHEN the launch JWT is verified, THEN Escolent MUST resolve the launching user to an existing Escolent identity by matching the LTI `sub` claim against a registered LTI identity binding for that school — the system MUST NOT trust any role or school claim in the JWT without first resolving a real, local identity. |
| R7-03 | WHEN no Escolent identity binding exists for the LTI `sub` claim, THEN the launch MUST be rejected with a clear error instructing the user to complete the binding flow from an authenticated Escolent web session — the system MUST NOT create a new Escolent account silently from an LTI launch. |
| R7-04 | WHEN the resolved identity is a student-role user, THEN the launch MUST be rejected — no Understanding Engine view is accessible to students under any host-platform role mapping, ever. Role enforcement MUST be applied against Escolent's own registration record, not a trusting read of the role claim the host platform sends. |
| R7-05 | WHEN an LTI session is established for a valid staff-role user, THEN a scoped, time-limited session token MUST be minted for that user and used for all subsequent requests within that launch context — the LTI launch token itself MUST NOT be used as an ongoing credential. |

### 9.4 Registration

| ID | Requirement |
|---|---|
| R7-06 | WHEN a school registers Escolent as an LTI tool in their platform, THEN the registration MUST be done manually by an Escolent admin on behalf of that school — there is no self-serve marketplace listing in v1. |
| R7-07 | WHEN a school's LTI registration is stored, THEN it MUST record: the platform's issuer URL, the platform's JWKS endpoint URL, the client ID assigned by the platform, the school ID in Escolent, and the registration timestamp. |

### 9.5 What the embed displays

| ID | Requirement |
|---|---|
| R7-08 | WHEN a valid staff-role LTI launch succeeds, THEN Escolent MUST attempt to display the Understanding Engine suggestion (R6) for the submission context provided in the launch. The launch MUST supply — or Escolent MUST retrieve immediately after launch using the host platform's API — the following to constitute a valid submission context: (a) the student's opaque host-platform user identifier (`sub` claim or equivalent, stored as `lti_user_id`), (b) a stable scalar assignment identifier (stored as `lti_assignment_ref` — extracted from the platform's canonical assignment ID, e.g. `resourceLinkId`; MUST be a plain text scalar, not a JSON blob), (c) the submission text (the student's actual written answer — subject to R12-11's verification gate for Classroom specifically; equivalent verification required for any other host platform), and (d) a `work_kind` signal (or a platform submission type from which `work_kind` can be derived). On receiving a launch, Escolent MUST perform two sequential UPSERTs: **First**, UPSERT `lti_submission_contexts` on the natural key `(lti_registration_id, lti_user_id, lti_assignment_ref)` — if a row with those three values already exists it MUST be updated in place (overwriting `submission_text`, `submission_text_hash`, `work_kind`, `updated_at`); if no row exists a new one MUST be inserted. This produces a stable `lti_submission_contexts.id`. **Second**, UPSERT a row in `submissions` on the natural key `(lti_submission_context_id)` — if a `submissions` row already references this context it MUST be updated in place (overwriting `submission_text`, `work_kind`); if no row exists a new one MUST be inserted with `student_id` NULL and `lti_submission_context_id` set to the context ID from the first UPSERT. This produces a stable `submissions.id` which is the cache anchor for R6-11. Both UPSERTs MUST be performed in a single database transaction so the two rows are always consistent. The stable `submissions.id` from this transaction is then used as the identity anchor for any suggestion generated during the session. If any of (a), (b), (c), or (d) cannot be resolved from the launch or the immediately-following API call, the embed MUST display a clear "submission context unavailable — cannot generate a suggestion" state rather than proceeding with incomplete data. |
| R7-09 | WHEN an Understanding Engine suggestion is displayed via the LTI embed, THEN the teacher MUST be able to initiate approval through a deep link into a full authenticated Escolent web session — they MUST NOT be able to approve content from within the embed itself. |
| R7-10 | WHEN grade passback is considered, THEN it MUST NOT be implemented in v1 — Escolent does not write grades back to the host platform. |
| R7-11 | WHEN the LTI embed is rendered, THEN it MUST degrade gracefully if the Understanding Engine has no suggestion for the current submission context — it MUST show a clear "no suggestion available" state, not an error or spinner that never resolves. |

### 9.6 Identity binding flow

| ID | Requirement |
|---|---|
| R7-12 | WHEN a staff member needs to bind their LTI identity to their Escolent account, THEN the binding flow MUST be initiated from an authenticated Escolent web/app session — it MUST NOT be possible to initiate or complete a binding from an inbound LTI launch alone. |
| R7-13 | WHEN a binding is created, THEN it MUST store: the Escolent user ID, the LTI platform issuer, the LTI `sub` claim, the school ID, and the binding timestamp. |
| R7-14 | WHEN a binding already exists for an LTI `sub` claim, THEN attempting to create a second binding for the same `sub` MUST be rejected — one LTI identity maps to exactly one Escolent account. |

---

## 10. R8 — WhatsApp Surface

**Status:** CURRENT BUILD TARGET — but gated on Meta's approval process
**Tier gate:** Add-on and above; also included in Full School-OS
**Rough size:** 5–7 engineering days, on top of the same shared 5–6 day identity-resolution slice as R7
**⚠ UNVALIDATED:** No school has asked for this. It carries a permanent, ongoing maintenance dependency — Meta can deprecate API versions or reclassify template categories on its own schedule.

---

### 10.1 Mandatory prerequisite: Meta business verification

> **This is a hard gate. No WhatsApp-specific implementation work may proceed until Meta's business verification and template approval process has cleared.**

| ID | Requirement |
|---|---|
| R8-00 | BEFORE any WhatsApp implementation is built, THEN Meta's WhatsApp Business Cloud API business verification MUST be completed and the required message templates MUST be approved by Meta. This process is entirely on Meta's timeline and cannot be accelerated by engineering effort. |
| R8-00a | WHEN planning the WhatsApp surface build, THEN only Meta's "Utility" template category MUST be used — no marketing or broadcast messaging of any kind is permitted. |

### 10.2 Phone number identity binding

| ID | Requirement |
|---|---|
| R8-01 | WHEN a user wants to use WhatsApp to interact with Escolent, THEN their phone number MUST be bound to exactly one Escolent identity through an explicit opt-in flow initiated from an authenticated Escolent web or app session — binding MUST NOT be established or changed in response to any inbound WhatsApp message. |
| R8-02 | WHEN a phone number resolves to more than one possible Escolent identity (e.g. a shared household phone, or a user who is both a guardian and a staff member at different schools), THEN the system MUST refuse to serve content via WhatsApp and MUST respond with a message directing the user to log in through the web/app instead. |
| R8-03 | WHEN a binding is stored, THEN it MUST record: the Escolent user ID, the E.164-formatted phone number, the school ID, the opt-in timestamp, and the IP/session from which the opt-in was initiated. |
| R8-04 | WHEN a user wants to remove their WhatsApp binding, THEN they MUST be able to do so from their authenticated Escolent web/app session — it MUST NOT be possible to unbind a phone number via an inbound WhatsApp message. |

### 10.3 Teacher queries

| ID | Requirement |
|---|---|
| R8-05 | WHEN a teacher sends a WhatsApp message to the Escolent bot, THEN the system MUST resolve the sending phone number to a verified Escolent staff identity before taking any action — if no binding exists, the system MUST reply with instructions to set up binding from the web. |
| R8-06 | WHEN a teacher query is resolved to a valid staff identity, THEN the system MUST identify the single student being asked about deterministically — if the query is ambiguous (zero matches or more than one student matches), THEN the system MUST reply with a disambiguation prompt and MUST NOT guess. |
| R8-07 | WHEN a teacher query successfully resolves to one student, THEN the system MUST return a summary drawn only from already-approved, already-published content for that student — it MUST NOT surface draft content, unapproved AI suggestions, or any content that has not passed the approval gate. |
| R8-08 | WHEN a teacher's query results in a suggestion that requires approval, THEN the system MUST send a deep link via WhatsApp directing the teacher to their authenticated Escolent session to complete the approval — a WhatsApp reply of any kind, including a quick-reply button, MUST NOT itself constitute approval. |
| R8-09 | WHEN a teacher query is for a class-level or topic-level summary, THEN the system MUST NOT process it — only single, named-student queries are in scope for v1. |

### 10.4 Parent queries

| ID | Requirement |
|---|---|
| R8-10 | WHEN a parent sends a WhatsApp message to the Escolent bot, THEN the system MUST resolve the sending phone number to a verified guardian identity before taking any action. |
| R8-11 | WHEN a parent query is resolved, THEN the system MUST return ONLY already-published, already-approved content for the guardian's linked child — draft content, unapproved suggestions, and any content not yet published MUST NOT be returned under any circumstances, zero exceptions. |
| R8-12 | WHEN a guardian is linked to more than one student, THEN the system MUST ask which child the parent is asking about before returning any content — it MUST NOT assume the most recent or first-linked child. |

### 10.5 The 24-hour messaging window

| ID | Requirement |
|---|---|
| R8-13 | WHEN the system needs to send a message to a user outside the 24-hour customer service window following that user's last inbound message, THEN the system MUST use only pre-approved Meta "Utility" templates — free-form replies outside that window are prohibited by Meta's policy and MUST NOT be attempted. |
| R8-14 | WHEN designing conversational flows for approval deep links (R8-08), THEN the design MUST assume the teacher's approval action will frequently occur outside the 24-hour window — the deep-link mechanism MUST work independently of the messaging window. |

### 10.6 Cost tracking

| ID | Requirement |
|---|---|
| R8-15 | WHEN a WhatsApp conversation or template message is sent, THEN the cost of that Meta API call MUST be logged separately from AI token costs — Meta charges per conversation/message and this is a distinct cost line that must be tracked per school. |
| R8-16 | WHEN any AI call is made to generate or retrieve content for a WhatsApp response, THEN it MUST go through the AI gateway and be logged identically to all other AI calls (R5-19 fields). |

---

---

## 11. R9 — Parent Portal + App

**Status:** NEXT TIER
**Tier gate:** Full School-OS and above
**Build dependency:** Requires R2 (guardian–student links), R3 (attendance), R5 (published report comments), and R11 (fee tracking) to have data worth displaying. Can be scaffolded before all of these are complete, but meaningful use requires them.
**Double-entry eliminated:** A published report, an attendance record, and a fee status are each entered once by staff and read directly by a parent — no separate parent-facing re-entry or re-formatting step.

> **Non-negotiable constraint:** A parent MUST NEVER see a draft or unapproved AI-generated comment about their own child. This MUST be enforced at the data layer (RLS + the approval-gate state machine from R5), not solely at the UI layer. The parent portal is a read path — the approval gate is what makes it safe.

---

### 11.1 Platform and connectivity

| ID | Requirement |
|---|---|
| R9-01 | WHEN the parent app is built, THEN it MUST be built as a React Native / Expo application — mobile-first, not a responsive web view wrapped in a shell. |
| R9-02 | WHEN the app is used on a slow or intermittent connection, THEN it MUST display the last successfully fetched data with a "last updated" timestamp rather than showing an indefinite spinner or blank screen. |
| R9-03 | WHEN a network request fails, THEN the app MUST show a clear, human-readable error state with a retry option — it MUST NOT fail silently or show a generic loading indicator that never resolves. |
| R9-04 | WHEN the app loads, THEN initial render of cached data MUST complete in under 2 seconds on a mid-range Android device on a 3G connection — this is a hard usability target, not a stretch goal. |

### 11.2 Isolation — a parent sees only their own child's records

| ID | Requirement |
|---|---|
| R9-05 | WHEN a guardian views any content in the parent app, THEN the system MUST only return content for students to whom that guardian is linked in the `student_guardians` table — content belonging to other families at the same school MUST be structurally inaccessible, not just hidden in the UI. |
| R9-06 | WHEN a guardian is linked to more than one student, THEN the app MUST allow them to switch between children — all content shown MUST update to reflect the selected child. |

### 11.3 Attendance feed

| ID | Requirement |
|---|---|
| R9-07 | WHEN a parent opens the attendance section, THEN the app MUST show their child's attendance status for today and a rolling 30-day history. |
| R9-08 | WHEN a student is marked absent or late on a given day, THEN the parent MUST see that status in their app — the display MUST reflect the effective status (i.e. the most recent amendment if one exists, per R3-12). |
| R9-09 | WHEN the school has not yet submitted a register for today, THEN the parent MUST see a clear "register not yet taken" state — MUST NOT display yesterday's status as today's. |

### 11.4 Published reports

| ID | Requirement |
|---|---|
| R9-10 | WHEN a report has been compiled and released by the school (R5-23), THEN it MUST appear in the parent's app under their child's reports section. |
| R9-11 | WHEN a parent views a report, THEN only `published` comments MUST be shown — draft and approved-but-not-released comments MUST NOT appear. |
| R9-12 | WHEN a parent views a report comment, THEN the comment MUST read as the teacher's own words — internal AI classification labels, model names, or confidence scores MUST NOT appear in any parent-facing view. |
| R9-13 | WHEN a report is released and visible to a parent, THEN it MUST be immutable from the parent's perspective — any subsequent teacher revision creates a new draft and goes through the approval flow again before it can replace the published version. |

### 11.5 Fee status

| ID | Requirement |
|---|---|
| R9-14 | WHEN a parent opens the fees section, THEN the app MUST show the current outstanding balance, a list of invoices (paid and unpaid), and the due date for any outstanding amount — drawing directly from the fee tracking data (R11). |
| R9-15 | WHEN the fee tracking module (R11) has not yet been enabled for a school (fee tracking is confirmed unbuilt as of 7 August 2026 — see §13), THEN the fees section MUST show a clear "not available" state rather than empty data that could be mistaken for a zero balance. Once fee tracking is built and enabled, this requirement becomes: WHEN fee tracking is enabled but no invoices have been created for a student yet, THEN the fees section MUST show "no invoices on record" rather than an empty balance that could be misread as zero owed. |
| R9-16 | WHEN payment processing (R11 payments) is not enabled for a school, THEN the fee status section MUST be read-only — no payment action of any kind MUST be surfaced. |

### 11.6 School–parent messaging

| ID | Requirement |
|---|---|
| R9-17 | WHEN a school sends a message to a guardian, THEN it MUST appear in the parent app's messaging inbox with the school's name, the sending staff member's role, and a timestamp. |
| R9-18 | WHEN a parent replies to a school message, THEN the reply MUST be routed to the school's staff messaging view — staff replies MUST NOT be automatically broadcast to all parents. |
| R9-19 | WHEN a message contains any content generated or influenced by AI, THEN it MUST follow the same approval gate as report comments (R5-01 through R5-05) before it reaches a parent's inbox. |

### 11.7 Push notifications

| ID | Requirement |
|---|---|
| R9-20 | WHEN a new report is published for a parent's child, THEN the parent MUST receive a push notification. |
| R9-21 | WHEN a student is marked absent for a session, THEN the parent MUST receive a push notification within 15 minutes of the register being submitted. |
| R9-22 | WHEN a parent has not enabled push notifications for the app, THEN the above events MUST still be visible within the app on next open — the notification MUST NOT be lost. |
| R9-23 | WHEN a parent opts out of push notifications, THEN the system MUST respect that preference — opted-out parents MUST NOT receive push notifications of any kind. |

---

## 12. R10 — Admissions Workflow

**Status:** NEXT TIER — first item in the scope-cut list if the team falls behind schedule
**Tier gate:** Full School-OS and above
**Build dependency:** Requires R2 (SIS) — an accepted applicant flows directly into an `enrolled` student record using the existing `enrollment_status` field.
**Double-entry eliminated:** An applicant's details, once captured during the application process, become the enrolled student's record directly — no re-entry at the point of acceptance.
**Priority note:** A school can operate its January term without a built-out admissions workflow. It cannot operate without the record spine, attendance, gradebook, and report cards. If schedule pressure forces a cut, admissions is cut first.

---

### 12.1 Application intake

| ID | Requirement |
|---|---|
| R10-01 | WHEN an admissions officer creates an application, THEN it MUST capture: applicant's full name, date of birth, gender, applying grade/year, guardian contact details, and any school-defined custom fields. |
| R10-02 | WHEN an application is created, THEN a student record with `enrollment_status` of `applicant` MUST be created in the SIS (R2) — the application and the student record are the same record, not duplicates. |
| R10-03 | WHEN an application is submitted, THEN the system MUST support document attachment (PDF and image formats) for required supporting documents (e.g. previous school reports, identity documents). |
| R10-04 | WHEN a document is attached to an application, THEN the document MUST be stored with: the document type label, the uploader's user ID, the upload timestamp, and a checksum for integrity verification. |

### 12.2 Application workflow

| ID | Requirement |
|---|---|
| R10-05 | WHEN an application exists, THEN it MUST support the following status transitions: `received → under_review → decision_made(offer | reject | waitlist) → accepted | declined`. |
| R10-06 | WHEN an admissions officer records a decision, THEN the decision MUST be logged with: the deciding staff member's user ID, the decision type, the decision date, and an optional notes field. |
| R10-07 | WHEN an application receives an `offer` decision and the applicant accepts, THEN the student's `enrollment_status` MUST be updated to `enrolled` in a single, atomic operation — no separate "create new student" step should be required. |
| R10-08 | WHEN an application is rejected or declined by the applicant, THEN the student record MUST be updated to `withdrawn` — the record MUST NOT be deleted. |

### 12.3 Document retention

| ID | Requirement |
|---|---|
| R10-09 | WHEN an application is closed (accepted, rejected, or declined), THEN the attached documents MUST be retained for a school-configurable retention period (default: 7 years) before they are eligible for deletion. |
| R10-10 | WHEN a document reaches the end of its retention period, THEN the system MUST notify the school's admin before deleting it — automatic silent deletion MUST NOT occur. |

### 12.4 Reporting

| ID | Requirement |
|---|---|
| R10-11 | WHEN an admissions officer views the admissions dashboard, THEN it MUST show: total applications by status, average time from application to decision, and the number of open applications past a configurable age threshold (default: 30 days). |

---

## 13. R11 — Fee Tracking & Payments

**Status:** NEXT TIER — split into two distinct sub-modules with different prerequisites
**Tier gate:** Fee tracking — Full School-OS and above. Payment-event unlock — Payments add-on, available on both Add-on and Full School-OS tiers.

> **Build status: CONFIRMED NOT BUILT** (verified 7 August 2026 — see §1.3 fee tracking note for full audit details). Both sub-modules below must be designed and built from scratch.

> **Critical distinction:** Fee tracking (§13.1–13.3) and payment processing (§13.4–13.6) are two entirely separate pieces of work. Fee tracking shows invoices and who has paid. Payment processing reacts to events from an external processor. Fee tracking MUST be built first — payment processing cannot exist without it.

---

### 13.1 Fee tracking — prerequisites

| ID | Requirement |
|---|---|
| R11-00 | BEFORE any payment-processing work (§13.4 onward) begins, THEN the fee tracking schema (invoices, payments received, balances) MUST be fully designed, reviewed by the staff-reviewer role, and built as its own separate project. Payment processing is blocked on this schema existing — it MUST NOT be designed as a side effect of building the webhook receiver. |

### 13.2 Invoices

| ID | Requirement |
|---|---|
| R11-01 | WHEN an invoice is created, THEN it MUST store: school ID, student ID, guardian ID (the responsible payer), description, total amount, currency, due date, and creation timestamp. |
| R11-02 | WHEN an invoice is created, THEN its initial status MUST be `unpaid`. |
| R11-03 | WHEN a payment is recorded against an invoice (whether manually by a Bursar or automatically by a payment event), THEN a payment record MUST be created storing: invoice ID, amount paid, payment date, payment method, and the actor who recorded it (staff user ID for manual; processor event ID for automated). |
| R11-04 | WHEN the total payments recorded against an invoice equal or exceed the invoice amount, THEN the invoice status MUST transition to `paid`. |
| R11-05 | WHEN a payment is recorded that results in a partial payment (amount paid < total amount), THEN the invoice status MUST remain `unpaid` with a visible outstanding balance — partial payments MUST NOT close an invoice. |

### 13.3 Bursar view

| ID | Requirement |
|---|---|
| R11-06 | WHEN the Bursar opens the fee dashboard, THEN it MUST show: a list of all invoices filterable by status (paid, unpaid, overdue), the total outstanding amount across the school, and any invoices past their due date. |
| R11-07 | WHEN an invoice is past its due date and unpaid, THEN it MUST be visually flagged as overdue in the Bursar's dashboard — no manual action from the Bursar should be required to surface overdue items. |
| R11-08 | WHEN the Bursar needs to reconcile fee payments, THEN the system MUST allow export of all invoice and payment data for a selected date range in CSV format. |

### 13.4 Payment processing — scope and constraint

> **Escolent never holds or moves money.** Escolent reacts to payment webhook events from an external processor. The processor (Peach Payments in v1) holds and moves funds; Escolent only updates its own records in response to verified events.

> **Open legal question — hard gate:** Before payment processing is sequenced for build, legal input MUST be obtained on whether relaying Peach Payments webhook data — even without holding funds — makes Escolent a regulated payments-facilitation party under applicable South African law. This question MUST be answered before engineering time is committed.

| ID | Requirement |
|---|---|
| R11-09 | WHEN a payment webhook is received from Peach Payments, THEN Escolent MUST verify the cryptographic signature on the webhook payload before parsing any content — an unverified webhook MUST be rejected with HTTP 401 and logged. |
| R11-10 | WHEN a webhook event is received, THEN the system MUST deduplicate on Peach's own event ID — processing the same event ID twice MUST NOT create duplicate payment records or duplicate access-unlock actions. |

### 13.5 Clean-match payment handling

| ID | Requirement |
|---|---|
| R11-11 | WHEN a payment event maps 1:1 to exactly one open invoice for the exact amount owed, THEN the system MUST classify it as a clean match and propose a single action: mark the invoice paid. This MUST be a deterministic, rules-based match — no AI call MUST be made for a clean-match case. |
| R11-12 | WHEN a clean-match action is proposed, THEN it MUST require explicit human approval from a user with `owner` or `admin` role before anything is applied — there is no auto-apply path, even for a clean match. |
| R11-13 | WHEN a clean-match action is approved, THEN before applying it the system MUST re-check that the invoice state has not changed since approval (e.g. a reversal arrived between approval and apply) — if the state has changed, the apply MUST be rejected and the approving user notified that circumstances changed. |

### 13.6 Ambiguous / anomalous payment handling

| ID | Requirement |
|---|---|
| R11-14 | WHEN a payment event does not cleanly match a single invoice (partial amount, amount matching multiple invoices, or a pattern deviating from a family's history), THEN the system MUST classify it as anomalous and route it to the AI reasoning path. |
| R11-15 | WHEN the AI reasoning path is invoked, THEN the model MUST be given: the fee schedule for the school, the family's payment history, and the incoming payment event details, and MUST produce a plain-language explanation of the anomaly and a proposed action for the Bursar to act on. |
| R11-16 | WHEN an AI-proposed action for an anomalous payment is presented, THEN it MUST require the same human approval flow as a clean-match action (R11-12 and R11-13). |
| R11-17 | WHEN an AI reasoning call is made, THEN it MUST go through the AI gateway and be logged with the same fields as all other AI calls. |

### 13.7 Access unlock

| ID | Requirement |
|---|---|
| R11-18 | WHEN a payment action is approved and applied, THEN the system MAY unlock a school-configured resource for the student (e.g. exam results access) — the specific unlock action MUST be configured by the school per invoice type, not hardcoded. |
| R11-19 | WHEN an access unlock is triggered, THEN it MUST be logged with: the invoice ID, the payment event ID, the approving user ID, the resource unlocked, and the timestamp. |
| R11-20 | WHEN a payment is subsequently reversed or charged back, THEN the system MUST detect the reversal event, revoke the previously-granted access, and notify the Bursar — it MUST NOT leave access open against a reversed payment. |

---

---

## 14. R12 — LMS-lite / Google Classroom sync

**Status:** NEXT TIER — schema plumbing exists (provenance field in assignments, `google_classroom` label reserved); no live integration built yet
**Tier gate:** Full School-OS only — R12 syncs data into Escolent's own `assignments`/`submissions` tables; not applicable to Add-on (standalone schools have no such tables). See §1.3 footnote ² and §1.5.
**Primary users:** Teachers who already run coursework through Google Classroom; the gradebook (R4) consumes the synced data
**Build dependency:** Requires R4 (Gradebook) tables, which already exist. The `google_classroom` provenance value in R4-02 is the pre-wired hook this module activates.
**Double-entry eliminated:** An assignment and its submissions, already entered once in Google Classroom, populate Escolent's gradebook without a teacher re-entering them a second time.

**What it does.** Absorbs, rather than competes with, the free learning platforms schools already use. A school keeps using Google Classroom for day-to-day coursework; Escolent syncs assignments and submissions in, one-way, so the record spine (gradebook, report cards, Understanding Engine) stays populated without a teacher re-entering anything that already exists in Classroom.

**What it explicitly does not do:**
- Two-way sync — this is Classroom → Escolent only, never Escolent → Classroom.
- Replace Classroom's authoring UI — teachers continue to create and manage coursework in Classroom.
- Build a student-facing submission portal inside Escolent — students submit in Classroom; Escolent absorbs the resulting record.

---

### 14.1 R12 — Google OAuth connection

| ID | Requirement |
|---|---|
| R12-01 | WHEN a school wants to enable Google Classroom sync, THEN an admin MUST be able to connect the school's Google Workspace account to Escolent via OAuth 2.0, scoped to the minimum permissions required to read Classroom courses, assignments, and submission metadata. |
| R12-02 | WHEN a Google OAuth token is stored, THEN it MUST be encrypted at rest and MUST NOT be logged or exposed in any error message or API response. |
| R12-03 | WHEN a Google OAuth token expires or is revoked, THEN the system MUST detect the failure on the next sync attempt, surface a clear re-authorisation prompt to an admin, and MUST NOT silently fail or leave stale data in the gradebook. |
| R12-04 | WHEN a school disconnects their Google Workspace account, THEN previously synced assignments and submissions MUST remain in Escolent with their `google_classroom` provenance label intact — disconnection MUST NOT delete synced data. |

### 14.2 R12 — Assignment sync

| ID | Requirement |
|---|---|
| R12-05 | WHEN sync runs for a connected school, THEN it MUST pull all active Classroom courses mapped to Escolent classes, and create or update assignment records in Escolent's `assignments` table with provenance set to `google_classroom`. |
| R12-06 | WHEN a Classroom assignment already exists in Escolent (matched by Classroom course ID + assignment ID), THEN the sync MUST update the Escolent record to reflect any title, due-date, or description changes — it MUST NOT create a duplicate. |
| R12-07 | WHEN a new Classroom assignment is synced for the first time, THEN the system MUST map it to the correct Escolent class using a school-configured Classroom-course-to-Escolent-class mapping — the mapping MUST be explicit, not assumed by name-matching. |
| R12-08 | WHEN a Classroom assignment is deleted in Classroom, THEN the corresponding Escolent assignment MUST be soft-deleted (R4 data is never physically destroyed) and flagged as `source_deleted` in its provenance metadata. |

### 14.3 R12 — Submission sync

| ID | Requirement |
|---|---|
| R12-09 | WHEN assignment sync runs, THEN Escolent MUST also sync submission metadata for each assignment: student identity, submission state (turned in, returned, etc.), and grade if one has been entered in Classroom. |
| R12-10 | WHEN a submission's `work_kind` can be determined from its Classroom type (e.g. a short-answer question maps to `open_prose`), THEN the `work_kind` field on the Escolent submission MUST be set accordingly — this is the prerequisite for the Understanding Engine (R6) to be able to analyse synced submissions. |
| R12-11 | **⚠ VERIFY BEFORE BUILDING.** WHEN implementing submission text sync, THEN the engineering team MUST first confirm against the live Google Classroom API (Courses.CourseWork.StudentSubmissions resource) or an authorised sandbox that short-answer question submissions expose the student's written text in a structured field (expected: `shortAnswerSubmission.answer`). This is plausible based on public API documentation but has not been verified against a real school's Classroom instance — it must be confirmed before R12-11 is treated as a MUST requirement. If the field is not reliably available: `submission_text` MUST be left null and `work_kind` MUST be set to `other` for affected submission types, the Understanding Engine will handle this gracefully via R6-02 ("not applicable"), and this requirement MUST be downgraded to a SHOULD. The spike result MUST be documented before any sync code for submission text is written. |
| R12-12 | WHEN the Classroom API does not expose submission text for a given submission type (e.g. file uploads, Google Docs links), THEN `submission_text` MUST be left null and `work_kind` MUST be set to `other` — the Understanding Engine will correctly return "not applicable" for these (R6-02). |

### 14.4 R12 — Provenance display

| ID | Requirement |
|---|---|
| R12-13 | WHEN a synced assignment or submission is displayed in the Escolent UI, THEN it MUST be clearly labelled as synced from Google Classroom — it MUST NOT appear indistinguishable from data entered directly in Escolent. |
| R12-14 | WHEN a teacher attempts to edit a synced assignment's core fields (title, due date, instructions) in Escolent, THEN the system MUST warn that the assignment is synced from Classroom and that changes made in Escolent may be overwritten on the next sync. |

### 14.5 R12 — Sync scheduling and reliability

| ID | Requirement |
|---|---|
| R12-15 | WHEN sync is configured, THEN it MUST run on a scheduled basis (minimum: once per hour during school hours) via a background job on Google Cloud Run — it MUST NOT run as a synchronous web request. |
| R12-16 | WHEN a sync job fails (network error, API quota exceeded, token expired), THEN the failure MUST be logged with the full error context, the school's admin MUST be notified, and the last successful sync timestamp MUST remain unchanged — a failed sync MUST NOT overwrite a previously clean sync state with partial data. |
| R12-17 | WHEN the Google Classroom API rate limit is approached, THEN the sync job MUST back off and retry with exponential backoff — it MUST NOT hammer the API and trigger a quota block that affects all schools. |

---

## 15. Non-functional requirements

These requirements apply across every module in this document. They are not optional polish — each one is a hard constraint the product must satisfy before any feature is considered done.

---

### 15.1 Security and tenant isolation

| ID | Requirement |
|---|---|
| NFR-SEC-01 | WHEN any table is created that holds school or student data, THEN Row-Level Security (RLS) MUST be enabled AND forced in the exact same database migration statement that creates the table — there MUST be no window, even for the length of one migration, where the table exists without RLS active. |
| NFR-SEC-02 | WHEN RLS is enabled on a table, THEN at least one RLS policy MUST be defined on that table before the migration completes — a table with RLS enabled but no policy is safe by default (Postgres denies all access), but it must be an intentional state, not an oversight. |
| NFR-SEC-03 | WHEN any row in a school-data table is read, inserted, updated, or deleted, THEN Postgres MUST evaluate the table's RLS policy before any application code processes the result — isolation is enforced by the database, never solely by application-layer filtering. |
| NFR-SEC-04 | WHEN a parent-role user queries any data, THEN the system MUST enforce a second layer of isolation: a parent can only see records for students linked to them in the `student_guardians` table, even though all students at the same school share the same `school_id`. |
| NFR-SEC-05 | WHEN a new table is created, THEN a composite foreign key MUST be used wherever a row in that table references a row in a parent table — the FK MUST enforce that both rows belong to the same school, not merely that the referenced row exists somewhere. |
| NFR-SEC-06 | WHEN an automated test suite runs on every CI push, THEN it MUST include behavioural isolation tests that: sign in as users from different schools and assert that cross-school data reads, inserts, updates, and links all fail; and sign in as a guardian and assert that another family's child's data is inaccessible. The test suite MUST pass on every push before a deployment proceeds. |
| NFR-SEC-07 | WHEN any surface has no normal logged-in Supabase session (a webhook receiver, an LTI launch handler, a WhatsApp message handler), THEN that surface MUST perform an explicit identity-resolution step before reading any tenant data — RLS alone does not protect these surfaces because `auth.uid()` is null for unauthenticated connections. |
| NFR-SEC-08 | WHEN a cryptographic signature is present on an inbound request (Peach Payments webhook, LTI 1.3 JWT, Meta webhook), THEN the signature MUST be verified before any payload content is parsed or acted upon — verification failure MUST result in HTTP 401 and a logged rejection. |
| NFR-SEC-09 | WHEN a school's subscription ends, THEN the school's data MUST remain accessible to that school for a minimum of 30 days for export purposes before any deletion pipeline can run. |
| NFR-SEC-10 | WHEN any deletion of school data is scheduled, THEN it MUST require explicit confirmation from an owner-role user at that school — no automated, silent deletion of a live school's data MUST occur. |

---

### 15.2 AI safety — teacher always in the loop

| ID | Requirement |
|---|---|
| NFR-AI-01 | WHEN any AI-generated content about a child is created, THEN it MUST be created in `draft` state and MUST pass through a human staff member's explicit approval before it reaches `published` state or becomes visible to a parent — this applies to report-card comments, understanding-engine suggestions, and any future AI-generated content type. |
| NFR-AI-02 | WHEN the approval gate is implemented, THEN it MUST be enforced by a database trigger, not solely by application-level code — the trigger fires on every attempted row change for every connection with no exceptions. |
| NFR-AI-03 | WHEN every AI call is made, THEN it MUST go through the internal gateway function `ai.run(task, input)` — no file outside the gateway module MUST import or call an AI provider's SDK directly. This MUST be enforced by a lint rule, not just convention. |
| NFR-AI-04 | WHEN prompts are authored, THEN they MUST be stored versioned in the `prompts` database table — prompts MUST NOT be hardcoded in application code. This ensures prompt changes do not require a code deploy and every piece of AI content stays traceable to the exact prompt version that produced it. |
| NFR-AI-05 | WHEN Escolent's AI provider changes, THEN the change MUST require modifying only the gateway module — no other file in the codebase MUST need to change for a provider swap. |
| NFR-AI-06 | WHEN AI-generated content about a student's understanding or performance is displayed to a parent, THEN it MUST be presented as the teacher's own published sentence — raw model output, internal classification labels, and confidence scores MUST NOT be exposed to parent-facing surfaces. |
| NFR-AI-07 | WHEN a feature is proposed that could be solved by a deterministic rules engine at zero marginal cost (e.g. multiple-choice grading, clean-match payment reconciliation), THEN an LLM call MUST NOT be used for that case — AI is applied only where it provides genuine reasoning over unstructured or ambiguous evidence. |
| NFR-AI-08 | WHEN Escolent uses a customer's data to train or fine-tune any AI model, THEN that MUST be treated as a company-ending violation of trust. Customer data MUST NEVER be used to train AI models, ever, under any circumstances. |

---

### 15.3 AI cost discipline

| ID | Requirement |
|---|---|
| NFR-COST-01 | WHEN any AI feature is designed, THEN it MUST state its own cost arithmetic (estimated tokens per call × model cost per token × expected call frequency per student per year) before the feature is considered ready for build — a feature without a stated cost estimate MUST NOT be greenlit. |
| NFR-COST-02 | WHEN all AI features in production are considered together, THEN the total AI cost per student per year, all-in, MUST stay under $2. This is a hard constraint tracked through the AI call log, not an aspirational target. |
| NFR-COST-03 | WHEN an AI call is made, THEN the AI gateway MUST log: model name, input token count, output token count, calculated cost in USD, latency in milliseconds, school ID, feature name/task, and a `human_corrected` boolean updated if a human later edits the output. |
| NFR-COST-04 | WHEN a model call can be avoided by serving a valid cached result (as in R6-11 through R6-13), THEN the cached result MUST be served — unnecessary AI calls MUST NOT be made. |
| NFR-COST-05 | WHEN selecting a model for a given task, THEN the least expensive model that meets the quality bar for that task MUST be used — Haiku (or equivalent cheapest tier) is the default; a more expensive model requires explicit justification in the feature spec. |
| NFR-COST-06 | WHEN a prompt or system instruction is repeated across multiple calls (e.g. a school's house style, a rubric, a syllabus), THEN prompt caching MUST be used — cached reads cost approximately one tenth of a fresh read and this difference is significant at scale. |
| NFR-COST-07 | WHEN a task does not require an immediate response (e.g. overnight report-card batch generation), THEN the Batch API (50% cheaper, asynchronous) MUST be used in preference to the synchronous API. |

---

### 15.4 Performance targets

| ID | Requirement |
|---|---|
| NFR-PERF-01 | WHEN a teacher marks a full class register on a mid-range Android phone, THEN the entire operation — from opening the register to submitted confirmation — MUST complete in under 10 seconds. This is a hard usability gate. |
| NFR-PERF-02 | WHEN the parent app loads on a mid-range Android device on a 3G connection, THEN the first meaningful render of cached data MUST complete in under 2 seconds. |
| NFR-PERF-03 | WHEN a school's real data is migrated into Escolent, THEN the migration — from file upload to a usable, confirmed system — MUST be completable within 72 hours. |
| NFR-PERF-04 | WHEN the product is deployed to a school with up to 2,000 enrolled students, THEN all core flows (attendance, gradebook reads, report-card generation, dashboard views) MUST perform within the targets above without requiring per-school infrastructure changes. |
| NFR-PERF-05 | WHEN the AI call log table is queried for time-windowed reporting at 2,000-student scale, THEN the query MUST use an index on the timestamp column — a full table scan on this query MUST be considered a performance bug. |

---

### 15.5 Data protection and compliance

| ID | Requirement |
|---|---|
| NFR-DATA-01 | WHEN real student data is stored, THEN it MUST reside in a Postgres database hosted in the EU region via Supabase — no real student data MUST be written to a non-EU datastore. |
| NFR-DATA-02 | WHEN the product handles personal data of South African residents, THEN it MUST comply with POPIA (Protection of Personal Information Act) — including lawful basis for processing, data subject rights (access, correction, deletion), and breach notification to the Information Regulator and affected data subjects **as soon as reasonably possible** after becoming aware of a compromise. Note: POPIA does not specify a fixed hour window — "as soon as reasonably possible" is the statutory standard. Building to GDPR's stricter 72-hour target (NFR-DATA-03) is acceptable as a single internal operational target, but this requirement MUST NOT be documented or stated to regulators as if South African law mandates 72 hours — it does not. |
| NFR-DATA-03 | WHEN the product handles personal data of EU residents or is hosted in the EU, THEN it MUST comply with GDPR — including data processing agreements, the right to erasure, data portability, and breach notification to the supervisory authority **within 72 hours** of becoming aware of the breach (Article 33 GDPR). Where both POPIA and GDPR apply, the stricter 72-hour GDPR clock governs the operational response timeline, but breach notifications to South African and EU authorities MUST be filed separately under their respective regimes. |
| NFR-DATA-04 | WHEN additional regulatory regimes are required (e.g. US FERPA), THEN they MUST be addable to the compliance rule set without rewriting the data-protection architecture — the architecture MUST be extensible by design, not hardcoded to only POPIA and GDPR. |
| NFR-DATA-05 | WHEN real children's data is involved, THEN it MUST NEVER touch a development or testing environment — development MUST use synthetic data only; staging MAY use synthetic data plus, eventually, one consenting pilot school under a signed data-processing agreement. |
| NFR-DATA-06 | WHEN a synthetic-school generator is used in development, THEN it MUST produce realistic but entirely fabricated data — the generator exists specifically so the team never has a reason to reach for real data during development or debugging. |
| NFR-DATA-07 | WHEN a school's real data is first migrated, THEN a signed data-processing agreement MUST exist between Escolent and the school before any real record enters the production database. |
| NFR-DATA-08 | WHEN a school wishes to leave Escolent, THEN a complete, machine-readable export of all their data MUST be producible on demand — "you can leave any time and take everything with you" is a contractual and technical commitment, not a marketing claim. |
| NFR-DATA-09 | WHEN a data breach or security incident is detected, THEN the response process defined in the breach-response plan MUST be followed — the plan MUST exist, be documented, and be tested before the first real school is onboarded. |

---

### 15.6 Audit and soft deletes

| ID | Requirement |
|---|---|
| NFR-AUDIT-01 | WHEN any record in any spine, AI, or financial table is changed, THEN a row MUST be written to the audit log capturing: table name, record ID, the change type (insert/update/delete), the before and after values, the acting user ID, and the timestamp. |
| NFR-AUDIT-02 | WHEN the audit log is queried, THEN NOBODY — including Escolent's own trusted backend connections — MUST be able to update or delete an audit log entry. This MUST be enforced three independent ways: no RLS policy permits update/delete; the database role used by the application has the update/delete permission separately revoked; a trigger unconditionally rejects any attempted update or delete on the audit table. |
| NFR-AUDIT-03 | WHEN the audit log grows, THEN it MUST be partitioned by month from the first day of operation — retrofitting partitioning to an unpartitioned table at scale is significantly more disruptive than doing it from the start. |
| NFR-AUDIT-04 | WHEN any row in any data table is "deleted", THEN it MUST be soft-deleted: a `deleted_at` timestamp MUST be set, and the row MUST remain in the database. Physical deletion MUST NOT occur as a routine operation. |
| NFR-AUDIT-05 | WHEN an RLS policy is written for a table that uses soft deletes, THEN the policy MUST explicitly filter out rows where `deleted_at IS NOT NULL` — relying on the column existing without the policy checking it is not sufficient and MUST be treated as a bug. |
| NFR-AUDIT-06 | WHEN backups are configured, THEN they MUST be tested against a real restore to a dev/staging environment before the product goes live with any real school — "the backup exists" is not sufficient; "we have actually restored from it and timed the process" is the gate. |

---

### 15.7 Internationalisation (i18n) architecture

| ID | Requirement |
|---|---|
| NFR-I18N-01 | WHEN any UI string is written, THEN it MUST be externalised into a localisation key-value store (e.g. JSON locale files, i18n library) — hardcoded English strings MUST NOT appear in component code. |
| NFR-I18N-02 | WHEN any AI prompt template is written, THEN it MUST be parameterisable by language — the prompt system MUST support a `language` parameter so that the same task can request output in English or French without requiring a separate hardcoded prompt for each language. |
| NFR-I18N-03 | WHEN the French (Francophone Africa) locale is not yet built, THEN the architecture MUST degrade gracefully to the English locale — the app MUST NOT crash or show missing-key errors when a translation is absent. |
| NFR-I18N-04 | WHEN date, time, number, and currency values are displayed, THEN they MUST be formatted using the locale-aware formatting of the user's configured locale — hardcoded format strings (e.g. `MM/DD/YYYY`) MUST NOT be used. |

---

### 15.8 Reliability and error handling

| ID | Requirement |
|---|---|
| NFR-REL-01 | WHEN any UI screen is built, THEN it MUST implement all four states: empty (no data yet), loading (data being fetched), error (fetch failed), and full (data present) — a screen that shows nothing when data is absent or missing MUST be treated as incomplete. |
| NFR-REL-02 | WHEN an error state is shown, THEN it MUST explain what went wrong in plain language and offer a recovery action (retry, go back, or contact support) — a blank screen or generic "something went wrong" with no path forward is not acceptable. |
| NFR-REL-03 | WHEN an offline-capable feature (attendance register) fails to sync, THEN the failure MUST be surfaced to the user clearly with a "saved locally, will sync when reconnected" message — silent failure MUST NOT occur. |
| NFR-REL-04 | WHEN a background job (migration processing, batch report generation) fails, THEN the failure MUST be logged with the full error context and the operator MUST be notified — silent background job failures MUST NOT occur. |

---

---

## 16. Data model summary

This section describes the intended shape of the database: the key tables, their relationships, and the tenant-isolation pattern every table must follow. It is a summary — full column-by-column DDL belongs in the database migration files, not here, where it would risk drifting out of sync.

---

### 16.1 The tenant-isolation pattern (applied to every table)

Every table that holds school or student data follows this pattern without exception:

1. **`school_id` on every row.** Almost every table carries a `school_id` column that is a foreign key to the `schools` table. It is deliberately repeated even where it could be looked up through a parent row — a direct, indexed equality check on every table is faster and simpler than a multi-table join on every query, forever.

2. **Composite foreign keys.** Where a row in table B references a row in table A, the FK must enforce `(a_id, school_id)` — not just `(a_id)`. This makes cross-tenant links structurally impossible to insert, independent of RLS. It is a second, independent layer of protection underneath the policy layer.

3. **RLS enabled and forced.** Every table has RLS both enabled and forced in the same migration statement that creates it. "Forced" closes the hole where Postgres's table owner (including some administrative connections) would otherwise be able to skip RLS policies.

4. **Soft deletes.** Every table has a `deleted_at` timestamptz column. Physical deletion is not a routine operation. RLS policies on soft-delete tables must explicitly filter `WHERE deleted_at IS NULL`.

5. **Provenance fields.** AI-generated content tracks the exact prompt version, model, and call log entry that produced it. Imported records track the source system and original external ID. When something looks wrong, the origin is always answerable.

---

### 16.2 Table groups

#### Area 1 — The spine

| Table | Purpose |
|---|---|
| `schools` | The root table. No `school_id` column — it *is* the school. Every other table's `school_id` points here. |
| `memberships` | Join table: which user has which role (`owner`, `admin`, `staff`, `guardian`) at which school. One person can have multiple memberships across different schools. |
| `students` | Core student record: name, DOB, gender, `enrollment_status` (`applicant`, `enrolled`, `withdrawn`, `alumnus`), `school_id`. |
| `guardians` | Guardian contact records: name, contact details, `school_id`. |
| `staff` | Staff records: name, email, role, `school_id`. |
| `student_guardians` | Tightly access-controlled link table. Relationship type, custody status, contact priority. Only staff/admin/owner can write. Composite FK: `(student_id, school_id)` + `(guardian_id, school_id)`. |
| `classes` | A named class belonging to a school, optionally with a homeroom teacher, scoped to an academic year/term. |
| `enrolments` | Which student is in which class and for how long. Open `end_date` = currently enrolled. Records are closed, not deleted, on withdrawal. |
| `invites` | Single-use invite tokens: email, role, school_id, token (random, hashed), used_at timestamp. |

#### Area 2 — Attendance

**Corrected 7 August 2026 (repository audit):** this area previously documented `attendance_sessions` and `attendance_amendments`. The actual, live tables are named `attendance_registers` and `attendance_register_amendments`. Renamed below to match the real schema — the code is correct; the earlier version of this document was not.

| Table | Purpose |
|---|---|
| `attendance_registers` | One record per class per session per day: class_id, session date, period label, submitting teacher, submitted_at. |
| `attendance_marks` | One record per student per session: student_id, session_id (references `attendance_registers`), status (`present`, `absent`, `late`, `excused_absent`, `excused_late`). |
| `attendance_register_amendments` | Amendment trail: original mark ID, original value, new value, reason, amending user, amended_at. Never overwrites the original mark. |

#### Area 3 — Gradebook

**Corrected 7 August 2026 (repository audit):** this area previously documented a separate `grades` table. There is no such table, and there never was meant to be one — grade fields live directly on `submissions`. This is a deliberate architecture decision ("Decision A," recorded in the header comment of `supabase/migrations/20260727120000_gradebook.sql`) that predates this document: a manually-entered mark is not a new table, it is one `assignments` row (the gradeable thing) plus one `submissions` row per student (the actual score). The report generator and the gradebook both read `submissions` directly — there is exactly one read path for "what did this student score," which is the reasoning the decision was made under. The code is correct; the earlier version of this document was not.

| Table | Purpose |
|---|---|
| `assignments` | Title, instructions, kind, points possible, due date, class_id, term, provenance (`manual` or `google_classroom`). |
| `submissions` | The one grade-bearing table — student + assignment pairing carrying both the submission lifecycle and the mark itself. Lifecycle state; `score` (numeric) and `grade_label` (free text, for symbolic marks) as the grade fields themselves; `grade_status` (`ungraded`, `draft`, `final`); `graded_by` and `graded_at`. Concurrency control uses the row's own `updated_at` as an optimistic-concurrency token (a save's `WHERE` clause requires `updated_at` to still match the value it was read with) rather than a separate version counter column — same effect, one fewer column. Also carries `submission_text` (open prose answer — added as part of R6 build) and `work_kind` discriminator (added as part of R6 build). **Identity field:** `student_id` is nullable. For Full School-OS schools it carries a FK to Escolent's own `students` table (enforced with a composite FK including `school_id` when populated — see NFR-SEC-05 note in §1.5). For Add-on-standalone schools there is no local student record; instead the submission carries an `lti_submission_context_id` FK to `lti_submission_contexts` (see Area 7) which holds the identity and submission text surfaced by the LTI launch. Exactly one of `student_id` or `lti_submission_context_id` MUST be non-null on any submission row. |

#### Area 4 — AI

| Table | Purpose |
|---|---|
| `prompts` | Versioned, keyed prompt templates. Global default + optional per-school overrides. Never hardcoded in application code. |
| `ai_generations` | Log of every AI call: model, input tokens, output tokens, cost USD, latency ms, school_id, task/feature name, human_corrected boolean. For Understanding Engine calls: logs a content hash, not the raw sensitive text. |
| `ai_content` | The actual generated content (report-card comments, understanding-engine suggestions). Carries the `draft → approved → published` state machine. Approval enforced by database trigger. Fields: content body, status, approver_id, approved_at, published_at, prompt_version_id, generation_id. **Identity:** `student_id` is nullable (same dual-path as `submissions`, populated for Full School-OS, null for Add-on-standalone where identity comes from `lti_submission_contexts`). `submission_id` FK (when applicable) provides the link to the originating submission and its identity context. |

#### Area 5 — Ingestion (Migration Agent)

| Table | Purpose |
|---|---|
| `import_batches` | One record per migration run: school_id, source file reference, status, operator_id, created_at. |
| `import_rows` | One record per source row: batch_id, raw source values (JSON), proposed mapping (JSON), confidence flag, quarantine reason, status (`pending`, `ready`, `quarantined`, `discarded`, `committed`). |
| `external_id_map` | Maps old-system IDs to Escolent record IDs: source_system, external_id, escolent_table, escolent_id, school_id. Prevents re-import duplicates. |

#### Area 6 — Audit

| Table | Purpose |
|---|---|
| `audit_events` | Append-only. Table name, record ID, change type, before/after JSON snapshot, actor user ID, timestamp. Partitioned by month from day one. Three independent locks prevent any update or delete — ever, by anyone, including trusted backend connections. |

#### Area 7 — LTI (added when R7 is built)

| Table | Purpose |
|---|---|
| `lti_registrations` | Platform issuer URL, JWKS endpoint, client_id, school_id, `platform_name` (human-readable name of the host platform — e.g. "Canvas", "Google Classroom", "Moodle"; used by UE-08's binding flow copy so the teacher sees "Connect your Google Classroom account" rather than a raw issuer URL), registered_at. |
| `lti_identity_bindings` | Maps a **staff member's** LTI `sub` claim + platform issuer to an Escolent user ID and school_id. One-to-one: one LTI identity maps to exactly one Escolent staff account. Used for teacher identity resolution on launch (R7-02). |
| `lti_submission_contexts` | Captures the **student identity and submission content** surfaced by an LTI launch for Add-on-standalone schools — schools that have no local Escolent student records. Fields: `id`, `school_id`, `lti_registration_id` (which platform this came from), `lti_user_id` (the student's `sub` claim from the host platform — opaque identifier, never a name), `lti_assignment_ref` (a single stable scalar `text` identifier for the specific assignment/activity on the host platform — extracted from the platform's canonical assignment ID, e.g. the `resourceLinkId` claim in LTI 1.3; stored as plain `text`, not JSON, so the unique constraint is reliable regardless of how the platform serialises the same reference across launches), `display_label` (a human-readable label for the teacher's UI — e.g. "Student from Classroom", never personally identifying unless the host platform provides it and the school has consented), `submission_text`, `submission_text_hash` (SHA-256 of `submission_text` — the cache key used by R6-11 through R6-14 for Add-on-standalone submissions), `work_kind`, `assignment_context` (the host platform's full assignment/activity payload, JSONB — kept for auxiliary context and debugging; **not part of the unique key**), `created_at`, `updated_at`. **Natural key / deduplication:** `UNIQUE (lti_registration_id, lti_user_id, lti_assignment_ref)` — three scalar columns, no JSON in the constraint. `lti_assignment_ref` MUST be extracted and normalised to a plain text identifier before storage; it MUST NOT be stored as a serialised JSON blob, specifically so the constraint behaves identically regardless of how the host platform serialises the same assignment reference across different launches. Every write in R7-08 MUST be an UPSERT on this natural key: if a row with the same `(lti_registration_id, lti_user_id, lti_assignment_ref)` already exists, the existing row MUST be updated in place (overwriting `submission_text`, `submission_text_hash`, `work_kind`, `updated_at`); if no row exists a new one MUST be inserted. A repeated LTI launch for the same student and assignment therefore always resolves to the same `id`, keeping all FK references from `submissions` and `ai_content` stable, and ensuring the cache keyed on `submission_text_hash` (R6-11) is invalidated correctly when content changes rather than silently bypassed by a new row. RLS enforces `school_id` isolation identically to all other tables. **No cross-tenant student identity is ever inferred or stored — each context record is scoped to the school whose LTI registration produced the launch.** |

#### Area 8 — WhatsApp (added when R8 is built)

| Table | Purpose |
|---|---|
| `whatsapp_bindings` | E.164 phone number, user_id, school_id, opt_in_timestamp, opt_in_session_id. One-to-one: one phone number maps to exactly one Escolent identity per school context. |

#### Area 9 — Fees and Payments (added when R11 is built)

| Table | Purpose |
|---|---|
| `invoices` | school_id, student_id, guardian_id, description, amount, currency, due_date, status (`unpaid`, `paid`, `overdue`, `voided`). |
| `invoice_payments` | invoice_id, amount_paid, payment_date, method, actor_user_id (for manual) or processor_event_id (for automated). |
| `payment_events` | Raw inbound webhook payloads from Peach Payments: event_id (used for deduplication), signature_verified boolean, raw_payload JSON, received_at. |
| `payment_actions` | Proposed actions derived from payment events: event_id, action_type, invoice_id, proposed_by (AI or rules), status (`pending_approval`, `approved`, `applied`, `rejected`), approver_id, approved_at, applied_at, snapshot_at_approval JSON. |

#### Area 10 — Admissions (added when R10 is built)

| Table | Purpose |
|---|---|
| `applications` | Linked to a `students` record (same record, `enrollment_status = applicant`). Status workflow field, applying_grade, school_id. |
| `application_documents` | document_type, storage_reference, uploader_id, uploaded_at, checksum, retention_until. |
| `application_decisions` | application_id, decision (`offer`, `reject`, `waitlist`, `accepted`, `declined`), deciding_staff_id, decision_date, notes. |

---

### 16.3 Relationship diagram (prose form)

- A `school` has many `memberships`, `students`, `guardians`, `staff`, `classes`, `invites`, and all operational data.
- A `membership` links one user account to one school in one role — the same user account can have memberships at multiple schools.
- A `student` belongs to one school, has one `enrollment_status`, can be in many `enrolments` (one per class), and is linked to guardians through `student_guardians`.
- A `guardian` belongs to one school and is linked to students through `student_guardians`. The link, not the guardian record, carries the relationship metadata.
- An `enrolment` links one student to one class with a date range. Closing the enrolment (setting `end_date`) is the withdrawal record.
- An `assignment` belongs to one class. A `submission` links one student to one assignment and carries that student's work. For Full School-OS schools, the submission carries a non-null `student_id` FK. For Add-on-standalone schools, `student_id` is null and the submission instead carries an `lti_submission_context_id` FK to `lti_submission_contexts`. Exactly one of these identity fields is non-null on any given submission.
- An `ai_content` record (report comment or understanding-engine suggestion) references the `prompt` version that generated it, the `ai_generation` log entry, and carries its own approval state. Its identity follows the same dual path as `submissions`: `student_id` for Full School-OS, resolved via `submission_id` → `lti_submission_context_id` for Add-on-standalone.
- An `audit_event` references any table and any record — it is a cross-cutting append-only log, not a child of any specific table.

---

---

## 17. Definition of Done, prerequisites & open items

---

### 17.1 Definition of Done — applies to every feature in this document

A feature is not done when it is built. It is done when every item in this checklist is true:

| # | Gate |
|---|---|
| 1 | A spec exists that states explicitly what is OUT of scope for this feature — not just what is in. |
| 2 | A design exists covering all four UI states: empty, loading, error, and full. |
| 3 | Code has tests on every path that touches a grade, mark, attendance record, or student record. |
| 4 | Every new database table holding student data has RLS enabled and forced, a policy defined, and the policy verified by the automated RLS check (NFR-SEC-06). |
| 5 | Every AI call in the feature goes through the gateway (`ai.run(task, input)`), is logged with all required fields (NFR-COST-03), and the feature's cost arithmetic (tokens × cost × frequency per student per year) is stated explicitly in the spec. |
| 6 | The staff-reviewer role has reviewed the feature for security, data integrity, scale, and failure modes — and every finding is addressed. |
| 7 | The feature is deployed and the Architect has used it as a real user would — not in a demo, as a real workflow. |
| 8 | The Architect can explain how the feature works with no AI tool open — they understand it, not just the code. |
| 9 | Any architecture or product decision made during the build that is worth remembering is recorded as an ADR in `DECISIONS.md`. |
| 10 | If the feature involves a new AI content type, the evaluation harness covers it with a minimum of 20 labelled examples and the pass threshold is documented. |
| 11 | If the feature involves a payment action, legal sign-off exists that Escolent is not acting as a regulated payments facilitator under applicable South African and EU law. |

---

### 17.2 Hard prerequisites — ordered by dependency

These are blockers for specific modules, stated once so they cannot be quietly skipped.

| Prerequisite | Blocks | Status |
|---|---|---|
| `submission_text` field and `work_kind` discriminator added to submissions table | R6 (Understanding Engine) — nothing in §8 can be built without these | Not yet added — must be the first migration in the R6 build |
| LTI technical spike completed with a written positive finding (R7-00) | R7 (LTI embed) — entire section is blocked until spike returns yes | Not started |
| `ltijs` MongoDB dependency resolved with a verified Postgres-backed alternative (R7-00b) | R7 (LTI embed) | Not investigated |
| Meta WhatsApp Business verification and template approval (R8-00) | R8 (WhatsApp surface) — on Meta's timeline, outside team's control | Not started |
| Fee invoicing schema designed, reviewed, and built as its own project (R11-00) | R11 payment processing — §13.4 onward is entirely blocked | Not started — confirmed not built (repository audit 7 August 2026, see §13 and §1.3 fee tracking note) |
| Legal input on Escolent's regulatory status when relaying Peach webhook payment data | R11 payment processing | Not obtained |
| Data-processing agreement signed with each school | Any real school data entering production | Required before first real migration |
| Breach-response plan documented and tested | Any real school data entering production | Required before first real migration |
| Backup restore drilled and timed against real dev/staging environment (NFR-AUDIT-06) | Hardening phase — going live with any real school | Required gate |

---

### 17.3 Open questions — to answer with real schools, not by guessing

These are the questions this document cannot answer from founder judgement alone. None of the held scope (R6–R8, R10–R11) should be treated as validated need until the relevant questions below have been confirmed with real Deputy Heads, teachers, and Bursars, and logged in `research/`.

| # | Question | Affects |
|---|---|---|
| 1 | Is report writing really the #1 felt pain, or is it fee collection, admissions, or timetabling? | §3 problem framing; R5, R6 priority |
| 2 | What is a school's actual total annual software spend? (Get three real invoices.) | Pricing model; Bursar persona |
| 3 | What would actually make a school switch systems — and what would stop them? | Migration Agent value proposition; R1 |
| 4 | Who really makes the buying decision, and who can veto it? | Sales motion; persona priority |
| 5 | Would a school let AI draft comments about their children — and what would have to be true for that to feel safe? | R5, R6 trust requirements |
| 6 | When in the year do schools actually decide on new software? (Current belief: September–November for a January start — ⚠ unconfirmed.) | Launch timing |
| 7 | Does the Understanding Engine hypothesis match what a real teacher actually experiences — is reconstructing a judgement about student understanding from memory the hard part, or is the real pain somewhere else entirely? | R6 go/no-go decision |
| 8 | Has any Deputy Head, teacher, or Bursar actually asked for LTI embed, WhatsApp, or payment-triggered unlock? | R7, R8, R11 priority |
| 9 | What pricing would a school actually pay — and does the current Core/Standard/Advanced/Payments structure make sense to a buyer? | §1.3 tier map; pricing reconciliation |

**This document is not final until at least three of these conversations — a Deputy Head, a teacher, and a Bursar — are logged in `research/`.**

---

### 17.4 Unreconciled items — to resolve before go-to-market

| Item | Detail |
|---|---|
| ~~Pricing tier naming conflict~~ | Resolved in this revision. §1.3 is now written against the Add-on / Full School-OS / Payments / Enterprise structure throughout. The old Core/Standard/Advanced naming is gone. |
| `DECISIONS.md` ADR gap — **partially addressed 8 August 2026** | ADR-009 is still an empty stub (now with a note flagging that code has cited ADR-009/010/011 as locked decisions since 27 July, never written down — see the stub itself). ADR-012 has since been used for a real, unrelated decision (report-card grounding, closing this same stub's originally-intended gap) — confirming the numbering warning below was correct. Backfilling ADR-009/010/011 themselves is left for the Architect's own account of those decisions, not reconstructed from code comments. Any future new ADR must be numbered ADR-013 or later. |
| i18n build not yet scheduled | No UI string or prompt template anywhere in the codebase is currently externalised or parameterised by language (NFR-I18N-01, NFR-I18N-02). This directly blocks the Francophone Africa beachhead. It is not yet in any phase's build list and must be scheduled before French-speaking schools can be onboarded. |
| **Deferred, 8 August 2026 — UE-08 (LTI identity binding)** | Not built. Explicitly bundled with the rest of the LTI implementation tasks (R7, TASKS.md Slice 6/T-22 onward) once the LTI spike (R7-00) returns positive — there is nothing to bind an identity to until an LTI registration/launch surface exists. No standalone priority; tracked here so it isn't silently forgotten once the spike result comes back. |
| **Deferred, 8 August 2026 — R2-19/20 (school data export)** | Not built (confirmed by direct code search — no export feature exists anywhere in `web/app`). Unlike the two deferrals below this one, this is **not ordinary backlog**: it is a named, explicit trust promise made directly to the IT Manager persona (§2.4: "whether we can leave and take our data with us") and is what NFR-DATA-08 ("you can leave any time and take everything with you is a contractual and technical commitment, not a marketing claim") depends on. **Required prerequisite before any real school's data goes live in production** — must be built before the first real migration, not simply queued behind other v1.1 work. |
| **Deferred, 8 August 2026 — R4-10 (gradebook CSV export)** | Not built (confirmed by direct code search — no CSV export exists anywhere in `web/app/(app)/gradebook`). Ordinary backlog priority, no urgency — unlike R2-19/20 above, nothing non-negotiable depends on this shipping before a real school goes live. |

---

### 17.5 Requirement ID reference index

For fast lookup, all requirement IDs assigned in this document:

| Module | ID range |
|---|---|
| R1 — Migration Agent | R1-01 to R1-24 |
| R2 — SIS | R2-01 to R2-20 |
| R3 — Attendance | R3-01 to R3-15 |
| R4 — Gradebook | R4-01 to R4-10 |
| R5 — AI report-card generation | R5-01 to R5-24 |
| R6 — Understanding Engine | R6-01 to R6-23 |
| R7 — LTI embed | R7-00 to R7-14 |
| R8 — WhatsApp surface | R8-00 to R8-16 |
| R9 — Parent portal + app | R9-01 to R9-23 |
| R10 — Admissions | R10-01 to R10-11 |
| R11 — Fee tracking & payments | R11-00 to R11-20 |
| R12 — LMS-lite / Google Classroom sync | R12-01 to R12-17 |
| NFR — Security | NFR-SEC-01 to NFR-SEC-10 |
| NFR — AI safety | NFR-AI-01 to NFR-AI-08 |
| NFR — AI cost | NFR-COST-01 to NFR-COST-07 |
| NFR — Performance | NFR-PERF-01 to NFR-PERF-05 |
| NFR — Data protection | NFR-DATA-01 to NFR-DATA-09 |
| NFR — Audit | NFR-AUDIT-01 to NFR-AUDIT-06 |
| NFR — i18n | NFR-I18N-01 to NFR-I18N-04 |
| NFR — Reliability | NFR-REL-01 to NFR-REL-04 |

---

### 17.6 What this document authorises

- **Authorised for design and build:** R1 through R5 (record spine) — already the active codebase.
- **Authorised for design and build:** R6 (Understanding Engine) — active build target, subject to adding the two schema prerequisites first.
- **Authorised for design pending spike result:** R7 (LTI) — spike must return positive before any implementation begins.
- **Authorised for design pending Meta approval:** R8 (WhatsApp) — Meta business verification must clear before implementation begins.
- **Authorised for design:** R9 (Parent portal), R10 (Admissions), R11 fee-tracking sub-module (confirmed not built as of 7 August 2026 repository audit — see §13).
- **Not yet authorised for design or build:** R11 payment-processing sub-module — blocked on the fee-invoicing schema being designed first and legal sign-off obtained.

This document does not itself authorise engineering work to begin on anything in the "not yet authorised" category. That requires the Architect's explicit decision, informed by the prerequisites and open questions listed in §17.2 and §17.3.

---

### 17.7 Known gaps in AS-BUILT modules (repository audit, 7 August 2026)

These are not build tasks and are not blockers on anything in §17.2 — each item below sits inside a module that is otherwise genuinely built and in production use. They are named here so they don't stay invisible inside an AS-BUILT label. None of these are authorised for build by this section; a priority decision from the Architect is what would move one from "known gap" to a scheduled task.

| ID | Gap | Highest priority? | Status |
|---|---|---|---|
| R3-04 | No offline queue exists for attendance register entry — a teacher who loses connectivity mid-register currently has no local-save/sync-later path. **Highest priority of the six below**: REQUIREMENTS.md §5 itself calls the attendance module's usability bar non-negotiable, and attendance sits inside the "never cut" record spine (§1.4). A silent failure here is exactly the failure mode that gets a feature quietly abandoned by teachers. | Yes | **Closed 8 August 2026.** `web/lib/attendance/offline-queue.ts` + `register-form.tsx` — detects offline at submit time, queues locally, syncs automatically on reconnect, shows the exact "saved offline, will sync" indicator this requirement names, never a failure message. |
| R1-24 | No $10 per-migration AI cost cap is enforced anywhere in the migration code — nothing in `web/lib/import` or the import routes tracks or warns against migration AI spend before it's incurred. | No | **Infrastructure built 8 August 2026, not yet wired to a live call site.** `web/lib/import/cost-cap.ts` implements the exact $10 warn-and-confirm behaviour and is fully tested — but the migration agent still makes zero AI calls anywhere (CSV-only ingest, 100%-rule-based mapping), so there is nothing for this gate to actually gate yet. Wiring it in is a small addition at whichever call site (LLM mapping fallback, or an OCR step) is built first. |
| R1-04 | **Confirmed not built, 8 August 2026 — same standard of proof as the fee-tracking audit.** `git log --all --oneline -i --grep="ocr\|tesseract\|handwritten\|photographed"` returns zero commits across every branch; `git log --all --diff-filter=A --name-only -- '*ocr*' '*OCR*'` returns zero files ever added, on any branch, ever. Working-tree grep for `ocr`/`tesseract`/`vision`/`handwritten` across the whole repo returns exactly two real hits, neither an implementation: a code comment in `string-distance.ts` using "OCR typo patterns" as a fuzzy-matching design analogy, and this session's own `cost-cap.ts` comments describing the OCR path as not existing. The upload `<input>` itself (`web/app/(app)/import/page.tsx`) is `accept=".csv,text/csv"` — there is no path to upload an image or PDF at all, so even a hypothetical OCR backend would have nothing to receive. | No | Still open. **Directly related, broader gap:** R1-01 requires accepting Excel/CSV/PDF/image formats; only CSV is actually accepted (confirmed by the same `accept=".csv,text/csv"` evidence above) — R1-04 cannot be built until R1-01's image/PDF ingest path is, since R1-04 depends on it. |
| R2-19/20 | No data-export feature exists anywhere in the codebase. The "you can leave any time and take everything with you" commitment (also load-bearing for NFR-DATA-08) currently has no implementation behind it — it is a promise the product cannot yet keep if a school asked today. | No — but see §17.4's dated deferral entry: this one is a required pre-production prerequisite, not ordinary backlog. | Still open. |
| R4-10 | No CSV export exists for gradebook data — a Bursar or admin cannot currently export marks, assignment titles, or submission dates in the format R4-10 describes. | No | Still open — ordinary backlog priority, see §17.4. |

---

*End of document — Escolent REQUIREMENTS.md v1.0 — 7 August 2026*
*Revised 7 August 2026: §16.2 Areas 2 and 3 corrected to match the live schema (repository audit); §17.7 added to record known gaps inside AS-BUILT modules.*
*Revised 8 August 2026: R3-04 closed (offline handling built); R1-24 cost-cap infrastructure built (not yet wired to a live call site); §17.4 gained three dated deferral entries (UE-08, R2-19/20, R4-10) plus an update to the ADR-gap row noting ADR-012's use.*
*Revised 8 August 2026 (second pass): R1-04 (OCR extraction) confirmed not built — full-history grep, zero commits, zero files ever added, and the upload input itself only ever accepted CSV. R1-01's related image/PDF/Excel ingest gap noted alongside it.*
