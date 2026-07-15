# PROGRAM.md — Escolent · The Learn & Build Program

> **Owner:** Tychique Lesambo (the Architect) · **Enforced by:** `program-director`
> **Start:** Monday 20 July 2026
> **SPRINT: 60h/week (Mon–Sat, 10h/day, Sunday OFF) for 8 weeks — Weeks 1–8**
> **Then: 40h/week from Week 9 onward**
> **v1.00 code-complete: Friday 6 November 2026**
> **Buffer + pilots + sales: 9 Nov – 4 Dec** · **Live in schools: January 2027**

---

## What the sprint buys you

8 weeks at 60h instead of 40h = **+160 hours ≈ 4 extra weeks of capacity.**

**We are not spending it on more features. We are spending it on BUFFER.**
v1.00 moves from 4 December to **6 November**, leaving four weeks of slack before the
January window. Buffer is worth more than scope. Every startup that dies on a deadline
dies because it had no slack when the unexpected arrived — and the unexpected always arrives.

**And it pulls the Migration Agent to mid-September**, which means the demo video exists
*before* the October–November buying season, not after it.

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

**Learning is just-in-time.** You learn a skill in the days immediately before the phase
that uses it. Never months early (you'll forget) and never after (you'll build it wrong).

**A phase cannot start until its Knowledge Gate is passed.** The Director asks the questions.
**You answer from your own head, with Claude closed.** Fail = you don't start. No exceptions,
no self-granted passes.

---

## PHASE 0 — Foundations & The Rig · Weeks 1–2 (20–31 July) · 120h

**LEARN (~14h):** `Claude Code 101` → `Claude Code in Action` → `Introduction to Subagents`
→ `Introduction to Agent Skills`

**BUILD:**
- Repo, `CLAUDE.md` (<200 lines), the six agents, the `.claude/skills/` directory
- Supabase (EU region), auth
- **Multi-tenant schema with Row-Level Security** — schools, students, guardians, staff
- **🚨 The synthetic school generator** — 1,400 fake students, 12 years of deliberately messy
  fake history. **Real children's data never enters a dev environment. Ever.**
- Three environments: dev (synthetic only) / staging / production
- CI, first deploy, **tested** backups
- First Skills: `rls-policy-pattern`, `supabase-migration-pattern`, `ai-gateway-call`

**🚪 GATE:** Explain the Explore→Plan→Code→Commit loop · What is a subagent's own context
window and why does it cost 7x? · **Show me how School A cannot read School B's data —
which layer enforces it, and what happens if you forget a policy?** · When does a Skill
fire vs. a subagent?

**🏁 SHIP:** "Hello School" — two schools, deployed, and you can *prove* neither sees the other.

---

## PHASE 1 — The Record Spine + AI Gateway · Weeks 3–5 (3–21 Aug) · 180h

**LEARN (~13h):** `Claude Platform 101` → **`Building with the Claude API`** ⭐ (8–10h)

**BUILD:**
- Students, guardians, staff, classes, enrolment, admissions
- **The AI gateway** — one `ai.run(task, input)`. Nothing else imports an AI SDK.
- **Prompt store** (versioned, in Postgres) · **AI call log** (model, tokens, cost, latency,
  human-corrected y/n) · **Evals harness** (20+ real examples, known-good answers)

**🚪 GATE:** **Explain prompt caching — what's cached, what it costs. Now calculate the cost
of 1,400 report cards with and without it.** · When do you use the Batch API? · How does
tool use let the migration agent write to Postgres? · **Why one gateway — what breaks
without it?** · Show me the evals harness and how you'd test a different provider with it.

**🏁 SHIP:** Spine live. Gateway live. Every AI call logged **with its cost**.

---

## PHASE 2 — The Migration Agent 🏆 · Weeks 6–8 (24 Aug – 12 Sep) · 180h

> **This is the company. Everything else is downstream of this working.**

**LEARN (~4h):** `Introduction to Model Context Protocol`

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

**LEARN:** No new courses. **Re-read your caching + Batch notes before Week 10.**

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

**LEARN:** `Claude with Google Cloud's Vertex AI` (data residency) · `AI Fluency for Educators`
(**a selling course, not a build course** — you're asking schools to let an AI write about
their children).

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
| Courses completed | 8 | 0 |
| Knowledge gates passed | 6 | 0 |
| **Weeks shipped in a row** | unbroken | 0 |
| **Schools spoken to** | +2/week → 40 | 0 |
| Schools migrated | 3 by 12 Sept | 0 |
| **Shipped-but-can't-explain** | **0** | 0 |
| Paying schools | 1+ by December | 0 |
| Claude usage at midweek | <40% | — |
