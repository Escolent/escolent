# WEEK 0 · Escolent — 15–19 July 2026 · The Foundation Sprint

> **This is your first Claude Code week. You are not writing product code yet.**
> You are producing the five documents that are catastrophically expensive to get wrong later —
> and learning the team's rhythm on low-risk work.
>
> **Five days. Then Week 1 starts Monday 20 July.**

---

## Day 1 (Wed 15 July) — Install the rig

**Learn (2h):** `Claude Code 101` — the Explore → Plan → Code → Commit loop.

**Do (6h):**
1. Install Claude Code. Create the repo (`school-os`). Git init. Push to GitHub (private).
2. Copy in: `CLAUDE.md`, `.claude/agents/` (all six), `TEAM-OS.md`, `PROGRAM.md`,
   `COST-DISCIPLINE.md`, `docs/`, `templates/`, and the empty folders.
3. **Set the main session to `/model opusplan`** — Opus plans, Sonnet executes.
4. Run `/usage` and note where you start. Check it every day this week.
5. **Test each agent with a trivial task.** Confirm they're being picked up. If `staff-reviewer`
   doesn't attack something, its description is wrong — fix it.

**Ship:** repo live, six agents responding, `/usage` under 10%.

---

## Day 2 (Thu 16 July) — The PRD becomes real

**Learn (2h):** `Claude Code in Action` (start) — context management.

**Do (6h):**

`docs/PRD.md` already exists — I drafted it. **It is v0.9 and it is full of my assumptions.**
Your job today is to make it yours.

> **Prompt:**
> *"Use the product-manager subagent. Read docs/PRD.md, CLAUDE.md and PROGRAM.md. Challenge
> every assumption marked ⚠️. Tell me which ones are dangerous, which are safe, and what
> you'd need from a real school to confirm each. Then rewrite the PRD as v1.0-draft with the
> weak assumptions clearly flagged as unverified. Do not invent facts about schools."*

**Then — the most important 3 hours of the week:**
**Email 15 schools.** ISASA members. Use `templates/school-interview.md`. Ask for 20 minutes.

> **You cannot finish the PRD without them. The `product-manager` agent is instructed to
> refuse to spec anything you can't describe from a real school's workflow. That block is
> deliberate. Do not work around it.**

**Ship:** PRD v1.0-draft committed · 15 emails sent.

---

## Day 3 (Fri 17 July) — The data model ⚠️ THE BIG ONE

**Learn (2h):** `Claude Code in Action` (finish).

**Do (8h):** This is the most consequential day of Week 0. **Get the data model wrong and
you rewrite the company in month four.**

> **Prompt:**
> *"Use the fullstack-ai-engineer subagent. Read docs/PRD.md and CLAUDE.md. Produce
> docs/DATA-MODEL.md: the full domain model for a multi-tenant school records system —
> tables, columns, keys, relationships, and the RLS policy for every table holding student data.*
>
> *Handle these explicitly, because they are where school systems go wrong:*
> - *a student who changes class mid-term, and a student who leaves and returns*
> - *a school with two campuses, and a school with a September vs January year start*
> - *academic years, terms, and the fact that a mark belongs to a term, not a date*
> - *a guardian with children at the same school; a child with separated guardians who must
>   see different things*
> - *a teacher who teaches at two schools on our platform*
> - *twelve years of history, and a report card that must still render as it did in 2019*
> - *soft deletes and full auditability — we never lose a record*
>
> *For each decision, state the trade-off and what breaks if we choose the other way.
> Do not pick silently."*

**Then:**
> *"Use the staff-reviewer subagent. Attack docs/DATA-MODEL.md. Where does this break at
> 3,000 schools? Where can School A see School B's data? What's the query that becomes a
> full table scan in year three? Where can a mark be silently lost?"*

**Then — you, alone, with Claude closed:** read the model and **draw it by hand on paper.**
If you can't draw it, you don't understand it, and you are not ready to build on it.

**Ship:** `docs/DATA-MODEL.md`, reviewed, and you can draw it from memory.

---

## Day 4 (Sat 18 July) — Architecture + security

**Do (8h):**

> **Prompt:**
> *"Use the fullstack-ai-engineer subagent. Read docs/PRD.md and docs/DATA-MODEL.md. Produce
> docs/ARCHITECTURE.md covering:*
> - *system diagram: Next.js, Supabase (EU), Cloud Run for long jobs, pgvector*
> - *the multi-tenancy and RLS model, explained so an IT manager could follow it*
> - *the three environments and the rule that real student data never leaves production*
> - *the AI gateway: `ai.run(task, input)`, the prompt store, the call log, the evals harness*
> - *how we'd switch AI providers in a day, and how the evals harness proves it works*
> - *backups, restore, and the disaster-recovery drill*
> - *the breach response plan*
> - *what breaks first at 3,000 schools and 1.8M students*
>
> *State every trade-off. Write the ADRs into docs/DECISIONS.md."*

**Then `staff-reviewer` attacks it.**

**Ship:** `docs/ARCHITECTURE.md` + ADRs.

---

## Day 5 (Sat/Sun overflow → or Mon AM) — UX blueprint + design system

**Do (8h):**

> **Prompt 1:**
> *"Use the product-designer subagent. Read docs/PRD.md. Produce design/UX-BLUEPRINT.md:*
> - *the information architecture — what lives where, in one map*
> - *the primary journey for each of the six personas, start to finish*
> - *the five screens that matter most, and why*
> - *the empty state for a brand-new school (this is the one that makes or breaks onboarding)*
> - *the three moments where trust is won or lost"*

> **Prompt 2:**
> *"Now produce design/DESIGN-SYSTEM.md: colour, type scale, spacing, the component list, the
> rules for the four states (empty/loading/error/full), the mobile rules, accessibility
> minimums, and the tone of our copy — a bursar must understand every word.*
> *Build for confidence, not delight. These people manage children's records."*

**Ship:** UX blueprint + design system.

---

## The rule for this whole week

**These documents are living, not sacred.** They will be wrong in places, and schools will
correct them. **The point is not to be right — it's to have something specific enough to be
*proven wrong* cheaply, before you've built on top of it.**

**Nothing in Week 0 substitutes for the 15 emails on Day 2.** If you finish the week with
five beautiful documents and zero school conversations, **the week was a failure.**

---

## Week 0 checklist

- [ ] Claude Code installed, `/model opusplan` set, six agents responding
- [ ] Repo live, everything committed
- [ ] `docs/PRD.md` → v1.0-draft, assumptions flagged
- [ ] `docs/DATA-MODEL.md` — reviewed, and **you can draw it from memory**
- [ ] `docs/ARCHITECTURE.md` + ADRs in `docs/DECISIONS.md`
- [ ] `design/UX-BLUEPRINT.md`
- [ ] `design/DESIGN-SYSTEM.md`
- [ ] **15 schools emailed · at least 2 conversations booked**
- [ ] `/usage` still under 25% — if not, read `COST-DISCIPLINE.md` again
