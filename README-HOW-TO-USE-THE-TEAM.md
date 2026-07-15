# Your tech team — how to install and run it

## 1. Install (2 minutes)

Copy these into the root of your School OS repo:

```
your-repo/
├── CLAUDE.md                          ← the handbook every agent reads
└── .claude/
    └── agents/
        ├── product-manager.md
        ├── product-designer.md
        ├── fullstack-ai-engineer.md
        └── staff-reviewer.md
```

That's it. Claude Code picks them up automatically. Project-scope agents live in
`.claude/agents/`; if you want them across all your projects instead, put them in
`~/.claude/agents/`.

You can call one explicitly:

> `Use the product-manager subagent to spec attendance-taking for teachers.`

Or just describe the task and let Claude route to the right one based on the
`description` field. Explicit is better while you're learning the rhythm.

## 2. The weekly rhythm

This is the actual operating cadence. Run it every week, without exception.

| Day | What happens |
|---|---|
| **Monday** | **You** pick ONE thing to ship this week. Just one. Then: `product-manager` writes the spec. You read it and cut it down. |
| **Tuesday** | `product-designer` produces the flow, the screens, all four states, and the actual words. You approve or send it back. |
| **Wed–Thu** | `fullstack-ai-engineer` builds it, with tests. You read every explanation it gives you. **If you don't understand something, stop and ask until you do.** |
| **Friday AM** | `staff-reviewer` attacks it. Fix the 🔴 and 🟠 findings. |
| **Friday PM** | **Ship it.** Then write one paragraph to yourself: what shipped, what you learned, what's next. |

**Something usable ships every Friday.** That is the whole discipline. It is also, given
what you've told me about how you work, the thing that will keep you steady: visible
progress, every week, under your control.

## 3. The rules that make this work (not optional)

1. **You are the Architect. They advise, build, and challenge. You decide.**
   The moment you start doing whatever the agents say, you've stopped being a founder.

2. **Never skip the `staff-reviewer`.** It exists because you are alone and there is no
   one else to catch the mistake that loses a school's data.

3. **Make them disagree with you.** Try this, regularly:
   > *"Argue against this decision as hard as you can. What would a sceptical staff
   > engineer say I'm getting wrong?"*

   If all four agents always agree with you, the setup has failed and you're in an
   echo chamber. Push until you get real friction.

4. **You must understand the code.** These agents let you build fast. They do not let you
   build things you don't understand. If you can't explain your own schema without opening
   Claude, you're not the technical founder — you're a passenger. Slow down.

5. **Update `CLAUDE.md` whenever a decision changes.** It's the memory of the company.
   Stale handbook = agents confidently building the wrong thing.

## 4. What this team CANNOT do

Be honest with yourself about this, because it's where founders get hurt:

- **They don't remember.** Every session starts fresh, with only what's in `CLAUDE.md`
  and the codebase. That's why the handbook matters.
- **They don't notice what you didn't ask about.** They will not tell you a school is
  churning, or that your pricing is wrong, or that you've been building for three weeks
  without talking to a customer.
- **They won't hold you accountable.** No one is waiting for your commit.
- **They can be confidently wrong**, and the failure mode is that four agents agree with
  each other and with you. That's what `staff-reviewer` is for — and it's why you should
  still pay a real senior engineer for a few hours to review the schema and the RLS
  policies before your first school goes live.
- **They are not a co-founder.** They will not get you into a school, close a deal, take
  a "no," or sit with you at month fourteen. You still need people.

## 5. What to add later

- **`security-auditor`** — before your first paying school, and before any security
  questionnaire.
- **`data-migration-specialist`** — once the migration agent gets complex; give it its own
  memory of every weird school data format you encounter. That memory becomes proprietary.
- **`support-agent`** — the one that answers the bursar at 9pm. This one is a *product*
  feature and a margin feature, not an internal tool.
