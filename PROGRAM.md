# PROGRAM.md — Escolent · The Learn & Build Program

> **Owner:** Tychique Lesambo (the Architect) · **Enforced by:** `program-director`
> **Start:** Monday 20 July 2026
> **SPRINT: 60h/week (Mon–Sat, 10h/day, Sunday OFF) for 8 weeks — Weeks 1–8**
> **Then: 40h/week from Week 9 onward**
> **v1.00 code-complete: Friday 6 November 2026**
> **Buffer + pilots + sales: 9 Nov – 4 Dec** · **Live in schools: January 2027**

---

**2026-07-18 decision:** the formal learning-course requirement is dropped in favour of
**SPEED** — v1.00 is built at fast-startup pace, using Claude infrastructure at full power.
`AI-native at the core` is now a permanent non-negotiable in `CLAUDE.md`, and three RLS
rules are automatic for `fullstack-ai-engineer` and `staff-reviewer`. The one retained
safety gate is the RLS/tenant-isolation proof — "Hello School": prove School A cannot read
School B's data. See `CLAUDE.md` for the full rule set.

**2026-07-20 decision — phases are gated, not calendar-blocked:** a phase's BUILD list is
the *target*, not a checklist that must be 100% ticked before the next phase can start.
What actually blocks progression to the next phase is its one named trust-critical gate
item — for Phase 0→1 that is specifically **the RLS/tenant-isolation proof**, nothing
broader. Once that gate is genuinely passed (evidence, not a claim — see Phase 0's status
below), later-phase BUILD work is allowed to start even if earlier, non-gating items on
the current phase's list are still open or being refined. This is why AI-gateway work
(Phase 1's headline item) started the same week as Phase 0, and it's the intended
operating model going forward, not drift to be corrected. The weeks-1-2/weeks-3-5-style
calendar below is now a **rough sequencing guide, not a hard per-phase deadline** — the
gate is the deadline; the calendar is a pace check.

---

## What the sprint buys you

8 weeks at 60h instead of 40h = **+160 hours ≈ 4 extra weeks of capacity.**

**We are not spending it on more features. We are spending it on BUFFER.**
v1.00 moves from 4 December to **6 November**, leaving four weeks of slack before the
January window. Buffer is worth more than scope. Every startup that dies on a deadline
dies because it had no slack when the unexpected arrived — and the unexpected always arrives.

**And it pulls the Migration Agent to mid-September**, which means the demo video exists
*before* the October–November buying season, not after it.

**Pace check (2026-07-21):** Phase 0's gate (RLS/tenant-isolation, behaviorally proven —
see Phase 0 status below) cleared on day 2 of a 10-day, 120h phase, and Phase 1's
headline item (the AI gateway — sync path, batch path, call logging) is already built and
merged. That is ahead of the calendar this document originally laid out. Per the
2026-07-20 gate decision above, the response to running ahead is **not** to relax hours or
pull dates forward speculatively — it's to keep banking the lead as buffer, the same way
the sprint's +160h already bought buffer instead of scope. If this pace holds through
Phase 2 (the Migration Agent, the actual make-or-break item), the mid-September target
gets safer, not earlier — don't rewrite it until Phase 2 itself is gated through. The
outer commitments (v1.00 code-complete 6 Nov, live Jan 2027) are unchanged.

---

## The daily shape (60h weeks)

| Day | Hours | Shape |
|---|---|---|
| **Mon** | 10 | 3h LEARN · 5h BUILD · 2h SCHOOLS |
| **Tue** | 10 | 3h LEARN · 7h BUILD |
| **Wed** | 10 | 10h BUILD (mid-week scope check) |
| **Thu** | 10 | 10h BUILD |
| **Fri** | 10 | 8h BUILD · 2h SCHOOLS |
| **Sat** | 10 | 2h REVIEW (staff-reviewer) · 4h fix · 2h SHIP + demo video · 2h retro + worklog |
| **Sun** | **0** | **OFF. Non-negotiable. A burned-out solo founder ships nothing.** |

**Choose your own hours within the day. Hit the weekly total.**
**SCHOOLS = 4h/week minimum, every week. It is the first thing to get cut and the last
thing you can afford to cut. `program-director` protects it.**

From Week 9: same shape, 40h — drop to Mon–Fri, 8h/day, and the learning block ends.

---

## The core law

**Priority is SPEED.** Build at fast-startup pace, using Claude infrastructure at full
power. The learning-course gate is retired — courses do not block a phase from starting.

**The one gate that remains: the RLS/tenant-isolation proof.** Before a phase's schema work
is called done, prove School A cannot read School B's data — which layer enforces it, and
what happens if a policy is forgotten. The Director still asks; the Architect still answers.
No exceptions.

---

## PHASE 0 — Foundations & The Rig · Weeks 1–2 (20–31 July) · 120h

**BUILD:**
- Repo, `CLAUDE.md` (<200 lines), the six agents, the `.claude/skills/` directory
- Supabase (EU region), auth
- **Multi-tenant schema with Row-Level Security** — schools, students, guardians, staff
- **🚨 The synthetic school generator** — 1,400 fake students, 12 years of deliberately messy
  fake history. **Real children's data never enters a dev environment. Ever.**
- Three environments: dev (synthetic only) / staging / production. **Amended
  2026-07-20 (see DECISIONS.md ADR-005):** dev + staging are real this week, both
  free (Supabase's free tier covers 2 projects). Production is deferred to ~November,
  near the first real pilot — CI/config for all three is built now, so turning
  production on later is a short mechanical task (create the project, add one
  secret), not a scramble.
- CI, first deploy, **tested** backups
- First Skills: `rls-policy-pattern`, `supabase-migration-pattern`, `ai-gateway-call`

**🚪 GATE:** Explain the Explore→Plan→Code→Commit loop · What is a subagent's own context
window and why does it cost 7x? · **Show me how School A cannot read School B's data —
which layer enforces it, and what happens if you forget a policy?** · When does a Skill
fire vs. a subagent?

**🏁 SHIP:** "Hello School" — two schools, deployed, and you can *prove* neither sees the other.

**✅ STATUS (verified 2026-07-21 — gate PASSED, phase substantially complete):**
- **RLS/tenant-isolation gate: PASSED, behaviorally, not just structurally.**
  Migration `20260718120600_rls_coverage_test.sql` proves RLS *structure* (every table
  forced/enabled, no wide-open policy, `anon` has no grants). `supabase/tests/test_rls_isolation.py`
  — 98 tests, all passing against a real cloud Supabase project via real impersonated
  sessions — proves the *behavior*: School A genuinely cannot read/insert/update/link
  School B's data, and a guardian can't see another family's child within the same
  school. This is the "Hello School" ship target, done for real.
- **Synthetic school generator: done, run, adversarially reviewed.** `supabase/seed/generate_synthetic_schools.py`
  built two schools (Ashcombe Grange ~900 students, clean/control; Meridian International
  ~500 students, 12 years of deliberate mess across 3 legacy systems) and has actually been
  run against cloud dev — not just written. `staff-reviewer` found a real cross-seed
  row-count/orphan bug, it was fixed, and the fix was independently re-verified
  ("SAFE TO TRUST AS ROUTINE TOOL"). Total ~1,400 students matches this document's target.
- **Three environments: dev + staging genuinely live, production intentionally deferred.**
  `ci.yml` is green on real GitHub Actions (local Supabase stack, all migrations, full RLS
  suite). `backup-dev.yml` and `backup-staging.yml` have real successful triggered runs
  (dump/restore/verify against real cloud projects, not just scaffolded YAML).
  `backup-production.yml` / the `prod` option on `deploy-migrations.yml` fail cleanly at
  the "secret not set" guard by design — see ADR-005 — that is the intended state, not a
  gap, until a production Supabase project is created near the first real pilot.
- **Repo/CLAUDE.md/agents/skills:** `CLAUDE.md` is 124 lines (<200 ✓). The six agents all
  exist (`codebase-explorer`, `fullstack-ai-engineer`, `product-designer`,
  `product-manager`, `program-director`, `staff-reviewer`). `rls-policy-pattern` and
  `supabase-migration-pattern` skills exist and are in active use.
- **Genuinely open from this phase's original list:** the `ai-gateway-call` skill named
  above was never written as a standalone Skill — the gateway itself (Phase 1 work,
  below) was built directly instead, with its call-path rules enforced by eslint rather
  than documented as a Skill. Worth a deliberate call, not silent: write the Skill
  retroactively, or decide the eslint rule + code comments are sufficient documentation
  and drop it from the list.

---

## PHASE 1 — The Record Spine + AI Gateway · Weeks 3–5 (3–21 Aug) · 180h

**BUILD:**
- Students, guardians, staff, classes, enrolment, admissions
- **The AI gateway** — one `ai.run(task, input)`. Nothing else imports an AI SDK.
- **Prompt store** (versioned, in Postgres) · **AI call log** (model, tokens, cost, latency,
  human-corrected y/n) · **Evals harness** (20+ real examples, known-good answers)

**🚪 GATE:** **Explain prompt caching — what's cached, what it costs. Now calculate the cost
of 1,400 report cards with and without it.** · When do you use the Batch API? · How does
tool use let the migration agent write to Postgres? · **Why one gateway — what breaks
without it?** · Show me the evals harness and how you'd test a different provider with it.

**✅ STATUS (verified 2026-07-21 — started ahead of its calendar slot, per the gate
decision above):**
- **Record spine core tables: done.** `schools`, `students`, `guardians`,
  `student_guardians`, `staff`, `classes`, `enrolments`, `memberships`, `invites` all
  exist, RLS-covered, and are what the synthetic generator and RLS suite already run
  against (Phase 0's ship target used this schema directly).
- **AI gateway: sync and batch paths both built and merged** (`lib/ai/`) —
  `gateway.ts`'s synchronous `ai.run(task, input)` path with idempotency keys for retry
  safety, plus `scheduleBatchRun`/`submitBatch`/`ingestBatch` for the Batch API path,
  anchored by the new `ai_batch_runs` table (RLS-verified tenant scope). The
  service-role/user-session split (`db.ts` vs. the calling user's own client) is
  eslint-enforced, not just commented.
- **Prompt store: done.** `prompts` table exists and versioned, with an initial seed
  (`20260718120700_seed_prompts.sql`).
- **AI call log: exists as schema** (`ai_generations`, `ai_content`) but **not yet
  confirmed logging model/tokens/cost/latency/human-corrected on every real call** —
  worth a specific check before calling this item done, not just the table's existence.
- **Evals harness: built (2026-07-22), not yet run for real.** `lib/ai/evals/` —
  21 examples for `report_card.comment`: 20 pulled from real active enrolments in
  Ashcombe Grange/Meridian International (`supabase/seed/export_eval_examples.py`,
  read-only, same discipline as `generate_synthetic_schools.py`), plus 1 hand-built
  example covering the `classes.subject IS NULL` fallback path, since neither
  synthetic school currently has a class with a null subject — an Architect decision,
  clearly tagged `"synthetic": true` in the fixture rather than silently blended in.
  Grading is a two-tier hybrid: a zero-cost Tier 1 deterministic hard gate (word count,
  a fabricated-number heuristic, refusal markers, unrendered templates, student-name
  presence) and a Tier 2 rubric judge — **Sonnet, not Haiku**, deliberately, so the
  judge doesn't share the Haiku generator's own blind spots — scoring
  groundedness/warmth/specificity/tone, pass = every axis ≥4/5.
  `lib/ai/evals/run.test.ts` proves the runner's own logic against a fake Provider —
  zero API spend, same pattern as `gateway.test.ts` — before any real token is spent.
  Genuinely not yet done: an actual run against the live Anthropic API (still blocked
  on credit) to get a real baseline pass rate; the current 80%-of-examples threshold is
  a placeholder, to be tightened once that first real run exists.

**🏁 SHIP:** Spine live. Gateway live. Every AI call logged **with its cost**.

---

## PHASE 2 — The Migration Agent 🏆 · Weeks 6–8 (24 Aug – 12 Sep) · 180h

> **This is the company. Everything else is downstream of this working.**

**BUILD:**
- Ingest: Excel, CSV, PDF report cards, **photographed paper registers**, legacy exports
- Mapping engine + **confidence flag on every uncertain field**
- Human review screen · **Fully reversible migrations**
- **The data-problem report** — every duplicate, missing guardian, impossible date found in
  their data. Nobody has ever handed them this. It's a gift, and it sells.

**🚪 GATE:** MCP's three primitives — which does the migration agent need? · **How does your
agent know when it might be wrong?** · A mark is misread and a child gets the wrong grade —
what should have caught it? · **What does one migration cost you in AI spend?** (>$10 = a problem.)

**🏁 SHIP (by 12 September):** **A real school's real mess, migrated in under 72 hours. Filmed.**
That video is your YC application, your investor deck, and your sales pitch.

**⬇️ DROP TO 40h/WEEK FROM WEEK 9.**

---

## PHASE 3 — Attendance, Gradebook & The Killer Feature · Weeks 9–12 (14 Sep – 9 Oct) · 160h

> Timed on purpose: SA schools hit report crunch at the end of Term 3 (late Sept) and
> Term 4 (late Nov). **Go and watch a school do it. Then build it.**

**BUILD:** Attendance (mobile, <10 seconds per class) · Gradebook · **AI report card
generation** (cached rubrics + house style, Batch overnight) · **Teacher review & approval —
nothing reaches a parent unapproved.**

**🚪 GATE:** Cost per student per year of a report card — show the arithmetic · Two teachers
edit the same mark at once — what happens? · **Can an AI comment reach a parent without a
human approving it? Anything other than an absolute no = you do not ship.**

**🏁 SHIP:** A real teacher writes real reports with your product. **Measure it: hours before,
hours after.** That number is your entire go-to-market.

---

## PHASE 4 — Parents, Money & LMS-lite · Weeks 13–15 (12–30 Oct) · 120h

**BUILD:** Parent portal + app + messaging · Fee invoicing & tracking · Assignments +
submissions (LMS-lite) · **Google Classroom sync** — absorb the LMS, don't fight it.

**🚪 GATE:** Trace a grade from a teacher's phone → parent's phone → report card.
**How many times was it typed? Only "once" is acceptable.** · What happens on bad internet?

---

## PHASE 5 — Hardening, Trust & Pilots · Week 16 + buffer (2 Nov – 4 Dec)

**BUILD:** Security hardening · Full RLS audit · **Paid external human review of the schema
and RLS policies — 8–10 hours of a senior engineer. This is the single best money you will
spend.** · Backups restored, not assumed · Performance at 2,000 students · Self-serve
onboarding · **The public pricing page** · Security questionnaire answers, written.

**🚪 FINAL GATE:** *"Where is our data, who can see it, what if you're breached, and can we
export everything and leave?"* — **answer all four out loud, no notes.** · **Restore the
database from a backup. Actually do it. Time it.**

**🏁 6 NOVEMBER: v1.00 code-complete.** Then four weeks of buffer, pilot onboarding, and
selling January contracts.

---

## When you fall behind (and you will)

**Cut scope. Never cut the gate. Never cut the schools. Never cut Sunday.**

Priority order, decided now while you're calm:
1. **Migration agent** — never cut. It is the company.
2. **Report cards** — never cut. It is the sale.
3. **Record spine + RLS** — never cut. It is the trust.
4. Parent app → v1.1 · 5. Billing → v1.1 · 6. LMS-lite + Classroom sync → v1.1 · 7. Admissions → v1.1

**A school can run in January on 1–3. It cannot run on 4–7.**

---

## The scoreboard (Director updates it every Saturday)

| Metric | Target | Now |
|---|---|---|
| **Weeks shipped in a row** | unbroken | 0 |
| **Schools spoken to** | +2/week → 40 | 0 |
| Schools migrated | 3 by 12 Sept | 0 |
| **Shipped-but-can't-explain** | **0** | 0 |
| Paying schools | 1+ by December | 0 |
| Claude usage at midweek | <40% | — |
