# INDEX — Where everything lives

> Read top to bottom. This is the whole company, in order.
> **A new co-founder should be able to read this list and know everything in half a day.**

## Read first (in this order)
| File | What it is | Read when |
|---|---|---|
| `CLAUDE.md` | The constitution. Who we are, the promise, the six personas, the non-negotiables, the stack. **Loaded on every session — keep under 200 lines.** | Always |
| `TEAM-OS.md` | How the team works: comms, artifacts, rituals, Definition of Done, data rules, co-founder onboarding | Once, then reference |
| `PROGRAM.md` | The plan, the phases, the Knowledge Gates, the scoreboard | Every Monday |
| `COST-DISCIPLINE.md` | How to run six agents on $100/month without hitting the wall | Before you change any `model:` line |
| `WEEK-0.md` | **The foundation sprint, 15–19 July. Start here.** | Now |

## The foundation documents (written ONCE, in Week 0)
| File | What it is | Built by |
|---|---|---|
| `docs/PRD.md` | **The anchor.** Problem, promise, personas, scope IN and OUT, success metrics, the bet | `product-manager` |
| `docs/DATA-MODEL.md` | ⚠️ **The most expensive thing to get wrong.** Tables, keys, relationships, RLS policies | `fullstack-ai-engineer` |
| `docs/ARCHITECTURE.md` | Multi-tenancy, environments, AI gateway, backups, breach plan, scale | `fullstack-ai-engineer` |
| `design/UX-BLUEPRINT.md` | Information architecture + the primary journey for each of the six personas | `product-designer` |
| `design/DESIGN-SYSTEM.md` | Colour, type, spacing, components, the four states, mobile, accessibility, copy tone | `product-designer` |

## The living record
| Folder | What goes in it | Who writes it |
|---|---|---|
| `docs/DECISIONS.md` | Every decision someone will later ask "why?" about | Architect |
| `docs/RISKS.md` | The risk register, reviewed at every phase end | program-director |
| `docs/incidents/` | Blameless post-mortems. Every incident ends with a new test. | Architect |
| `specs/` | `YYYY-Wnn-feature.md` — what we're building and **what's OUT** | product-manager |
| `design/` | `YYYY-Wnn-feature.md` — flow, screens, four states, the actual words | product-designer |
| `reviews/` | `YYYY-Wnn-feature.md` — 🔴🟠🟡 findings | staff-reviewer |
| `worklog/` | `YYYY-Wnn.md` — standups, agent logs, Saturday retro, scoreboard | everyone |
| `worklog/demos/` | **The 2-minute Friday demo video.** 16 of these in a row is the most persuasive artifact you will ever show an investor. | Architect |
| `research/` | **One file per school conversation.** This is the company's proprietary moat. | Architect → co-founder |
| `templates/` | Blank templates for the above | — |

## The team
| File | Agent | Model |
|---|---|---|
| `.claude/agents/program-director.md` | Owns the plan, the gates, the timeline | sonnet |
| `.claude/agents/product-manager.md` | Specs. Says no. | sonnet |
| `.claude/agents/product-designer.md` | Flows, screens, copy | sonnet |
| `.claude/agents/fullstack-ai-engineer.md` | Builds it, with tests | sonnet |
| `.claude/agents/staff-reviewer.md` | **Can block a ship.** Weekly, on the diff. | **opus** |
| `.claude/agents/codebase-explorer.md` | Read-only search. Cheap. Use first. | haiku |
| `.claude/skills/` | Lessons that graduated into permanent rules | everyone |

## The rule that holds it together
**If it isn't written down, it didn't happen.**
