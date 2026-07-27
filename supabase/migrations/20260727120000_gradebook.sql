-- Gradebook — terms, assignments, submissions.
--
-- Three new tables, one grade-bearing table. Per Decision A (design spec
-- resilient-gliding-liskov-agent-a344ffafac53afd97.md) a manually-entered
-- mark is NOT a new "grades" table: it is one `assignments` row (the
-- gradeable thing — a test, a quiz, an oral exam) plus one `submissions` row
-- per student (the actual `score`/`grade_label`). Gradebook reads
-- `submissions`; the report generator already reads it (ADR-009); nothing
-- gets re-typed between the two.
--
-- Per Decision B, `terms` is a real, thin, school-configurable table — a
-- mark belongs to a term as a durable fact (used by report cards, the parent
-- app, and compliance returns), not something re-derived from a date at read
-- time every consumer independently.
--
-- All three tables get RLS ENABLED AND FORCED, explicit grants, and their
-- policies in THIS SAME migration — never a follow-up (RLS rule #1). No
-- table below is ever queryable before its policies exist.
--
-- ⚑ JUDGMENT calls made in the approved build plan are called out inline
-- below with the same marker, so a future reader can find them without
-- re-reading the whole plan file.

-- btree_gist is core Postgres contrib (ships with every Supabase project) —
-- needed only so the `=` operator on `school_id` can sit in the same GiST
-- exclusion constraint as the `&&` (overlap) operator on a daterange below.
create extension if not exists btree_gist;


-- =============================================================================
-- terms — school-configurable reporting cycles (Term 1, Semester 2, ...).
-- =============================================================================
-- ⚑ JUDGMENT: starts_on/ends_on are NOT NULL. The spec left this open, but a
-- term with no dates can resolve nothing ("which term is today?" — see
-- web/lib/gradebook/terms.ts), and the exclusion constraint below is built on
-- a daterange of these two columns. The Settings form (Screen 5) requires
-- both; a term is a durable date-bounded fact or it is not a term.
create table public.terms (
    id          uuid primary key default gen_random_uuid(),
    school_id   uuid not null references public.schools (id) on delete cascade,
    name        text not null,
    starts_on   date not null,
    ends_on     date not null,
    sort_order  int  not null default 0,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    deleted_at  timestamptz,
    -- Required so assignments/submissions can composite-FK it, binding a
    -- term_id to the SAME school as the row that cites it — see
    -- 20260718120000_initial_schema.sql's file header for the general pattern.
    constraint terms_id_school_uq unique (id, school_id),
    constraint terms_ends_after_starts check (ends_on >= starts_on),
    -- ⚑ JUDGMENT: non-overlap enforced as a DB exclusion constraint, not an
    -- application-level check. "A date resolves to at most one term" is a
    -- data-integrity invariant on a child's record (the report card's "Term
    -- 1" comment, the batch-run dedup, the parent app's "Term 1 results" all
    -- depend on it) — enforcing it here means no Server Action, no CSV
    -- import, no future Google Classroom sync can ever violate it, matching
    -- the "isolation lives in the database" discipline this project already
    -- applies to RLS. `'[]'` (inclusive both ends) — a term's last day
    -- belongs to that term; seeded terms have holiday gaps between them, so
    -- inclusive bounds don't collide. `where (deleted_at is null)` — a
    -- soft-deleted term must not block re-using its dates (partial exclusion
    -- constraints are supported and this matches soft-deletes-everywhere).
    constraint terms_no_overlap_per_school
        exclude using gist (
            school_id with =,
            daterange(starts_on, ends_on, '[]') with &&
        ) where (deleted_at is null)
);

create index terms_school_id_idx on public.terms (school_id);

alter table public.terms enable row level security;
alter table public.terms force row level security;


-- =============================================================================
-- assignments — the gradeable item. UI vocabulary is "assessment" (spec pt
-- 5, deliberate — a teacher recording an oral-exam mark did not set an
-- "assignment"); the table stays `assignments` so ADR-009's already-locked
-- LMS-lite schema isn't churned. A manual gradebook mark is simply a
-- teacher-created assignment with no submission-collection loop.
-- =============================================================================
create table public.assignments (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    class_id        uuid not null,
    -- Nullable: a synced assignment may arrive before its term is resolved
    -- (resolved by date at read time, backfilled lazily) — spec pt 3.
    term_id         uuid,
    title           text not null,
    instructions    text,
    -- ⚑ JUDGMENT: default 'assessment' — the v1 UI (mark entry, Screen 3)
    -- collects title / out-of / date / term but no `kind` picker, so this
    -- column needs a default; 'assessment' matches the UI word. A future
    -- Google Classroom sync / assignment-authoring surface can set this
    -- explicitly (e.g. 'homework').
    kind            text not null default 'assessment'
                        check (kind in ('homework', 'classwork', 'project', 'assessment', 'other')),
    points_possible numeric,
    due_at          timestamptz,
    -- ⚑ JUDGMENT: default 'published' — the RLS "draft-by-default" rule
    -- (from the RLS standing rules) is specifically for AI-authored content;
    -- an assignment created by a teacher typing a title into "New
    -- assessment" is human-entered, not `ai_content`, and wants to be a live
    -- assessment immediately. The grid filters `status <> 'archived'`.
    status          text not null default 'published'
                        check (status in ('draft', 'published', 'archived')),
    created_by      uuid,
    -- Reserved per ADR-009 — do NOT reinvent a second tagging column if a
    -- future curriculum/skill-tag feature needs one; jsonb, unused today.
    learning_tags   jsonb,
    -- Provenance discriminator (Decision A pt 1): null/'manual' = entered
    -- here in gradebook; 'google_classroom' = synced, one-way, read-only in
    -- gradebook. This is the field the grid's provenance badge and the
    -- editable-vs-read-only rule key off. Deliberately NOT paired with an
    -- `external_id` column — ADR-009 already put GC idempotency/provenance
    -- lookups on the existing, reusable `external_id_map` table
    -- (entity_table='assignments', source_system='google_classroom'), so a
    -- second parallel id column here would be exactly the "two structures
    -- where one suffices" pattern this build rejects. GC sync is out of this
    -- build anyway.
    source_system   text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    deleted_at      timestamptz,
    constraint assignments_id_school_uq unique (id, school_id),
    constraint assignments_class_school_fk
        foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
    constraint assignments_term_school_fk
        foreign key (term_id, school_id) references public.terms (id, school_id) on delete set null,
    constraint assignments_created_by_school_fk
        foreign key (created_by, school_id) references public.staff (id, school_id) on delete set null
);

create index assignments_school_id_idx on public.assignments (school_id);
create index assignments_class_id_idx on public.assignments (class_id);
create index assignments_term_id_idx on public.assignments (term_id);

alter table public.assignments enable row level security;
alter table public.assignments force row level security;


-- =============================================================================
-- submissions — the one grade-bearing table. A manual mark = one row per
-- student against one `assignments` row; the report generator already reads
-- `score`/`grade_label` off this table (ADR-009) — gradebook does too, so
-- there is exactly one read path for "what did this student score."
-- =============================================================================
create table public.submissions (
    id             uuid primary key default gen_random_uuid(),
    school_id      uuid not null references public.schools (id) on delete cascade,
    assignment_id  uuid not null,
    student_id     uuid not null,
    -- Nullable, same reasoning as assignments.term_id (spec pt 3).
    term_id        uuid,
    state          text not null default 'new'
                       check (state in ('new', 'created', 'turned_in', 'returned', 'reclaimed')),
    turned_in_at   timestamptz,
    -- The grade lives here (ADR-009) — numeric for a mark out of a max,
    -- grade_label for a symbolic mark (IEB/Cambridge levels, letters).
    -- Free-text grade_label for v1.00; a school-configured controlled list
    -- is a later refinement (design spec §3 Screen 3, §9 item 5).
    score          numeric,
    grade_label    text,
    grade_status   text not null default 'ungraded'
                       check (grade_status in ('ungraded', 'draft', 'final')),
    graded_by      uuid,
    graded_at      timestamptz,
    source_system  text,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now(),
    deleted_at     timestamptz,
    constraint submissions_assignment_school_fk
        foreign key (assignment_id, school_id) references public.assignments (id, school_id) on delete cascade,
    constraint submissions_student_school_fk
        foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
    constraint submissions_term_school_fk
        foreign key (term_id, school_id) references public.terms (id, school_id) on delete set null,
    constraint submissions_graded_by_school_fk
        foreign key (graded_by, school_id) references public.staff (id, school_id) on delete set null
);

-- One live submission per (assignment, student) — a re-save upserts this
-- same row rather than accumulating duplicate mark rows for the same child.
create unique index submissions_assignment_student_active_uidx
    on public.submissions (assignment_id, student_id)
    where deleted_at is null;

create index submissions_school_id_idx on public.submissions (school_id);
create index submissions_assignment_id_idx on public.submissions (assignment_id);
create index submissions_student_id_idx on public.submissions (student_id);
create index submissions_term_id_idx on public.submissions (term_id);

alter table public.submissions enable row level security;
alter table public.submissions force row level security;


-- =============================================================================
-- Explicit grants — matching every other table in this schema (initial
-- migration's "AREA 5"; see also ai_batch_runs / onboarding_state, the two
-- most recent tables added this same way): every grant is set ourselves,
-- never left to Supabase's platform defaults.
-- =============================================================================
grant select, insert, update, delete on public.terms, public.assignments, public.submissions to authenticated;
revoke all on public.terms, public.assignments, public.submissions from anon;


-- =============================================================================
-- RLS policies
-- =============================================================================
-- terms: staff need read access to render the grid/pickers; only admins
-- manage the school's terms (Screen 5 is admin-only). ⚑ Note: no guardian
-- read policy yet — when the parent portal shows "Term 1 results" (a future
-- phase, not built), add a guardian read policy then. Flagged, not an
-- oversight; the parent portal does not exist today.
create policy "terms: staff can read"
on public.terms
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "terms: admins insert"
on public.terms
for insert
to authenticated
with check (public.is_school_admin(school_id));

create policy "terms: admins update"
on public.terms
for update
to authenticated
using (public.is_school_admin(school_id))
with check (public.is_school_admin(school_id));

create policy "terms: admins delete"
on public.terms
for delete
to authenticated
using (public.is_school_admin(school_id));

-- assignments / submissions: read + write is_school_staff. Per ADR-009's
-- accepted v1.00 gap (also restated in the gradebook design spec §6), this is
-- scoped to ANY staff member at the school, not "only this class's
-- teachers" — no teacher <-> class teaching-assignment table exists yet.
-- Not solved here; flagged, same accepted gap as everywhere else it applies.
create policy "assignments: staff can read"
on public.assignments
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "assignments: staff can insert"
on public.assignments
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "assignments: staff can update"
on public.assignments
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "assignments: staff can delete"
on public.assignments
for delete
to authenticated
using (public.is_school_staff(school_id));

create policy "submissions: staff can read"
on public.submissions
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "submissions: staff can insert"
on public.submissions
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "submissions: staff can update"
on public.submissions
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "submissions: staff can delete"
on public.submissions
for delete
to authenticated
using (public.is_school_staff(school_id));


-- =============================================================================
-- Default-term seeding
-- =============================================================================
-- ⚑ JUDGMENT: a dedicated AFTER INSERT trigger on `schools`, not an edit to
-- `handle_new_user` (which the task offered as one option). Reasons:
--   1. Seeds terms for EVERY school-creation path, not only the uninvited
--      sign-up branch — future-proof if a school is ever created another way.
--   2. Avoids re-declaring the large, security-critical `handle_new_user`
--      body for an unrelated concern — every CREATE OR REPLACE of that
--      function is a chance to fat-finger the invite/impersonation logic.
--   3. Keeps term-seeding as its own small, independently reviewable and
--      testable unit.
--
-- `sa_default_term_seed` is a small, plain (non-SECURITY-DEFINER) helper —
-- pure date arithmetic, no table access — shared by both the trigger (new
-- schools) and the one-off backfill (existing schools) below, so the seeded
-- dates live in exactly one place, not copy-pasted twice.
--
-- IMPORTANT — these are EDITABLE PLACEHOLDERS, not authoritative South
-- African Department of Basic Education term dates for any specific year.
-- They exist so a brand-new school has a working 4-term year to render
-- immediately (an empty `terms` table would otherwise block the whole
-- gradebook behind "an admin must first go configure terms"); every school
-- is expected to correct them in Settings -> Terms. We do not assert these
-- as fact anywhere in the UI.
create or replace function public.sa_default_term_seed(p_year int)
returns table (name text, starts_on date, ends_on date, sort_order int)
language sql
immutable
set search_path = ''
as $$
    values
        ('Term 1', make_date(p_year, 1, 15), make_date(p_year, 3, 20), 1),
        ('Term 2', make_date(p_year, 4, 8),  make_date(p_year, 6, 20), 2),
        ('Term 3', make_date(p_year, 7, 15), make_date(p_year, 9, 20), 3),
        ('Term 4', make_date(p_year, 10, 7), make_date(p_year, 12, 5), 4)
$$;

-- Hygiene: not meant to be called directly as a PostgREST RPC by any role —
-- it doesn't touch a table so it isn't a privilege-escalation risk, but
-- there's no reason `anon`/`authenticated` should be able to call it either.
revoke execute on function public.sa_default_term_seed(int) from public, anon, authenticated;

create or replace function public.seed_default_terms_for_school()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.terms (school_id, name, starts_on, ends_on, sort_order)
    select new.id, s.name, s.starts_on, s.ends_on, s.sort_order
    from public.sa_default_term_seed(extract(year from now())::int) s;
    return new;
end;
$$;

-- Hygiene, defense in depth: this is SECURITY DEFINER and meant to fire ONLY
-- as the trigger below, never called directly as an RPC (same pattern as
-- guardians_prevent_self_service_tenant_change in
-- 20260718120300_rls_policies.sql). Revoking here is safe because Postgres
-- invokes a trigger function itself when the trigger fires, not via the
-- DML-issuing role calling it as an ordinary function.
revoke execute on function public.seed_default_terms_for_school() from public, anon, authenticated;

create trigger schools_after_insert_seed_terms
    after insert on public.schools
    for each row execute function public.seed_default_terms_for_school();

-- Backfill: the same default set for every EXISTING school that currently
-- has zero terms (idempotent — guarded by "not exists"), so dev/staging
-- schools created before this migration aren't stuck on the no-term empty
-- state the moment this ships.
insert into public.terms (school_id, name, starts_on, ends_on, sort_order)
select sch.id, seed.name, seed.starts_on, seed.ends_on, seed.sort_order
from public.schools sch
cross join public.sa_default_term_seed(extract(year from now())::int) seed
where not exists (select 1 from public.terms t where t.school_id = sch.id);


-- Re-run the structural RLS coverage check now that three new tables exist,
-- same as every other migration that adds one — fails loudly at deploy time
-- if anything regressed, rather than shipping a false sense of safety.
select public.check_rls_coverage();
