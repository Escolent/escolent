# Escolent Synthetic Data — the two fake schools

This document explains the fake data we're about to build for the dev environment: why it
exists, what it's supposed to contain, and how it's shaped. It's written for you, the
Architect, not for another engineer — the same way `DATA-MODEL.md` is. This is a **design
brief only**. No generator code exists yet. Planning the generator itself (what language,
where the data actually gets written, how it's re-run) is a separate step that comes after
this brief is settled.

---

## Why this exists at all

PROGRAM.md is blunt about this, and the rule doesn't bend: **real children's data never
enters a dev environment. Ever.** We can't build, test, or demo against real students'
names, dates of birth, or family contact details before a school has actually signed a
contract and given us permission — and even then, only in production, never in a
developer's local environment or a shared dev database like the one we just proved RLS
against.

But we also can't build a Student Information System against an empty database. Attendance,
gradebook, report cards, the migration agent — every one of those features only becomes
real when there's a school's worth of history to look at: hundreds of students, years of
enrolment changes, families with more than one child, and — critically — the kind of mess
that real schools' old spreadsheets and legacy systems actually contain. So we invent two
schools, populate them entirely with fake people who never existed, and make sure that
fake history is messy in the same ways a real school's history is messy. This serves two
purposes at once: it gives every other feature something realistic to be built against,
and it gives the Migration Agent (Phase 2) a training ground stocked with exactly the kind
of problems it will need to detect and report on when it meets a real school's real data.

---

## The two schools

We build exactly two, not one and not several, because two is the minimum needed to keep
proving tenant isolation as the rest of the product gets built on top of the schema (the
same "School A can't see School B" proof from the RLS suite, now with a realistic amount
of data behind it instead of a handful of test rows), and because two schools that are
*different from each other* — rather than two copies of the same thing — is more useful
for testing than either one big school or many small identical ones.

**School A — the well-run school ("the control").** Roughly **900 students**. This school
adopted a real digital SIS early and has kept its records reasonably disciplined ever
since. It isn't perfectly clean — no real school's data ever is — but the mess here is
light and occasional, not the dominant character of the dataset. This school exists so
that when something looks wrong while we're building a feature, we have a way to ask "is
this a bug in what I just built, or is this School A's deliberately messy sibling doing
its job?" A feature that breaks on School A's data is broken, full stop.

**School B — the twelve years of chaos.** Roughly **500 students**. This is the school
that changed record-keeping systems at least twice, has a decade of paper registers that
got typed up by whoever was free that week, and is exactly the kind of school our
Migration Agent exists to rescue. Every category of mess described below shows up here,
and it shows up densely.

Why 900/500 rather than an even 700/700: real independent and international schools vary
enormously in size, and an artificial even split would quietly teach every downstream
feature (pagination, report generation timing, dashboard summaries) to assume schools are
the same size. They aren't, and the data shouldn't pretend otherwise.

---

## The shape of the mess

Real messy school data doesn't look like random noise — it looks like the accumulated
residue of years of small human shortcuts, system migrations, and honest mistakes. Each
category below is chosen because it maps to something a real school's old export actually
contains, and — just as importantly — because it maps to something the schema we just
built has an opinion about (a constraint that should hold, a quarantine path that should
catch it, a confidence score that should come out low).

### Duplicates

The same student entered twice with the name spelled slightly differently ("Jon Smith" vs
"John Smith"), with no shared `external_id` linking them — because in real life, that's
exactly how a duplicate is born: someone re-typed a name from memory instead of copying it.
Duplicate guardian records are the same story from a different angle: two different staff
members, at two different times, each independently typed in "the mother's details" for
the same child, and the two records disagree slightly on email or phone number.

### Missing or incomplete guardians

Students with **zero** guardians linked at all — the most common real failure, because
guardian information is exactly the kind of thing that gets lost crossing from a paper
register to a spreadsheet to a new SIS. Students with only one guardian recorded even
though two people plainly have custody. Guardian records with a missing email or phone —
a real, practical problem, because it's also a future parent-portal rollout blocker.
Guardian records with a placeholder instead of an honest blank — "N/A", "-", "unknown" —
because that's what a tired data-entry person types rather than leaving a field empty.

### Impossible dates

A date of birth in the future, or one that would make a "student" forty years old. An
enrolment `end_date` that falls before its own `start_date`. An admission date recorded
after the withdrawal date. A date from the wrong century — 1901 instead of 2001, the
single most common date typo there is.

### Inconsistent formatting

Names in ALL CAPS next to names in normal case, next to names in all-lowercase — three
different data-entry conventions from three different eras of the same school's history.
Stray leading or trailing whitespace. The occasional name field that has a note leaked
into it ("John Smith (moved to Grade 8)") because someone used the only text box available
to record something that didn't have its own field yet.

### Partial or broken enrolments

A withdrawn student who still shows an *active* enrolment, because nobody went back and
closed it out when they left. A student who appears to be actively enrolled in two
different classes that should be mutually exclusive (two different Grade 8 homerooms at
once) — the schema's own uniqueness rule only stops a *duplicate* enrolment in the *same*
class, so this specific kind of contradiction is exactly the sort of thing that's
possible to create and exactly the sort of thing a migration agent needs to notice. An
enrolment that still points at a class which has since been soft-deleted — a "ghost"
enrolment, left behind by a class that no longer officially exists.

### Multi-system residue

School B changed record systems partway through its twelve years, so its history should
show more than one `source_system` value — something like `legacy_sis_2014` for the
oldest records and `excel_import_2019` for a later batch that never made it into a proper
system at all before we arrived. This is the one category that exists specifically to
exercise `external_id` and `external_id_map`, the columns that only earn their keep once
there's a real multi-system migration story to tell.

### Junk and placeholder values

Text fields containing "TBD", "0000-00-00", or the unmistakable fingerprints of a broken
spreadsheet export — `#REF!`, `#N/A` — sitting where a real value should be, because
that's precisely what happens when a formula breaks in an old Excel file and nobody
notices before exporting it.

### Missing fields that should really be there

A class with no `subject` recorded. A staff member with no `job_title`. A student with no
`preferred_name` even in cases where a nickname clearly would have existed. None of these
break anything technically — they're just the ordinary, unglamorous incompleteness that
comes from years of "we'll fill that in later" that never happened.

### The one hard constraint: mess must stay legal, never impossible

This is worth stating plainly, because it shapes everything above: the generator **cannot**
produce data that violates the schema's own rules. The composite foreign keys we built
specifically make it *structurally impossible* to link a student to a guardian, class, or
piece of content in a different school — so "mess" here can never mean a cross-tenant
link, a truly broken reference, or two rows racing for the same slot in a unique index.
What we're building instead is data that is completely legal by the database's own rules,
but *semantically* wrong in ways only a human — or an agent that's been taught what to look
for — would catch. That's a deliberately harder, more realistic target than "make the
database throw errors," and it's the actual job the Migration Agent will have to do
against real schools.

---

## The twelve-year timeline

Both schools' history should run twelve years back from the present, but the *quality* of
that history is not the same throughout — and it shouldn't be. A real school's records get
messier the further back you go, because the oldest records are the ones that were
migrated from an even older, even less disciplined system (or from paper, or from nothing
at all). The newest one to two years of both schools' data should be the cleanest — this
is "now," under whatever record-keeping discipline the school currently has. The years
furthest back — roughly years eight through twelve — should carry the heaviest concentration
of every category above.

Just as importantly, the mess should sit *on top of* an otherwise plausible dataset, not
replace it. Most students, most years, should show an ordinary, sensible progression —
admitted, enrolled in a sequence of classes that makes sense for their age, promoted year
over year. The mess is a minority layer, concentrated more heavily in School B and more
heavily in its older years, because that's what real bad data actually looks like: mostly
fine, with pockets of genuinely bad.

---

## What's decided, and what's still open

**Decided:** two schools (900/500 split), one relatively clean and one deliberately messy
throughout, twelve years of history with mess concentrated in the older years, and the
mess taxonomy described above.

**Explicitly not decided yet, and not part of this document:** how the generator is
actually built — what language it's written in, whether it runs as a one-off script or
something re-runnable, exactly which of the two Supabase environments (`dev (synthetic
only)`, per PROGRAM.md) it writes into, how randomization is seeded so the same "random"
mess can be reproduced for debugging, and how we verify after the fact that the mess
distribution actually landed the way this brief describes. Those are implementation
questions for a future planning pass, once this brief itself is confirmed.
