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

## ADR-006 — Decacorn-scale ambition: the real ceiling is every school and university, not just fee-paying ones
**Date:** 2026-07-24 · **Status:** Accepted · **Decided by:** Architect

**Context.** ADR-004 committed to a unicorn-scale bet inside the fee-paying,
independent/private/international-school segment specifically — deliberately excluding
US districts (Scout's territory) and universities (Risely's territory). Sizing the full
market puts global enrolled students (primary through tertiary, public and private,
everywhere) at **~1.67B (TAM)** — the fee-paying segment ADR-004 targets is **~314M
(SAM)**, roughly 19% of that ceiling. See PROGRAM.md for the SOM target and 6-year model
built on these two numbers.

**Decision.** Escolent's stated long-run ambition is decacorn scale: **every school and
university in the world**, not a business capped at the fee-paying segment. We earn our
way there deliberately — ADR-004's beachhead (fee-paying, ex-US) remains exactly where
near-term execution is aimed. This ADR raises the ceiling we say we're building toward;
it does not change where Phases 0–5 actually ship.

**Why.** Treating the fee-paying segment as the company's ceiling — rather than its
starting beachhead — understates the real opportunity to the team and to investors, and
risks architecting the product ONLY for private schools in ways that would need
rework later to serve public systems or universities. Building for the larger frame
from day one is cheaper than retrofitting it in. CLAUDE.md's positioning language now
reflects this ceiling directly.

**Rejected alternatives.** Stay silent on total ambition and let ADR-004's beachhead read
as the ceiling — rejected: it undersells the business the moment anyone asks "what's the
TAM," and the product needs one honest answer, not two.

**Revisit when.** The SOM target (1% of SAM by Year 6, PROGRAM.md) is clearly hit or
clearly missed, or a specific public-sector/university opportunity becomes concrete
enough to actually resource.

---

## ADR-007 — Francophone Africa: a second beachhead, run in parallel, not in sequence
**Date:** 2026-07-24 · **Status:** Accepted · **Decided by:** Architect

**Context.** ADR-004 named South African independent schools (IEB/Cambridge/Pearson) as
THE beachhead, on the reasoning that the buyer persona repeats globally. A second thread
opens now: Francophone Africa (DRC, Senegal, Côte d'Ivoire, Cameroon, and similar
fee-paying-school markets).

**Decision.** Francophone Africa is a second beachhead, run **in parallel with**, not
after, the South African one. Same buyer persona, same segment (fee-paying,
independent) as ADR-004 — different language.

**Why.** The buyer decision-maker (Deputy Head / Bursar / Head) repeats across
Anglophone and Francophone fee-paying schools alike — that's ADR-004's own thesis, not a
new one. Waiting for the SA beachhead to fully mature before opening a second market
thread would leave a large, adjacent, underserved population fallow for years, for no
structural reason. Running both in parallel is a go-to-market sequencing choice, not a
new market thesis — and it's how the SOM target (PROGRAM.md) actually gets reached on
schedule rather than sequentially, later.

**Risk we accept, named explicitly, not glossed over.** Today's product is NOT ready to
serve a Francophone school. A same-day audit (2026-07-24) confirmed every UI string in
`web/`/`landing/` and every AI-prompt template (the `prompts` table, `render.ts`) is
hardcoded English — no i18n library, translation catalog, or language column exists
anywhere. This thread cannot convert a single real Francophone school until that gap is
actually scoped and built (see PROGRAM.md's "Known gaps" entry). Declaring the beachhead
does not make the product ready for it.

**Rejected alternative.** Sequence Francophone Africa strictly after the SA beachhead
matures. Rejected — there is no structural reason two adjacent, same-persona markets
need to be sequential rather than parallel.

**Revisit when.** i18n work is actually scheduled into a phase (not yet, as of this
entry), or the SA beachhead's pace shows parallel capacity doesn't exist yet.

---

## ADR-008 — The LMS, not SIS/admin, is the primary long-run differentiator
**Date:** 2026-07-24 · **Status:** Accepted · **Decided by:** Architect · **Refines:**
ADR-003 (does not reverse its "absorb before replacing" sequencing — see below)

**Context.** ADR-003 treated the LMS defensively: don't get out-competed by free Google
Classroom/Moodle; absorb via sync rather than fight for authoring share. That framing
left open WHICH layer of the product is actually the moat.

**Decision.** The LMS — specifically an adaptive layer that tracks what a student
actually understands, not just what was assigned or submitted — is the primary
long-run differentiator. The record spine (SIS, attendance, gradebook entry,
admissions, billing) is necessary but not differentiating on its own.

**Why.** SIS/admin functions are commodity table-stakes — every competitor already has
them, and they don't compound with scale or data. An adaptive, understanding-tracking
LMS layer gets structurally better with more student data over time and is fundamentally
AI-native the way non-negotiable #7 demands — an admin screen with AI bolted on is not.
ADR-003's "absorb before replacing" sequencing is still correct as a go-to-market move
(don't fight free tools on day one); this ADR clarifies that absorption is a bridge to
owning the differentiated layer, not the end state.

**Precision, so this isn't overclaimed.** As of this entry, v1.00 has built exactly one
piece of this: the teacher-approval mechanic on AI-generated content (non-negotiable #2 —
nothing reaches a parent unapproved). Adaptive learning and understanding-tracking are
explicitly OUT of v1.00 (CLAUDE.md's own OUT list) — designed as the eventual
differentiator, not built yet. Anyone describing the product should say so plainly:
built vs. designed, never blurred.

**Rejected alternative.** Treat the record spine itself as the primary differentiator
(ADR-003's "one data spine" framing, read as an end state rather than a means). Rejected
— the spine is what makes the LMS layer possible without re-entry (a grade flows without
being re-typed), but the spine itself is replicable by any competitor with a Postgres
database; the adaptive layer on top of it is not.

**Revisit when.** v2 planning begins and adaptive-learning/understanding-tracking moves
from OUT to IN on a real roadmap.

---

## ADR-009 — <next decision goes here>
**Date:** · **Status:** Proposed
