# TEAM-OS.md — How the Escolent Team Works

> We are a remote, asynchronous, six-person tech team moving at YC pace.
> **The Architect (Tychique) is human. The other five are agents. All six work in writing.**
>
> The rule that makes this real: **if it isn't written down, it didn't happen.**
> Chat evaporates. Artifacts persist. A co-founder joining in month four must be able to
> read this repo and know everything, without asking you a single question.

---

## 1. The team

| Who | Role | Decides | Reports in |
|---|---|---|---|
| **Architect** (human) | Founder. Final authority on everything. | Everything | `worklog/` |
| **program-director** | Owns the plan, the gates, the timeline, the scoreboard | Nothing — *enforces* | `PROGRAM.md`, `worklog/` |
| **product-manager** | Specs, scope, saying no | Nothing — *recommends* | `specs/` |
| **product-designer** | Flows, screens, states, copy | Nothing — *recommends* | `design/` |
| **fullstack-ai-engineer** | Builds it, with tests | Nothing — *builds* | `worklog/`, code |
| **staff-reviewer** | Attacks it before it ships | **Can block a ship** | `reviews/` |

**Only two entities can stop a ship: the Architect, and the staff-reviewer (on 🔴 findings).**
Everyone else recommends. When two agents disagree, they both state their case in writing
and **the Architect decides — and records the decision in `docs/DECISIONS.md`.**

---

## 2. How we communicate (this is a remote team — write, don't chat)

Every agent produces a **file**, not a conversation. The file is the deliverable.

```
specs/     2026-W03-attendance.md          ← product-manager
design/    2026-W03-attendance.md          ← product-designer
reviews/   2026-W03-attendance.md          ← staff-reviewer
worklog/   2026-W03.md                     ← the week's log (all agents append)
research/  2026-07-28-stbrendans-bursar.md ← every school conversation
docs/DECISIONS.md                          ← every architectural decision, forever
docs/RISKS.md                              ← the risk register
```

**The handoff chain, and nobody skips a link:**

```
Architect states problem
   → product-manager writes specs/<week>-<feature>.md
   → product-designer writes design/<week>-<feature>.md
   → fullstack-ai-engineer builds + appends to worklog/<week>.md
   → staff-reviewer writes reviews/<week>-<feature>.md
   → Architect decides → ships or fixes
   → program-director updates PROGRAM.md scoreboard
```

**Every agent starts its work by reading the artifact upstream of it.** The engineer does
not build from a chat message — it builds from the spec and the design, on disk. This is
what makes the team real, and it is what makes a co-founder pluggable.

---

## 3. The rituals (a real startup week)

| When | Ritual | Who | Output |
|---|---|---|---|
| **Mon 09:00** | **Planning** — the week's ONE thing, the learning block, last week's school count | `program-director` | `worklog/<week>.md` opened |
| **Daily, 15 min** | **Standup** — 3 lines: what I did, what I'm doing, what's blocking me | Architect writes it | appended to `worklog/<week>.md` |
| **Wed** | **Mid-week check** — are we shipping Friday? If not, cut scope NOW, not Friday | `program-director` | scope decision recorded |
| **Fri 09:00** | **Review** — staff-reviewer attacks the work | `staff-reviewer` | `reviews/` |
| **Fri 14:00** | **Demo** — record a 2-minute screen video of what shipped | Architect | `worklog/demos/` |
| **Fri 15:00** | **Retro + comprehension check** — explain what you built, with Claude closed | `program-director` | scoreboard updated |

**The Friday demo video is not ceremony.** Twenty of them, in sequence, is the single most
persuasive artifact you can put in front of YC, an investor, or a co-founder. **It is proof
of velocity, and velocity is the thing they're actually buying.** Never skip it.

---

## 4. Definition of Done

A thing is **not done** until **all** of these are true. No partial credit.

- [ ] Spec exists in `specs/` and says what's OUT, not just what's in
- [ ] Design exists in `design/` with **all four states** (empty, loading, error, full)
- [ ] Code is written **and has tests on every path touching a grade, mark, or record**
- [ ] **RLS policy exists** for every new table holding student data
- [ ] Any AI call goes **through the gateway**, is **logged**, and its **cost per student
      per year is stated in the worklog**
- [ ] `staff-reviewer` has attacked it and all 🔴 and 🟠 findings are fixed
- [ ] It is **deployed** and the Architect has used it as a real user would
- [ ] **The Architect can explain how it works with Claude closed**
- [ ] Any decision worth remembering is in `docs/DECISIONS.md`

**"It works on my machine" is not done. "Claude wrote it and it seems fine" is not done.**

---

## 5. How the agents learn (they are not static)

Every agent now has `memory: project`. That means they accumulate knowledge across weeks.
**But memory only compounds if they're told to write to it.** So:

**Every agent, at the end of a task, records what it learned:**
- `product-manager` → what schools actually ask for vs. what we assumed; where the Architect over-scopes
- `product-designer` → patterns that worked, copy that confused a real bursar
- `fullstack-ai-engineer` → our conventions, our idioms, mistakes it keeps making
- `staff-reviewer` → the anti-patterns that keep recurring in this codebase
- `program-director` → where the Architect consistently underestimates, which failures repeat

**And when a pattern is worth enforcing, it graduates into a Skill** in `.claude/skills/`:
`rls-policy-pattern`, `supabase-migration-pattern`, `ai-gateway-call`, `report-agent-prompt-style`.

> **A Skill is how a lesson becomes permanent.** This is the mechanism by which the team
> actually gets better instead of repeating itself. Write one whenever you explain the same
> thing twice.

---

## 6. Token and cost discipline (nobody was watching this)

Subagent-heavy workflows can burn **~7x the tokens** of a single-threaded session, because
each subagent carries its own context window. You are budget-tight. So:

- **Don't spawn the whole team for small work.** A copy fix does not need a spec, a design,
  and a review.
- **Match the model to the job.** Keep `fullstack-ai-engineer` and `staff-reviewer` on Opus —
  they hold the risk. Drop `product-manager`, `product-designer` and `program-director` to
  Sonnet for routine weeks; raise them to Opus for hard ones. Change the `model:` line.
- **Use `Explore`-style read-only work on Haiku** where you just need to find something.
- **Watch your Claude Max limits.** If you're hitting them by Wednesday, the team is too
  heavy for the task, not the other way around.

---

## 7. Data protection (the gap that could have ended us)

**🚨 Rule: real children's data NEVER touches a development environment. Ever. No exceptions.**

- Three environments: **dev** (synthetic data only), **staging** (synthetic + one consenting
  pilot school), **production** (real, EU region, encrypted, backed up).
- **Build a synthetic school generator in Phase 0** — 1,400 fake students, 12 years of fake
  history, deliberately messy. You need it to test anyway, and it removes the temptation.
- A school's data may only be migrated into production, under a signed data processing
  agreement.
- **Before a single real record enters the system:** a written DPA, a breach response plan,
  a documented deletion path, and an export path ("you can leave any time" is a sales
  feature — make it true).
- Everything is logged. Who accessed what, when.

---

## 8. When something breaks (write this now, use it in February)

1. **Stop.** Don't fix in production while guessing.
2. **Is student data exposed or lost?** If yes → this is a 🔴 incident. Contain first, notify
   the school within 24 hours, and be honest. **A school forgives a bug. It does not forgive
   being lied to.**
3. Fix. Then write a blameless post-mortem in `docs/incidents/`.
4. Add a test that would have caught it. **Every incident ends with a test.**

---

## 9. Plugging in a co-founder

The whole system above exists so that this takes **one day, not one month.**

When they join:
1. They read: `CLAUDE.md` → `TEAM-OS.md` → `PROGRAM.md` → `docs/DECISIONS.md` →
   the last 4 weeks of `worklog/` → all of `research/`. **That's the company, in four hours.**
2. Update the team table in section 1 with their name, their role, and — critically —
   **what they now decide** (the Architect gives away real decision rights or the co-founder
   is an employee with equity, not a co-founder).
3. They own `research/` and the school pipeline from day one. That is the gap you have.
4. Add `CO-FOUNDER.md`: what they own, what you own, what you decide together, and how you
   resolve a deadlock. **Write this before the equity conversation, not after.**
5. Give them the `Introduction to Claude Cowork` course. It's how a non-technical co-founder
   becomes useful inside this system without touching code.

---

## 10. The five numbers on the wall

Updated every Friday. If these move, the company is alive.

1. **Weeks shipped in a row** (target: never break the streak)
2. **Schools spoken to** (target: +2 every week, no exceptions)
3. **Schools migrated** (target: 3 by Week 10)
4. **Things shipped I cannot explain** (target: **0**)
5. **Days until 4 December**
