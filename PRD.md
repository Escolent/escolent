# PRD — Escolent v1.00

> **Status:** v0.9 — **written from research and founder judgement, NOT yet from customers.**
> **This document is not final until 10 school conversations are in `research/`.**
> Every assumption below is marked ⚠️. Kill or confirm each one with a real bursar.
>
> **Owner:** Architect · **Maintained by:** `product-manager` · **Last updated:** July 2026

---

## 1. The problem

A fee-paying independent or international school runs on **eight to twelve separate systems**:
a management system (iSAMS, Engage, Veracross, Blackbaud, Compass, SIMS), a separate finance
system, a separate LMS (Canvas, Google Classroom, Firefly), a separate curriculum tool
(ManageBac), a separate admissions tool (OpenApply), a separate parent app, separate payments,
separate wellbeing, separate timetabling.

**None of them talk to each other properly.** So a grade a teacher enters in one system gets
re-typed into another to appear on a report card, then re-typed again into a return, and the
parent app shows something different from all three.

**The pain is not "too many logins." The pain is double entry, and the human hours it eats.**

Concretely:
- Report writing consumes evenings and weekends, twice a term, for every teacher
- The deputy head personally chases 60 teachers for comments, then reformats them by hand
- The bursar cannot say what the school's total software bill actually is
- Leaving the incumbent is so painful that schools stay in systems they openly dislike

**⚠️ ASSUMPTION:** report writing is the #1 felt pain. **Verify in the first 10 interviews.**
If it turns out to be fee collection or admissions, this PRD changes.

---

## 2. The promise

> ### "You will never type the same thing twice."

Every feature must serve this. If a feature does not remove double-entry, remove drudgery,
or protect the record — **it is not in v1.00.**

---

## 3. Who it's for

**Beachhead:** fee-paying independent, private and international schools (IB, Cambridge, IEB,
Pearson, national independents), 200–2,000 students, English-medium, **outside the US**.
Physical and online schools both.

**The six people (build for #1, sell to #2 and #3, survive #4, win #5, be amplified by #6):**

1. **Deputy Head / Director of Studies** — our champion. Owns reports, timetables, exam entries. Drowning.
2. **Bursar / Business Manager** — the economic buyer. Cares about total cost, audit, risk. **Not** about AI.
3. **Head** — signs. Cares about teacher burnout and parent satisfaction.
4. **IT Manager** — the blocker. Kills deals on security grounds.
5. **Teacher** — didn't choose this, doesn't want new software. Will passively kill adoption.
6. **Parent** — 500 per school. On a phone. Our amplifier.

---

## 4. Scope — IN for v1.00

| # | Module | The job it does | Priority |
|---|---|---|---|
| 1 | **Migration Agent** | Ingests their existing mess (Excel, PDFs, photographed registers, legacy exports) and stands up a populated, working school in **under 72 hours**, free | **P0 — never cut** |
| 2 | **Student records** | Students, guardians, staff, classes, enrolment | **P0 — never cut** |
| 3 | **AI report card generation** | Drafts every comment from real evidence, in the teacher's voice and the school's house style. **Teacher approves. Always.** | **P0 — never cut** |
| 4 | Attendance | Full class register in under 10 seconds, on a phone | P1 |
| 5 | Gradebook | Marks, assessments, one entry point | P1 |
| 6 | Admissions | Applications, documents, decisions | P2 |
| 7 | Parent portal + app | Messaging, reports, attendance, fees | P2 |
| 8 | Fee invoicing + tracking | Invoices, who's paid, who hasn't. **Tracking, not payment processing.** | P2 |
| 9 | LMS-lite | Assignments, submissions, resources | P2 |
| 10 | **Google Classroom sync** | Absorb the LMS. Don't fight free. | P2 |

**One login. One published price per student per year.**

---

## 5. Scope — OUT of v1.00 (this section is the most important one)

Say these publicly on a roadmap page. **Do not pretend.**

- ❌ Full LMS content authoring (v2)
- ❌ Timetabling engine (v1.5) — *painful to omit; too big to build now*
- ❌ Adaptive learning / student AI tutor (v2–v3)
- ❌ Deep finance & accounting, HR, payroll (v1.5+)
- ❌ Wellbeing / safeguarding module (v1.5)
- ❌ Payment processing and fee collection rails (v1.5)
- ❌ Higher education (Year 2+)
- ❌ Anything for US school districts

---

## 6. What success looks like (measurable, or it doesn't count)

| Metric | Target |
|---|---|
| **Migration** | A real school's real mess → working system in **<72 hours**, with a data-problem report |
| **Report writing** | **From ~14 hours to under 2 hours** for a full teaching load — *measured, before and after* |
| **Attendance** | Full class register in **<10 seconds** on a phone |
| **Double entry** | A grade is typed **once** and appears in the gradebook, report card, parent app and return |
| **AI cost** | **<$2 per student per year**, all-in |
| **Trust** | Zero cross-tenant leaks. Zero AI content reaching a parent unapproved. |
| **Commercial** | 3 schools migrated by 12 Sept · 1 paying school by December · 5 committed for January |

---

## 7. Non-negotiables (these are requirements, not preferences)

1. **Row-Level Security in Postgres.** Tenant isolation enforced by the database, never by
   application code remembering to filter.
2. **Teacher-in-the-loop.** No AI-generated content about a child reaches a parent without a
   human approving it. **This is architectural, not a setting.**
3. **We never train on customer data.** Say it loudly. It's a sales advantage.
4. **Real children's data never enters a dev environment.** Synthetic data only.
5. **Reversible everything.** Migrations undo. Deletes are soft. Backups are tested.
6. **Data export, always, in the contract.** "You can leave any time" is a feature — because
   it's the exact fear the incumbents rely on.
7. **Mobile-first for teachers and parents.** Desktop for admin. Works on bad internet.

---

## 8. Pricing (v1)

**Published on the website. Nobody else does this.**

Per student, per year, one price, all modules included. **Enter at a level that halves the
school's total current software bill while earning multiples of what any single incumbent
earns from them.**

⚠️ **The exact number is unknown until you have three real invoices.** Getting those invoices
is the single most valuable thing you can do in the next 30 days.

**Anchors we have:** Bromcom publishes £6.50–£11.50/pupil + a base fee for UK *state* schools
— the most price-squeezed buyers alive. One authority cut its cost **from £32/pupil/year to
£6.36**, which tells you £32 was real. ManageBac starts at **$7/student/year for curriculum
and assessment alone**; OpenApply is **~$3/applicant/year for admissions alone**. Independent
schools buy eight or nine such modules.

---

## 9. The bet, stated plainly so it can be proven wrong

> **We win because migration is free and instant, not because our features are better.**
>
> The incumbents' moat is not their product — it is the terror of moving. AI has made that
> moat crossable for the first time. **If the Migration Agent does not work on real school
> mess by 12 September, this thesis is wrong and we stop and rethink.**

---

## 10. Open questions — answer these with schools, not with Claude

1. Is report writing really the #1 pain, or is it fees / admissions / timetabling?
2. What is a school's **actual total** annual software bill? (Get three invoices.)
3. What would make them switch — and what would stop them?
4. Who really decides? Who can veto?
5. Would they let an AI draft comments about their children — and what would make that OK?
6. When in the year do they decide? (We believe Sept–Nov for a January start. ⚠️ Confirm.)
