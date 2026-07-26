-- onboarding_state — persisted progress through the conversational first-run
-- wizard (design/DESIGN-SYSTEM.md §2.5 auth/first-run tier; the mockup-phase
-- companion spec, Deliverable 2). Replaces the dashboard's current static,
-- count-derived checklist (hasClasses/hasStudents booleans re-evaluated on
-- every load, forever) with a real state machine: a school that later drops
-- to 0 students must never "un-onboard," and the resume card must disappear
-- permanently once `completed_at` is set — neither is possible from live
-- counts alone.
--
-- A NEW TABLE, not a column on `memberships`: `choices` is an evolving,
-- structured jsonb blob with no business bloating the audit-critical
-- membership row, and this way the whole feature gets its own forced RLS +
-- coverage check + resettability, independent of `memberships`.
--
-- RLS shape — deliberately STRICTER than most tables in this schema: BOTH
-- tenant-scoped (`is_school_member(school_id)`) AND per-user
-- (`user_id = auth.uid()`). Every other school-wide table here (classes,
-- students, invites) is readable by any staff member of the school; this one
-- is not — onboarding progress is private to the person doing it. A staff
-- member who is also setting up their own school should not be able to read
-- (or worse, overwrite) a colleague's in-progress wizard state just because
-- they share a school_id. Do not simplify these policies to
-- `is_school_member(school_id)` alone.
create table public.onboarding_state (
    id           uuid primary key default gen_random_uuid(),
    school_id    uuid not null references public.schools (id) on delete cascade,
    user_id      uuid not null references auth.users (id) on delete cascade,
    -- Mirrors the wizard's five real steps (Deliverable 2): fork (the "do you
    -- already have records?" screen) is the entry point every membership
    -- starts at; 'done' is terminal, paired with completed_at below. A CHECK,
    -- not a Postgres enum, matching every other closed-set text column in
    -- this schema (ai_content.status, ai_batch_runs.task/status).
    step         text not null default 'fork'
                    check (step in ('fork', 'class', 'teacher', 'students', 'report', 'done')),
    -- Free-form per-step state (e.g. which class/teacher was picked, draft
    -- multi-add student names not yet committed) — deliberately untyped at
    -- the DB layer; the wizard code owns its own shape here, the same way
    -- ai_content's generation metadata lives in a sibling table rather than
    -- a rigid column set.
    choices      jsonb not null default '{}'::jsonb,
    -- Set once, on completion, and never unset by the application — this is
    -- what lets the dashboard's resume card disappear PERMANENTLY rather
    -- than being re-derived from live counts every load. Nothing at the DB
    -- layer enforces "never goes back to null" (a trigger could, but the
    -- worst case of a stray reset is a resume card reappearing, not a
    -- security or data-integrity failure — not worth the added machinery
    -- for this v1 slice).
    completed_at timestamptz,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);

-- One row per (school, user) — this IS the upsert conflict target the
-- wizard's read/upsert helper (web/lib/onboarding/state.ts, Stage 6) relies
-- on, not just a lookup accelerator.
create unique index onboarding_state_school_user_uidx
    on public.onboarding_state (school_id, user_id);

alter table public.onboarding_state enable row level security;
alter table public.onboarding_state force row level security;

-- Explicit grants, matching every other table in this schema (initial
-- migration's "AREA 5 — EXPLICIT TABLE-LEVEL GRANTS": every grant is set
-- ourselves, never left to Supabase's platform defaults). No DELETE: the
-- wizard only ever inserts once then updates in place as steps advance;
-- there is no product flow that deletes a row, so it is never granted.
grant select, insert, update on public.onboarding_state to authenticated;
revoke delete on public.onboarding_state from authenticated;

-- Explicit, idempotent anon revoke — not left to the
-- `alter default privileges for role postgres` fix in
-- 20260720170000_reclose_anon_table_grants.sql alone, per that migration's
-- own documented reasoning: this is the belt this schema's convention uses
-- everywhere, not just the suspenders of the coverage check below.
revoke all on public.onboarding_state from anon;

-- Both USING and WITH CHECK carry the identical two-part condition
-- (tenant + own-row) on every policy — getting only one of the two right is
-- the classic RLS bug this schema's own policies file warns about (a
-- WITH CHECK-only policy would let a user update a row they can't even see).
create policy "onboarding_state: own row select"
on public.onboarding_state
for select
to authenticated
using (
    user_id = (select auth.uid())
    and public.is_school_member(school_id)
);

create policy "onboarding_state: own row insert"
on public.onboarding_state
for insert
to authenticated
with check (
    user_id = (select auth.uid())
    and public.is_school_member(school_id)
);

create policy "onboarding_state: own row update"
on public.onboarding_state
for update
to authenticated
using (
    user_id = (select auth.uid())
    and public.is_school_member(school_id)
)
with check (
    user_id = (select auth.uid())
    and public.is_school_member(school_id)
);

-- No DELETE policy — with RLS forced and DELETE never granted above, this is
-- default-deny twice over (no privilege AND no policy), the same "cheapest
-- lock" pattern ai_batch_runs and audit_events already use for the
-- operations this schema doesn't need to support.

-- Re-run the structural RLS coverage check now that a new table exists, same
-- as every other migration that adds one — fails loudly at deploy time if
-- anything regressed, rather than shipping a false sense of safety.
select public.check_rls_coverage();
