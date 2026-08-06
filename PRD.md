# PRD — Escolent

> **Status:** v1.0 — **written from research and founder judgement, NOT yet from customers.**
> **This document is not final until real school conversations are logged in `research/` (currently empty).**
> Every assumption below is marked ⚠️. Kill or confirm each one with a real school.
>
> **Owner:** Architect · **Maintained by:** `product-manager` · **Last updated:** 6 August 2026
>
> **Who this is for:** the Architect, Anthony (go-to-market), and Charti (a working
> teacher) — three different readers, one document, meant to be understood in a single
> read by all three. If a sentence needs a computer-science degree to parse, it's a bug
> in this document, not a fact about the reader.
>
> **What changed in this revision (v0.9 → v1.0):** the previous version of this
> document only covered the "record spine" (student records, attendance, gradebook,
> report cards, admissions, fees, migration). Since then, the team has designed —
> but mostly not yet built — a second wave of work: a deeper "understanding engine,"
> a way to plug into a school's existing learning platform (LTI), a WhatsApp-based
> way to reach teachers and parents, and a payments feature. This revision adds that
> whole second wave honestly: what's real, what's still a guess, and what depends on
> other people (Meta, a technical spike, a design project that hasn't started) before
> we can promise it to anyone. The original problem statement, promise, and Scope-OUT
> table below were already right and are carried forward largely unchanged.

---

## 1. The problem, in plain terms

A fee-paying independent or international school runs on eight to twelve separate
pieces of software: a school-management system, a separate finance system, a separate
learning platform, a separate curriculum tool, a separate admissions tool, a separate
parent app, separate payments, separate wellbeing tracking, separate timetabling.

**None of them talk to each other.** So a mark a teacher enters in one place gets
re-typed into another system to appear on a report card, then re-typed again for an
official return, and the parent's app shows something different from all three.

The pain is not "too many logins." The pain is **typing the same thing more than once**,
and the hours that eats, week after week.

Concretely:
- Report writing eats evenings and weekends, twice a term, for every teacher.
- The deputy head personally chases dozens of teachers for comments, then reformats
  them by hand into a single document.
- The bursar cannot say, off the top of her head, what the school's total software
  bill actually is.
- Leaving the current system is so painful that schools stay with tools they openly
  dislike, for years, because switching feels riskier than staying.

**⚠️ ASSUMPTION, not yet confirmed:** report writing is the #1 felt pain. This needs
to be checked against real schools. If it turns out to be fee collection or admissions
instead, this document changes.

---

## 2. The bet we're making

Escolent's short-term pitch is simple: **stop the re-typing.** One system, one login,
your existing mess brought in for free in days, not months.

But that alone is not why the company should exist for the next ten years. Every
competitor can eventually copy "one system that talks to itself." The bet underneath
that — the reason we think Escolent is worth building rather than just another SIS —
is this:

> **A record system that also understands, over time, what each individual student
> actually understands — not just what mark they got — becomes more valuable to a
> school the longer it's used, because it accumulates a kind of insight no rival
> product has.** A grade tells you a student scored 62%. It doesn't tell you whether
> they genuinely grasped the topic or got lucky pattern-matching their way through it.
> That second thing — real understanding versus surface understanding — is what a
> good teacher tries to hold in their head for 150 students at once, and mostly can't.

This is the company's long-run differentiator, not a nice-to-have feature. It is
**designed, not yet built** (see §5). Building the first small, honest version of it
is the real near-term goal of this document (§5) — deliberately smaller than the full
idea, and deliberately not dependent on anything unproven.

**Why now, not later:** not because a school is waiting on it — **no school has asked
for this yet** (⚠️ see §14). It's being scoped now because it's the thing that makes
Escolent worth more than a cheaper SIS, and the team believes it's buildable in weeks,
not months, on top of what already exists.

> ### The one-sentence promise
> **"You will never type the same thing twice."**
>
> Every feature must serve this. If a feature doesn't remove double-entry, remove
> drudgery, or protect the record, it doesn't belong in the current build.

---

## 3. Who it's for

**Beachhead:** fee-paying independent, private and international schools (IB, Cambridge,
IEB, Pearson, national independents), roughly 200–2,000 students, English-medium,
outside the US, and — in parallel — Francophone Africa. Physical and online schools both.

Six people matter. We design for #1, sell to #2 and #3, have to survive #4, must win
#5, and get amplified by #6:

1. **Deputy Head / Director of Studies** — our champion. Owns reports, timetables, exam
   entries. Drowning in report cycles.
2. **Bursar / Business Manager** — the economic buyer. Cares about total cost, audit,
   risk. Not about AI.
3. **Head** — signs the contract. Cares about teacher burnout and parent satisfaction.
4. **IT Manager** — the blocker. Can kill the deal on security grounds alone.
5. **Teacher** — see below. Didn't choose this software and doesn't want new software.
6. **Parent** — hundreds per school, on a phone, our loudest amplifier if we get it right.

### The Teacher — the person this document most needs to get right

Charti is a teacher. If you take one persona seriously in this document, it should be
her, because she is also the persona most likely to quietly kill this product if we
get it wrong.

Here is what we know to be generally true about teachers as a group, not made up about
any one teacher: **a teacher hates new software.** Not because teachers are stubborn —
because every piece of software a school has ever bought them has meant more typing,
more logins, more admin, on top of an already full day. A teacher who is asked to
adopt one more tool doesn't file a complaint. She just quietly doesn't use it, or uses
it as little as possible, and that's the end of the rollout — no announcement, no
meeting, just silence.

Report-writing season is the sharpest version of this pain: dozens of report comments,
written from memory, at night, after everything else is done. If Escolent adds one more
step to that evening, it has already failed with teachers, no matter how good the
underlying idea is.

**We do not have a real conversation with a real teacher on file yet** (`research/` is
empty — see §14). Everything above is the company's honest, general belief about
teachers, not a fact about any specific person or school. §13 asks Charti directly
whether it matches her actual experience — that answer matters more than anything else
in this document.

---

## 4. What's actually true today: built, designed, or blocked

This is the single most important section for keeping everyone's expectations honest.
Three different words mean three very different things below:

- **Built** — exists in the product right now, has been used, works.
- **Designed** — a real, detailed plan exists (written up for the engineering team),
  but no code has been written for it yet.
- **Blocked** — can't even start yet, because something outside our control, or a
  whole missing piece of design work, has to happen first.

| Piece | Status | What that actually means |
|---|---|---|
| **The record spine** — student & guardian records, staff, classes, enrolment, attendance, gradebook, migration of a school's existing mess, AI-drafted report-card comments, the security foundation that keeps one school's data invisible to every other school | **Built** | This is real, working software today. It is what a school would actually get if they signed up right now. |
| **The understanding engine** (§2's long-run bet, in its first small form) | **Designed, not built.** This is the near-term MVP — see §5. | A detailed plan exists. Nobody has written the code yet, but it's buildable now, on top of what already exists, without waiting on anyone else. |
| **LTI** (a way to embed Escolent's understanding engine inside a school's *existing* learning platform, instead of asking them to move their coursework to us) | **Designed, but genuinely unproven.** | See §12. The specific technical trick this depends on has not been shown to actually work. The team's own honest guess, going in, is that it probably *doesn't* work as simply as hoped. |
| **WhatsApp** (asking Escolent a question about a student, or getting an update, over WhatsApp instead of an app) | **Designed, but blocked on Meta's approval process.** | This isn't a technical risk — it's a paperwork one. Meta (WhatsApp's owner) has to verify our business and approve our message templates before this can go live, and that's entirely on Meta's timeline, not ours. |
| **Payments** (a parent's fee payment automatically unlocking something, e.g. results, in Escolent) | **Blocked — an entire missing system, not a small gap.** | See §12. There is no invoicing or billing system in Escolent today — not a basic one, not a manual one, genuinely none. Before the payments *feature* can even start, someone has to design the whole invoicing system from scratch, as its own project. That hasn't started. |

**The headline: the record spine is real and shipping. The understanding engine is the
real next thing to build. LTI, WhatsApp, and Payments are real, seriously-designed
ideas for later — not promises, and not on anyone's calendar yet.**

---

## 5. The real near-term plan: the understanding engine, on what we've already built

This is the actual answer to "what is Escolent building next," and it deliberately
does **not** depend on LTI, WhatsApp, or Payments working out.

**What it is, in plain terms:** today, when Escolent's AI drafts a report-card comment,
the only thing it has to go on is whatever free-text notes the teacher typed in. It
never looks at the mark the student got, or anything the student actually wrote for an
assignment. The near-term plan closes that gap for one specific, common kind of
schoolwork — a student's own written answer to an open-ended question — so that the
AI's draft comment can be backed by real evidence ("this student's answer shows they
confused X and Y," with the actual quoted sentence), not just the teacher's memory.

**How a teacher would actually experience it:** while grading, or while writing a
report, a teacher can ask to see a short, evidenced judgement — did this student
genuinely understand the topic, or pattern-match their way through it — with a real
quote from the student's own work as the evidence. The teacher can accept it, edit it,
or throw it away. It never writes itself into the report without the teacher saying
yes, exactly like every other AI-drafted content in Escolent today (see §9).

**Why this is buildable now, and the other three aren't:** it runs entirely on tables
that already exist in the gradebook we've already shipped. It doesn't need a new
external platform (LTI), a third party's approval (WhatsApp/Meta), or a system that
doesn't exist yet (payments/invoicing).

**Rough size:** the core version of this — the service that reasons over a student's
answer, the screen a teacher sees it on, the logging that tracks whether teachers
actually trust its suggestions, and the quality testing to make sure it isn't making
things up — is estimated at **14 to 18 working days for one engineer, roughly three to
three and a half weeks at the pace this company currently builds at.** That is a real,
sized, buildable piece of work, not a guess-sized one.

**What it deliberately does not do (yet):** it doesn't talk to a student directly —
teacher and parent only, always with a human checking first. It doesn't try to build
the rest of a full learning-platform experience (assignment authoring, a student
self-serve portal). It doesn't touch LTI, WhatsApp, or Payments. And — this is the
important caveat — **no school has asked for this either.** It's a smaller, cheaper,
faster-to-build bet than the other three, and it's reversible if it turns out to be
wrong, but it is still a bet.

The full technical detail — data model, exact wording of what the AI is and isn't
allowed to claim, testing methodology — is written up for the engineering and design
team in `specs/2026-W03-full-mvp-prd.md`. You don't need that document to understand
this one; it exists so nothing has to be re-explained when it's actually built.

---

## 6. Scope — what's actually in the product right now

The record spine, described plainly:

- **Migration** — brings in a school's existing mess (spreadsheets, PDFs, even
  photographed paper registers) and stands up a working, populated school in under
  72 hours, for free. This is the single feature the whole company's strategy depends
  on most (see §11, "the bet").
- **Student records** — students, guardians, staff, classes, enrolment, in one place.
- **AI-drafted report cards** — drafts every comment from what a teacher actually
  typed, in the teacher's own voice and the school's house style. **A teacher must
  approve it before it goes anywhere near a parent. Always.**
- **Attendance** — a full class register, marked in under 10 seconds, on a phone.
- **Gradebook** — one place to enter marks, assessments feed everything downstream.
- **Admissions** — applications, documents, decisions.
- **Parent portal + app** — messaging, reports, attendance, fees, in one app.
- **Fee tracking** — invoices, who's paid, who hasn't. Tracking only — **not** taking
  payments. (See §12 for why the payments *feature* is a separate, much bigger, not-yet-
  started project.)
- **Lightweight coursework tools** — assignments, submissions, resources, plus syncing
  with Google Classroom rather than trying to out-build it.

**One login. One published price per student per year is the intent** — see §10 for
where that intent currently stands against the company's actual locked pricing.

**Next up, not yet built:** the understanding engine described in §5.

---

## 7. Scope — what we are deliberately NOT doing (this is the most important section)

This is stated publicly, on the record, so nobody — including us — quietly drifts into
building it without a decision:

- **Full learning-platform content authoring.** We sync with Google Classroom and
  similar tools rather than trying to replace them. Not now.
- **A full timetabling engine.** Painful to leave out, genuinely useful — but too big
  to build alongside everything else right now.
- **An AI tutor that talks directly to students.** Everything AI-generated about a
  child goes through a teacher first, always. We are not building a chatbot for kids.
- **Deep finance, accounting, HR, or payroll.** We track fees; we are not a finance
  department in a box.
- **A wellbeing or safeguarding module.** Real, important, and explicitly not this
  company's job yet.
- **Actually processing payments (taking money).** We track who's paid; we don't move
  money — see §12 for why this is further out than it might sound.
- **Higher education**, and **anything built specifically for US school districts.**
  Different buyers, different rules, not our beachhead.
- **The LTI, WhatsApp, and Payments-unlock features, as committed work.** They are
  real, seriously-designed directions (§12) — not things we are currently building or
  should describe to a prospect as available.

---

## 8. What success looks like

| What we're checking | What "success" means |
|---|---|
| Migration | A real school's real mess becomes a working system in under 72 hours, with a clear report of what needed fixing. |
| Report writing | Drops from roughly 14 hours to under 2 hours for a full teaching load, measured before and after with a real school. |
| Attendance | A full class register takes under 10 seconds on a phone. |
| Double entry | A mark is typed once, and shows up correctly in the gradebook, the report card, the parent app, and any official return — automatically. |
| AI cost | Under $2 per student per year, all-in. |
| Trust | Zero cases of one school seeing another school's data. Zero cases of AI-written content about a child reaching a parent without a teacher approving it first. |
| Commercial | 3 schools migrated by mid-September, 1 paying school by December, 5 committed for the January 2027 school year. |
| Understanding engine (once built) | No pass/fail number exists yet — it has to be calibrated against real, human-labelled examples first. Anyone quoting a specific accuracy number today is guessing. |

---

## 9. What we will never trade away

These hold no matter how much schedule pressure we're under:

1. **A school's children's data is invisible to every other school, enforced by the
   database itself** — never something application code has to "remember" to do
   correctly. This is the single hardest line in the company.
2. **No AI-written content about a child reaches a parent without a human teacher
   approving it first.** This is built into how the system works, not a setting
   someone could accidentally turn off.
3. **We never train our AI on customer data.** We say this loudly — it's a real
   competitive advantage with security-conscious IT managers.
4. **Real children's data never touches a development or testing environment.**
   Testing uses made-up data only.
5. **Nothing is ever truly deleted, and every change can be undone.** A "delete" hides
   a record; it doesn't destroy it. Backups are actually tested, not just assumed to work.
6. **A school can always take its data and leave.** This is written into the contract,
   because "you'll never be able to leave" is exactly the fear that keeps schools stuck
   with software they dislike — and we refuse to be that.
7. **Built mobile-first for teachers and parents, and built to work on bad internet.**
   Admin tools can be desktop-first; the people who matter most can't be assumed to have
   a laptop or a fast connection.

---

## 10. Pricing, in plain terms

**Published on the website, in the open. Almost nobody in this market does that.**

The company's actual locked pricing structure, as of 24 July 2026, is:

- **Core — free.** Enrolment, basic attendance, basic gradebook. This is the door-opener,
  not the product — the point is to get a school using Escolent at all.
- **Standard — $1 per student per month.** The full record spine: SIS, lightweight
  coursework tools, attendance, gradebook, parent and family messaging.
- **Advanced — $1.67 per student per month.** Everything in Standard, **plus the
  understanding engine described in §5** once it's actually built, plus deeper
  analytics and admissions/enrolment management.
- **Payments — 1% of tuition collected, optional, on top of any tier.** This cannot be
  sold or turned on until the payments system described in §12 actually exists — see
  below.

**Two honesty notes, so this section doesn't imply more certainty than the rest of the
document:**

- **The Advanced tier's headline feature — the understanding engine — is not built
  yet.** Nobody should be sold Advanced pricing on the promise of a feature that
  doesn't exist in the product today. Once §5's near-term build ships and has real
  results, this changes; until then, treat Advanced as a planned tier, not an
  available one.
- **There is a second, separate idea floating around — an "Add-on" tier built around
  LTI plus WhatsApp** — that has not been reconciled with the Core/Standard/Advanced/
  Payments structure above. That reconciliation hasn't happened yet, and per §12,
  it *cannot* be priced, sold, or promised to a prospect until the LTI technical
  question is actually answered. This is a real gap between two internal documents,
  named here rather than papered over — see §13's ask to the Architect.

**Where these specific numbers came from (background, not a promise):** UK state-school
software (Bromcom) publishes roughly £6.50–£11.50 per pupil plus a base fee — and one
local authority cut its cost from £32/pupil/year to £6.36, which tells you the higher
number was real money being paid. ManageBac starts around $7/student/year for just
curriculum and assessment; OpenApply is roughly $3/applicant/year for just admissions.
Independent schools typically buy eight or nine separate tools like these. **The exact
right number for Escolent is still unconfirmed — getting three real school invoices to
check our pricing against is one of the most valuable things anyone on this team can
do in the next 30 days.**

---

## 11. The bet, stated so it can be proven wrong

> **We win because moving to us is free and fast, not because our features are
> better.** The old systems' real advantage was never their product — it was the fear
> of switching. AI has made that fear crossable for the first time. **If the migration
> feature does not work on a real school's real mess by mid-September, this whole
> thesis is wrong, and we need to stop and rethink — not push through.**

---

## 12. Real future directions — not commitments

These three ideas are seriously, carefully designed — not hand-waved. But none of them
is a committed feature, and none should be described to a prospect as something they
can have. Here's the honest state of each.

### LTI — plugging into a school's existing learning platform

**The idea:** instead of asking a school to move all its coursework into Escolent, let
Escolent's understanding engine show up *inside* the learning platform they already
use (Canvas, Google Classroom, and similar tools all support a standard called LTI for
exactly this kind of plug-in).

**The catch, stated plainly:** this depends on a specific technical mechanism — a
standard LTI "launch" — actually carrying a student's real written work into Escolent.
**Nobody has proven that it does.** The engineering team's own honest expectation,
going in, is that the answer is probably *no* — that pulling a student's actual
submission text out of most learning platforms likely needs custom work specific to
each platform, work that hasn't been scoped or estimated at all.

Before anyone commits real engineering time to this, or sells it, or even mentions it
to a prospect as a real thing, we need to run what engineers call **a spike** — plain
English: a short, time-boxed technical experiment, here estimated at 1–2 days, whose
whole job is to answer one question honestly (does this actually work?) before
anybody spends weeks building on top of an assumption. **Until that spike comes back
positive, LTI is not a real feature, and it should not be sold, priced, or promised to
a school.**

### WhatsApp — asking Escolent questions over WhatsApp

**The idea:** a teacher asks "how's this student doing?" and a parent asks for an
update, both over WhatsApp, instead of opening a separate app.

**The catch:** the risk here isn't technical — the design work for this is genuinely
complete. The blocker is that WhatsApp's owner, Meta, has to verify Escolent as a
legitimate business and approve the specific message templates we'd use, and that's a
step entirely on Meta's own timeline, outside our control. This can't be started until
we're actually ready to build it, and even then, when it clears is not up to us.

### Payments — a parent's payment automatically unlocking access

**The idea:** when a parent pays a fee, something in Escolent unlocks automatically
(for example, exam results), instead of a bursar manually checking and flipping a
switch.

**The catch, stated plainly:** there is currently **no billing or invoicing system in
Escolent at all.** Not a simple one, not a manual one — a search of the entire codebase
turns up zero tables or features for invoices, billing, or a payment ledger, anywhere.
This isn't a case of "the payments feature is coming soon." Before the payments feature
itself can even be scoped, someone has to design an entire invoicing system from
scratch, as its own separate project, get it reviewed, and build it. That project has
not started. Only once it exists does building the "payment unlocks access" idea on
top of it even become possible.

### What all three actually need before they become real

Each of these three needs its own separate, real validation before it becomes a
commitment:
- LTI needs the technical spike above to come back positive.
- WhatsApp needs Meta's approval process to clear.
- Payments needs the entire invoicing system designed and built first, as its own
  project.

And underneath all three, there's one more thing genuinely missing right now: **actual
conversations with real schools.** The `research/` folder — where those conversations
are supposed to be logged — currently has nothing in it. None of these three
directions has been asked for by an actual Deputy Head, teacher, or Bursar. That's not
a footnote; it's the main reason none of the three is committed work yet.

---

## 13. Open decisions — addressed to each of you directly

**To the Architect:** the decision in front of you is whether to greenlight the
understanding-engine build described in §5 — roughly three to three-and-a-half weeks
of solo-founder time — now, before any of it has been validated with a real school.
The case for yes: it's cheap, it's reversible if wrong, it doesn't open any new
security surface, and it directly serves the company's long-run bet. The case for
waiting: nobody has asked for it yet. A second, smaller decision sits alongside it —
whether it's worth spending the 1–2 day LTI spike now, purely to get a real answer
(yes or no) on the Add-on tier question, rather than leaving it an open guess.

**To Anthony:** you need to decide how you talk about this to a prospect, specifically
around the LTI/WhatsApp "Add-on" idea. Right now it is unproven and unpriced. The
honest options are: (a) don't mention it at all until the spike returns a real answer,
or (b) mention it as "something we're exploring" without any promise attached. What you
should **not** do is let a prospect think it's available, priced, or coming on a
specific date — because right now, nobody on the team can honestly tell you when, or
whether, it will exist. Your read on how that affects a sales conversation is worth
more here than anything in this document.

**To Charti:** this whole document rests on one guess we have not checked with a real
teacher — the idea, from §1 and §2, that report writing is genuinely painful because
you're forming a judgement about whether a student really understood something or just
got lucky, mostly from memory, under time pressure, and that having real evidence from
their own written work would actually help. **We have not validated this with you or
anyone like you. It is currently a guess, not a fact.** Does that match your actual
day-to-day experience — is that really the hard part, or is the real pain somewhere
else entirely (the sheer volume of comments, the formatting, something else)? Your
honest answer matters more than any number, table, or estimate in this document.

---

## 14. Open questions — to answer with real schools, not by guessing

1. Is report writing really the #1 pain, or is it fee collection, admissions, or
   timetabling instead?
2. What is a school's actual total annual software spend? (Get three real invoices.)
3. What would actually make a school switch systems — and what would stop them?
4. Who really makes the decision to buy, and who can veto it?
5. Would a school let AI draft comments about their children — and what would have to
   be true for that to feel safe to them?
6. When in the year do schools actually decide? (Current belief: September–November,
   for a January start. ⚠️ Unconfirmed.)
7. Does the understanding-engine hypothesis in §2 match what a real Deputy Head,
   teacher, and Bursar actually experience? (§13's direct question to Charti is the
   first real data point toward answering this.)

This document is not final until at least the first three of those conversations —
a Deputy Head, a teacher, and a Bursar — are logged in `research/`.
