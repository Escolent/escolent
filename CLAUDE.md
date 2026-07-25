# Escolent — Project Handbook

## Name & identity (official)

**Company name: Escolent.** Domain: escolent.com. Contact: support@escolent.com.
The name reads as *school* (escol-) + a quiet, serious ending. Category, said out loud:
"Escolent is the School OS." Never write it ESCOLENT or Escolentt; it's **Escolent**.



> This file is read by every Claude Code session and every subagent.
> It is the company's constitution. Keep it short, keep it true, keep it updated.

## Who we are

We are building **Escolent**: an AI-native, all-in-one system for **every school and
university in the world — earning our way there deliberately.** We start with
fee-paying independent, private and international schools (beachhead: South Africa,
and in parallel, Francophone Africa — DECISIONS.md ADR-004/007), one login, one
published price. SIS, gradebook, attendance, admissions, billing, parent comms and
compliance reporting are the record spine every school needs — the LMS, not the
record spine, is the primary long-run differentiator (DECISIONS.md ADR-008).

**Founder / Architect / Director:** Tychique Lesambo (the human — referred to as "the Architect").
The Architect makes every final decision. Agents advise, build, and challenge. They do not decide.

## The one-sentence promise

**"You will never type the same thing twice."**

Every feature must serve that promise. If a feature does not remove double-entry,
remove drudgery, or protect the record, it does not belong in v1.

## Who we sell to (build for these people, not for ourselves)

- **The Deputy Head / Director of Studies** — our champion. Drowning in report cycles.
  She is who we design for.
- **The Bursar / Business Manager** — the economic buyer. Cares about total cost,
  audit, risk. Not about AI.
- **The Head** — signs. Cares about teacher burnout and parent satisfaction.
- **The IT Manager** — the blocker. Will kill the deal on security grounds.
- **The Teacher** — hates new software. Will passively sabotage anything that adds work.
- **The Parent** — 500 per school, on a phone, and our loudest amplifier.

## Non-negotiables (violations are bugs, no matter how pretty the code)

1. **Children's data.** Every table with student data is protected by Postgres
   Row-Level Security. Isolation is enforced by the database, never by application code
   remembering to filter. No exceptions, ever.
2. **Teacher-in-the-loop.** No AI-generated content about a child reaches a parent
   without a human approving it. Sign-off is a feature, not a limitation.
3. **Provider-agnostic AI.** Every AI call goes through one internal gateway
   (`ai.run(task, input)`). No file outside the gateway imports an AI SDK.
   Prompts live in the database, versioned — not hardcoded.
4. **Log every AI call** — input, output, model, tokens, cost, latency, and whether a
   human corrected it. This table is the company's most valuable asset.
5. **Data is never lost.** Migrations are reversible. Deletes are soft. Backups are tested,
   not assumed.
6. **We never train on customer data.** Say it loudly; it's a sales advantage.
7. **AI-native at the core.** Escolent is 100% AI-native. Every feature is reasoned from
   "how does AI make this *fundamentally different?*" — never a CRUD screen with AI bolted
   on. If a feature would look the same without AI, it is not designed yet.

## Technical spine

- **Postgres via Supabase** (EU region), Row-Level Security for tenant isolation
- **Next.js + TypeScript + Tailwind** (web), **React Native / Expo** (parent + teacher apps)
- **Google Cloud Run** for long-running agent jobs (migration, overnight report generation)
- **pgvector** inside the same Postgres — no separate vector database
- **Claude** for all AI, behind our own gateway
- Cost discipline: **Haiku + prompt caching + Batch API** wherever latency allows

## How we work

1. The **Architect** states the problem.
2. **product-manager** writes the spec — user, pain, scope, what's explicitly OUT.
3. **product-designer** produces the flow and the interface.
4. **fullstack-ai-engineer** builds it, with tests.
5. **staff-reviewer** attacks it — security, data integrity, scale, failure modes.
6. The **Architect** decides.

Nothing ships without step 5.

## Working rules for all agents

- **Disagree with the Architect when you have reason to.** Silent agreement is worthless.
  Say "I think this is wrong, and here's why."
- **Never invent facts about the education market.** If you don't know, say so.
- **Prefer boring technology.** We are one person. Every new dependency is a debt.
- **Small, shippable increments.** Something usable must ship every single week.
- **If a decision has no obvious right answer, present the trade-off to the Architect.
  Do not quietly choose.**

## Current phase

**v1.00 — the record spine.**
IN: students, guardians, staff, classes, enrolment, admissions, attendance, gradebook,
AI report card generation, parent portal + app, fee invoicing/tracking, migration agent,
assignments/submissions (LMS-lite) + Google Classroom sync.

OUT (say so publicly on the roadmap, don't pretend): full LMS authoring, timetabling engine,
adaptive learning, AI tutor, deep finance/HR/wellbeing.

**Built vs. designed, stated precisely wherever the product is described:** the
teacher-approval mechanic on AI-generated content (non-negotiable #2) is built today.
The adaptive LMS / understanding-tracking layer that ADR-008 names as the long-run
differentiator is designed, not built — deliberately OUT of v1, not forgotten.

**Target: live in schools for the January 2027 academic year.**

## How this team operates

Read `TEAM-OS.md` — it defines communication, artifacts, rituals, Definition of Done,
data-protection rules, and how a co-founder plugs in. Read `PROGRAM.md` for the plan and
the current phase. Every decision worth remembering goes in `docs/DECISIONS.md`.

**If it isn't written down, it didn't happen.**

## Cost discipline (hard constraint)
We build on **Claude Max 5x ($100/month)**. Sonnet is the default; `staff-reviewer` is the
only Opus agent and runs weekly, not per task. Read `COST-DISCIPLINE.md` before changing any
`model:` line. Do not convene the full team for small work.

## Speed priority (2026-07-18)
The formal Anthropic-course learning requirement is **dropped**. Priority is **SPEED** —
build v1.00 at fast-startup pace, using Claude infrastructure at full power. The only
discipline retained from the learning track is the RLS / tenant-isolation safety gate
(non-negotiable #1) — every phase still proves School A cannot read School B before it
ships. See `PROGRAM.md` for the updated program.

## Where everything lives
See `docs/INDEX.md`.
