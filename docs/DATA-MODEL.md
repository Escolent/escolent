# Escolent Data Model — the record spine

This document explains the database we just built: what each table is for, and — more
importantly — *why* it's built the way it is. It's written for you, the Architect, not
for another engineer. Where I use a technical term for the first time, I explain it in
plain language right there.

The actual code lives in `supabase/migrations/`, eight files, applied in order. This
document is the map; the SQL is the territory. If the two ever disagree, trust the SQL —
but tell me, because it means this document has gone stale.

---

## How tenant isolation works (read this section first)

"Tenant isolation" is the promise that School A can never see, touch, or accidentally
receive School B's data — not students, not grades, not a parent's phone number. It is
the single most important property of this database, because a failure here isn't a bug
report, it's a school finding out we showed their pupils' records to a stranger.

We enforce it with a Postgres feature called **Row-Level Security**, or **RLS**. Here is
the idea in one sentence: *every table decides, row by row, which rows a given database
connection is even allowed to see or touch — before your application code runs a single
line.* Isolation lives in the database itself, not in something a developer has to
remember to type into every query.

Concretely, for almost every table:

1. Every row carries a `school_id` column saying which school it belongs to.
2. A small set of helper functions (`is_school_member`, `is_school_staff`,
   `is_school_admin`, `is_guardian_of_student`) answer the question "does the person
   asking actually belong to this school, and in what capacity?" by checking who is
   signed in (Postgres calls this `auth.uid()`) against a `memberships` table.
3. Every table has a **policy** — a rule, written once, that says "you may only see/
   insert/change a row if [one of those helper functions returns true for that row's
   `school_id`]." Postgres checks this rule on every single query, automatically. There
   is no code path that skips it, because it isn't in the application code at all — it's
   attached to the table itself.

That's "layer one": school-level isolation. Almost every table needs only this layer.

**Layer two** exists for one specific, sensitive case: a parent (we call them a
"guardian" in the schema) must see their *own* child's records and nobody else's — even
though every other family at the same school shares the same `school_id`. School-level
isolation alone isn't enough here; we need family-level isolation *inside* a school. The
`is_guardian_of_student()` helper function does this: it checks a link table called
`student_guardians` that records exactly which adults are guardians of exactly which
children, and a guardian can only read rows tied to a student they're actually linked to.

### Why one person can be a teacher at one school and a parent at another

We use a table called `memberships` instead of putting a `school_id` and a `role`
directly on the user's account. A join table (a table whose whole job is to connect two
other things) is the right shape here because a real person can hold more than one
relationship to Escolent at once — a teacher at School A who also has a child enrolled as
a parent at School B, for instance. If we'd put `school_id`/`role` directly on the user,
that person could only ever belong to one school, one way. `memberships` lets the same
person hold as many of these relationships as they actually have in real life, and every
RLS check simply asks "does this person hold an *active* membership that qualifies?"
rather than "which single school does this person belong to?"

---

## The most important safety fact in this codebase

There are two different ways a table can go wrong with RLS, and they have *opposite*
consequences. Confusing them is dangerous, so here is the distinction stated as plainly
as I can put it:

- **Forget to turn RLS on at all (fail-open).** If a table holding student data is
  created with no RLS, then by default **anyone with a database connection can read and
  write every row in that table, from every school.** This is silent — the table works
  perfectly in every test you'd normally think to run, right up until a stranger, a
  compromised integration, or a bug in unrelated code reaches in and reads (or edits)
  data that was never meant to leave one school's boundary. This is a catastrophic,
  company-ending failure mode, and it produces *no error message* — everything just
  quietly works, for the wrong people.

- **Turn RLS on, but forget to add a policy (fail-closed).** If a table has RLS enabled
  and forced but no policy has been written for it yet, Postgres's default is **deny
  everyone, including the table's own owner.** This is safe. It is also loud and
  annoying: nobody can read or write the table at all, your app will visibly break, and
  you will find out immediately in testing, not months later in an incident.

We have designed this database so that the *only* mistake that is even possible to make
is the safe one. In `20260718120000_initial_schema.sql`, every single table has
`ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` turned on in the exact same
statement block that creates it — before any data can ever be inserted, and before the
policies (which come in a later file) exist. There is no window, not even for the length
of one migration, where a table exists without RLS already on. `FORCE` matters too: by
default Postgres lets a table's *owner* (which includes some administrative database
connections) skip RLS; `FORCE` closes that hole as well, so the only things that can
bypass RLS are Postgres superuser-level connections and our own trusted server-side
functions, deliberately, not by accident.

We also wrote a migration (`20260718120600_rls_coverage_test.sql`) whose entire job is to
check, every time we deploy, that every table still has RLS both enabled *and* forced,
that no policy is accidentally wide open, and that the anonymous (not-signed-in) role has
zero access anywhere. If a future table gets added without RLS, that deployment now fails
loudly instead of shipping quietly.

---

## The tables, area by area

### Area 1 — the spine: schools, people, classes, enrolment

**`schools`** is the tenant root — the one table with no `school_id`, because it *is* the
thing every other table's `school_id` points at.

**`memberships`** — explained above. Role is one of `owner`, `admin`, `staff`,
`guardian`. Status is `invited`, `active`, or `suspended`, so we can revoke someone's
access (suspend) without deleting the historical fact that they once had it.

**`students`**, **`guardians`**, **`staff`** — the three kinds of people tied to a
school. `guardians` and `staff` have a nullable `user_id`: a guardian or staff member can
exist in our records (e.g., imported from the school's old system) before they've ever
signed up for an account, or may never sign up at all.

**`student_guardians`** — the link table between a student and their guardian(s):
relationship (mother, father, legal guardian...), whether they have custody, and a
contact priority for who gets contacted first. This table is deliberately locked down
tighter than almost anything else in the schema: **only staff can create or edit these
links, ever — a guardian can never add themselves (or anyone else) as a guardian of a
child.** If that write path were open to guardians even slightly, a bad actor could link
themselves to an arbitrary child and then read that child's records. Guardians get
read-only access to their *own* links, nothing more.

**`classes`** and **`enrolments`** — a class belongs to a school and optionally has a
homeroom teacher; an enrolment says which student is in which class, and for how long
(`end_date` null means "currently enrolled").

**`invites`** — the only legitimate way a brand-new person is attached to an *existing*
school. An admin creates an invite (an email + a role + a random token); when that person
signs up using the invite link, our sign-up code looks the token up and grants exactly
the role the invite specified — see "Why sign-up never trusts the client" below.

### Area 2 — the audit log

**`audit_events`** is the record of who changed what, when — every insert, update, and
delete that matters gets logged here: the actor (a human, the AI, or an automated system
job), the action, which table and row, and a before/after snapshot. Three things make
this table different from every other table in the schema:

- **It is append-only.** Rows are never edited or deleted, not even by us, not even by an
  administrative connection. We enforce this three separate ways at once (explained
  below) precisely because it is the one table where "trust me, nobody will touch it" is
  not good enough — this table is the evidence we'd rely on if something ever went wrong.
- **It is partitioned by month**, starting immediately rather than waiting until it
  becomes a performance problem. "Partitioned" means the table is physically split into
  monthly chunks (`audit_events_2026_07`, `_2026_08`, `_2026_09`, ...) that Postgres
  treats as one logical table. Every change, at every school, for the lifetime of the
  company gets logged here — that grows forever, and retrofitting partitioning onto a
  huge, already-slow table later is a much harder migration than starting with it. New
  monthly partitions have to be created by a person (or, later, a small scheduled job) —
  this is a real ongoing operational task and it's written down as a comment right next
  to the table so it isn't forgotten.
- **`school_id` can be null**, but only for events that happen before any school exists
  (rare, system-level events). The moment `school_id` is null, that row becomes invisible
  to every single school's users, by design — only our own trusted backend can ever read
  or write those rows. A normal event tied to a school's data always has `school_id` set.

**How "append-only" is actually enforced** (`20260718120400_audit_append_only.sql`) — we
use three independent locks rather than one, because each lock protects against a
different kind of mistake:
1. No policy exists that would allow an UPDATE or DELETE, for anyone, ever.
2. We separately revoke the underlying database permission to UPDATE or DELETE the table
   at all, so even a future policy added by accident has no permission to act on.
3. A trigger (code that runs automatically on every attempted change) that refuses *any*
   update or delete, unconditionally. This is the one lock that also covers our own
   trusted backend connections, which are allowed to skip RLS — a trigger fires no matter
   who's asking, so this is the lock that can't be bypassed by a bug or a shortcut
   somewhere else in the system.

### Area 3 — AI: prompts, the generation log, and generated content

This is the area that makes Escolent "AI-native" rather than "software with an AI
feature bolted on," and it's the area with the most careful design.

**`prompts`** — every prompt (the instructions we send to the AI model) is a row in this
table, not text buried in application code. Each prompt has a `key` (like
`report_card.comment`) and a `version` number, so we can change a prompt's wording and
know exactly which version produced any given piece of content. A prompt with no
`school_id` is a global default; a school can have its own override (their own house
style, their own rubric language) at the same `key`. This matters for two reasons: we can
improve a prompt for everyone without a code deploy, and if a school's report comments
start reading oddly, we can look up exactly which prompt version wrote them.

**`ai_generations`** — the log of *every single call* to the AI. Input, output, which
model, how many tokens, how much it cost, how long it took, and whether a human later had
to correct the result. This is a direct implementation of a non-negotiable rule in
CLAUDE.md: nothing calls Claude (or any AI provider) directly anywhere in our code —
everything goes through one internal function (`ai.run(task, input)`), and that function
is what writes this log. This table is also how we watch our cost target (under $2 per
student per year) in practice, and how we know if a prompt change made results worse.

**`ai_content`** — actual AI-written content about a student or a class: a report card
comment, a draft message to parents, and so on. This table enforces the company's most
important AI rule end to end: **no AI-generated content about a child reaches a parent
without a human approving it first.** Every row is born as a `draft`. It can only reach
`published` (visible to a parent) by passing through `approved` first, and `approved`
requires a real, currently-active staff member's sign-off — never a guardian, and never
the AI itself.

**Why this is a trigger, not just a column check.** We could have written a simple rule
("status must be one of draft/approved/published/rejected") as a `CHECK` constraint —
Postgres's built-in way to validate a single row's values. We did add that, but a `CHECK`
constraint only ever sees the *one row being written, in isolation* — it cannot tell the
difference between a comment that genuinely went `draft → approved → published` over
three separate actions by a real person, and a single insert that fabricates a row
already sitting at `published` with a fake `approved_by`. Every individual field would
look perfectly legal to a `CHECK` constraint in that second case. So the *actual*
rule — "you can only get to `published` by having first, truly, been `approved` by a real
human" — lives in a **trigger** instead (`20260718120500_ai_content_state_machine.sql`), because a
trigger can see both the old row and the new row and reject an illegal jump between them.

This same trigger is also the reason this rule holds even against our own AI system.
The AI gateway that writes these rows will, realistically, run as a trusted backend
connection that skips RLS checks entirely (that's normal — a backend job legitimately
needs broader access than an individual signed-in user). If we only relied on RLS
policies to enforce "AI content starts as draft," a bug in that trusted backend code
could bypass it completely. Triggers are different: they fire on every single row change,
for every connection, with no exceptions — the only way around this trigger is to
explicitly turn it off, which is a deliberate, logged database change, not an accident.
This is what actually stops an AI system bug from ever auto-publishing something to a
parent.

### Area 4 — ingestion: the migration agent's working tables

**`import_batches`**, **`import_rows`**, **`external_id_map`** — when we bring a school's
data in from their old system, we never write directly into `students`, `guardians`, and
so on. Instead, every source row lands first in `import_rows`, gets an automatic
confidence score, and is either mapped and ready to commit, or **quarantined** if
something about it looks wrong (a missing required field, an ambiguous match, a date that
doesn't parse). Only rows that are actually clean get committed into the real spine
tables. `external_id_map` remembers "the old system's ID 4821 is our student X," so
re-running an import doesn't create duplicates.

This exists because a bad row from a messy old spreadsheet must never be allowed to
directly corrupt a real student's record. Quarantining separates "we're not sure about
this row, a human should look at it" from "this row is now silently wrong in the record
that becomes a child's official report."

---

## Deliberate design choices worth knowing about

**`school_id` is denormalized (repeated) onto almost every table**, even ones that could
technically look it up through a parent row instead. A "join" (asking Postgres to combine
two tables to answer a question) is slower and more complex than a plain equality check.
By putting `school_id` directly on every table, every RLS policy becomes a simple,
fast, indexed check — `is_school_staff(school_id)` — instead of a multi-table lookup on
every single query, on every table, forever. The very small cost (an extra column, kept
in sync) buys a large, permanent simplicity and performance win in the part of the system
that runs on literally every request.

**Composite foreign keys bind a child row to the SAME school as its parent.** A "foreign
key" is a rule that says "this column's value must actually exist as a real row
somewhere else" — normally used so you can't record an enrolment for a student who
doesn't exist, for example. A few of our relationships link two *tenant-scoped* things
together — a student to a guardian, a student to a class, a piece of AI content to a
student — and for those, we use a **composite** foreign key: instead of just checking
"this student ID exists," it checks "this student ID exists *and belongs to this exact
school*." Concretely: `student_guardians` can never link a student in School A to a
guardian in School B, because the database itself refuses to let that row be created —
not because a policy caught it, but because it's structurally impossible to insert. This
is a second, independent layer of protection underneath RLS: RLS controls who can *see or
write* a row; composite foreign keys control whether the *data inside* the row can even
be internally inconsistent in a cross-tenant way.

**Soft deletes everywhere.** Almost every table has a `deleted_at` column instead of
actually deleting rows. "Soft delete" means we mark a row as gone rather than removing it
— it disappears from normal views (because our queries filter `deleted_at is null`), but
it's still there if we need to recover it, investigate it, or explain it during an audit.
Given that a wrong or missing mark on a child's record is a company-ending mistake per
CLAUDE.md, we treat deletion as something that must always be reversible.

**Provenance (where a value came from) is a first-class field, not an afterthought.**
`ai_content` tracks exactly which prompt, which prompt version, which model, and which
AI-generation-log row produced it. `students`/`guardians`/`staff`/`classes` all carry
`source_system` and `external_id` so we always know "this came from the school's old
system, record #4821" versus "a staff member typed this in directly." When something
looks wrong later, we can always answer "where did this number/sentence/status actually
come from" instead of guessing.

**Prompts live in the database, versioned, not in application code.** This means we can
change how the AI is instructed to write a report comment without shipping new code, we
can let an individual school override the wording to match their house style, and — most
importantly — every piece of AI content stays traceable to the *exact* wording that
produced it, forever, even after the prompt is later improved.

---

## What's tested, and what still needs a human's judgment

`20260718120600_rls_coverage_test.sql` runs automatically on every deploy and proves
three structural things: every table has RLS on, no policy is accidentally wide open, and
the anonymous role has zero access anywhere in the schema. This catches an entire class
of mistake (a new table shipped with no protection) before it ever reaches production.

What it **cannot** prove, because it needs an actual signed-in user to test against, is
*behavior*: that School A genuinely gets zero rows when it tries to read School B's
data, or that one family genuinely cannot see another family's child at the same school.
That requires a real test suite that signs in as different users and checks what they can
actually see and do — this is flagged as an explicit follow-up task (documented in the
same migration file) and belongs in the application's own test suite once we have a local
Supabase environment running, not in a SQL migration.

## Where I used judgment beyond the literal spec

A couple of small, defensible calls I made while writing the SQL, flagged here rather
than buried:

- The AI-content trigger treats "no status change on an update" as always allowed in
  general, rather than only for the three specific same-status pairs mentioned in the
  design (draft→draft, approved→approved, published→published). This also quietly
  covers rejected→rejected the same way, which seems like the obviously intended
  behavior (editing a rejected item's body without resurrecting it shouldn't be
  special-cased differently from editing a draft), but worth your eyes on since it wasn't
  explicitly listed.
- I additionally enabled and forced RLS on each individual monthly partition of
  `audit_events`, on top of the parent table. Postgres applies the parent's RLS policies
  automatically to any query that goes through the parent table's name, so this is
  technically redundant for normal use — but I couldn't fully verify, without a live
  Postgres to test against, whether a query that named a partition table directly would
  otherwise slip past RLS. Given what's at stake, I chose the extra, cheap layer of
  protection over relying on inheritance behavior I couldn't confirm firsthand.
- Several columns not explicitly marked `not null` in the spec (people's first/last
  names, a class's name, a school's name) I made `not null` anyway, since a person or
  class record without a name isn't a meaningful record. `students.enrollment_status` I
  left required with **no default**, so every insert has to state it explicitly, rather
  than silently guessing whether a newly-imported student should default to "applicant"
  or "enrolled" — that felt like a decision that shouldn't be made silently by a database
  default.
