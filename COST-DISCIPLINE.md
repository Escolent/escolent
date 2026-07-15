# COST-DISCIPLINE.md — Running the Escolent Team on $100/month

> **The constraint:** Claude Max 5x, $100/month, 60 hours/week of building.
> **The verdict: it works — but only with the discipline below.** Break these rules and
> you will hit a weekly wall with days of work waiting and no way to buy your way out.

---

## What you're actually buying

- Max 5x gives roughly **140–280 hours/week of Claude Code on Sonnet.** At 60 hours/week,
  **you are comfortably inside that — on Sonnet.**
- **But Opus auto-switches to Sonnet at ~20% of usage on Max 5x.** Run everything on Opus
  and you burn your Opus allowance in about two days, then get downgraded silently.
- **There are two weekly caps:** one across all models, one for Sonnet only. Either one
  blocks you.
- **Everything shares one pool** — Claude chat, Claude Code, Cowork. Long strategy chats
  eat your coding budget.
- **Subagent-heavy workflows use roughly 7x the tokens of a single-thread session**, because
  each subagent carries its own context window. **You just hired six. This is the risk.**
- **Anthropic does not publish exact token quotas.** Check `/usage` inside Claude Code.

---

## The model assignments (already applied — do not "upgrade" these)

| Agent | Model | Why |
|---|---|---|
| `codebase-explorer` | **haiku** | Highest call volume, lowest judgement needed. Haiku is ~⅓ Sonnet's cost. |
| `product-manager` | **sonnet** | Writing specs. Sonnet is more than enough. |
| `product-designer` | **sonnet** | Same. |
| `fullstack-ai-engineer` | **sonnet** | **The biggest token consumer by far.** Opus here would end you. Anthropic's own recommended pattern is *plan with Opus, execute with Sonnet*. |
| `program-director` | **sonnet** | Reads plans, asks questions, updates a file. |
| `staff-reviewer` | **opus** | **The only Opus agent.** It holds the company-ending risk — data leaks, lost marks. Runs **once a week on the diff**, not per task. That's where deep judgement is worth the spend. |

**Main session:** run `/model opusplan` — Opus plans, Sonnet executes. This is the single
highest-leverage setting available to you.

---

## The ten rules

1. **Sonnet is the default. Opus is a decision, not a habit.**
2. **Use plan mode (Shift+Tab) before anything big.** Reviewing a plan costs a fraction of
   redoing the work. This is the cheapest quality upgrade available.
3. **Never `@`-import a large file.** It injects the whole thing. Point Claude at the *path*
   and let it read what it needs.
4. **Search with `codebase-explorer`, not the main session.** Reading 15 files to find one
   function is the dominant hidden cost of agentic coding.
5. **Don't convene the team for small work.** A copy fix does not need a spec, a design and
   a review. **Full chain only for a real feature.**
6. **`staff-reviewer` runs weekly on the diff, not per commit.** Opus judgement, batched.
7. **Keep `CLAUDE.md` under ~200 lines.** It loads on every single session. `TEAM-OS.md`,
   `PROGRAM.md` and `docs/` are read *on demand*, never auto-imported. Keep it that way.
8. **`/compact` often. Fresh session for every unrelated task.** A bloated context is a
   bloated bill.
9. **Do strategy work in this chat, coding work in Claude Code** — and remember they share
   one budget. A three-hour strategy session on Wednesday steals Thursday's coding.
10. **Watch `/usage` every Monday.** If you're above 40% by Wednesday, the team is too heavy
    for the task, not the other way round.

---

## The escape hatch, if you hit the wall

In priority order:
1. **Drop `staff-reviewer` to Sonnet** for routine weeks; Opus only for security and
   migration reviews.
2. **Cut the full agent chain** for anything that isn't a real feature.
3. **Upgrade to Max 20x ($200)** — but only after you've applied every rule above and still
   hit the cap with real work waiting. **Not a day sooner.** Note that Max 20x auto-switches
   Opus→Sonnet at 50% rather than 20%.
4. **Never** solve a limit problem by working sloppier. Solve it by working narrower.

---

## Your product's own AI spend is a SEPARATE budget

Do not confuse these two:

- **Building the product** → Claude Max subscription ($100/mo, this document)
- **The AI inside the product** (migration agent, report writer) → **Claude API, pay per token**

Product AI targets, enforced by `fullstack-ai-engineer`:
- **Under $2 per student per year, all-in** (against $35–65 of revenue)
- **Prompt caching** on every repeated input — school rubrics, house style, syllabus.
  Cache reads cost ~10% of base input.
- **Batch API** for anything that can run overnight — report cards especially. **50% off.**
- **Haiku** wherever it suffices — roughly ⅓ of Sonnet's price.
- **Every AI call's cost is logged.** If a feature's cost per student is unknown, it isn't done.

During the build, product AI spend should stay under ~$50/month. **Total burn: ~$250/month.**
