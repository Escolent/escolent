# Architecture & Product Decisions (ADRs)

> One entry per decision that would be expensive to reverse, or that someone will
> later ask "why?" about. Append only. Never delete — supersede.
>
> **The test: if a co-founder or a YC partner asked "why did you do it this way?",
> would the answer be in here?**

---

## ADR-001 — Postgres via Supabase, with Row-Level Security for tenant isolation
**Date:** 2026-07 · **Status:** Accepted · **Decided by:** Architect

**Context.** We hold children's records for many schools in one system. A cross-tenant
leak is company-ending.

**Decision.** One Postgres database. Tenant isolation enforced by Row-Level Security in
the database, not by application-layer filtering.

**Why.** Application code forgets. The database does not. RLS means a missing filter in a
query cannot leak data. Supabase is open source, so we can take our Postgres and leave.

**Rejected alternatives.** Database-per-school (operationally heavy at 3,000 schools);
app-layer filtering (one forgotten `where` clause = breach).

**Revisit when.** A large school group demands physical data separation, or we exceed
~1,000 schools on one instance.

---

## ADR-002 — All AI behind our own gateway; Claude is a choice, not a dependency
**Date:** 2026-07 · **Status:** Accepted

**Context.** We build on Claude. Investors will ask what happens if terms change.

**Decision.** Every AI call goes through one internal function, `ai.run(task, input)`.
No other file imports an AI SDK. Prompts live in Postgres, versioned. Every call is logged
with model, tokens, cost, latency, and whether a human corrected the output.

**Why.** Switching providers becomes a one-file change, and the call log + evals harness
let us *test* an alternative against real work instead of guessing. **Lock-in is usually
caused by fear, not by contracts — the evals harness removes the fear.**

---

## ADR-003 — LMS: absorb before replacing
**Date:** 2026-07 · **Status:** Accepted

**Context.** Google Classroom and Moodle are free and entrenched. Canvas is feature-rich.
We cannot beat free on price, and the LMS is ~46% of school software spend.

**Decision.** v1.00 ships LMS-lite (assignments, submissions, gradebook) **plus Google
Classroom sync.** Full LMS replacement comes in v2, from the record layer.

**Why.** The value of one-stop is **one data spine, not one of every feature.** We win the
LMS later because ours is the only one where a grade flows to the report card, the parent
app and the compliance return without being re-typed. Canvas structurally cannot say that,
because Canvas does not own the record.

---

## ADR-004 — Beachhead: fee-paying independent, private and international schools, outside the US
**Date:** 2026-07 · **Status:** Accepted

**Context.** 15,075 international schools, 7.7M students, $69.3bn in fee income. US districts
are Scout's (YC W25) territory; universities are Risely's (YC S25). The global fee-paying
school segment is unclaimed.

**Decision.** Start with South African independent schools (IEB/Cambridge/Pearson), then
follow the same buyer persona globally.

**Why.** They already pay incumbents. They decide in weeks. There is no PowerSchool.
The buyer in Johannesburg and the buyer in Dubai are the same person.

**Risk we accept.** The segment alone is ~$350–400M at low ARPU. **The unicorn requires
ARPU growth from ~$15 to ~$65 per student, by replacing the whole stack — not by winning
more schools.** This is the company's central bet. Revisit annually.

---

## ADR-005 — Production Supabase project deferred to ~November, not built in Phase 0
**Date:** 2026-07-20 · **Status:** Accepted · **Decided by:** Architect

**Context.** PROGRAM.md's Phase 0 BUILD list literally names "Three environments: dev
(synthetic only) / staging / production" as a Weeks 1–2 item. Checked live: Supabase's
free tier caps at 2 projects per org (`escolent-dev` already uses one slot); a 3rd
project requires Pro at $25/month, and free projects auto-pause after a week of
inactivity. Hosting cost is not tracked anywhere in COST-DISCIPLINE.md's budget
(currently Claude-only, ~$250/month all-in). Phase 0's actual ship target — two
synthetic schools, proven tenant isolation — doesn't itself require a third project,
and production won't have a real user until pilots (PROGRAM.md's own timeline: Nov–Dec).

**Decision.** Create `escolent-staging` now, as a second free Supabase project (real
isolation, $0 extra cost, same synthetic-data-only rule as dev). Defer creating a
production Supabase project until shortly before the first real pilot. Fully
parameterize CI/backups/migration-deploy for all three tiers now (`_backup.yml` +
`backup-dev.yml`/`backup-staging.yml`/`backup-production.yml`, `deploy-migrations.yml`)
so `backup-production.yml` and the `prod` input on `deploy-migrations.yml` exist and
fail cleanly at a "secret not set" guard today, and become live the moment the
project + one secret exist — no workflow-file changes needed at that point.

**Naming note (2026-07-21):** the GitHub Environment for this tier is named `prod`,
not `production` — GitHub rejected `production` outright ("Name has already been
taken") because Vercel's own GitHub integration auto-creates a `Production`
environment on this repo the moment a Vercel project is linked, and GitHub treats
environment names as case-insensitive for uniqueness. `dev` and `staging` were
unaffected (Vercel only auto-creates `Production` and `Preview`). Workflow file names
(`backup-production.yml`) are unchanged — only the literal `environment:` value and
the `deploy-migrations.yml` choice option changed, from `production` to `prod`.

**Why.** Paying $25/month for an empty production database for ~5 months before it has
a reason to exist is money spent for no benefit, and directly conflicts with CLAUDE.md's
"we are one person, every new dependency is a debt." Building the plumbing now and the
project later gets the same end state at the same readiness, for less cost, with no
loss of rigor — the CI/config work is the part that's actually hard to retrofit under
time pressure; creating a Supabase project is a five-minute dashboard action.

**Rejected alternative.** All three projects created this week, matching PROGRAM.md's
literal text exactly. Rejected because it spends real money (~$100–150 over the
deferral period) buying nothing Phase 0's own ship target needs, and the free-tier
auto-pause risk on an unused production project is itself an operational annoyance to
manage for months before it matters.

**Revisit when.** Shortly before the first scheduled pilot school (per PROGRAM.md,
~November), or sooner if the plan changes and a real second environment consumer
(e.g. a second developer, a real customer conversation needing a live demo) appears
earlier than expected.

---

## ADR-006 — <next decision goes here>
**Date:** · **Status:** Proposed
