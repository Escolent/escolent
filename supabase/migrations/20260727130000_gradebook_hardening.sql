-- Gradebook hardening — two fixes from the staff-reviewer pass on
-- 20260727120000_gradebook.sql, applied here as a NEW migration (already-
-- applied migrations are never edited, per this project's standing
-- convention).
--
-- Fix A: `terms` no longer allows a hard DELETE. There was no UI action
-- that used it, but an admin's own JWT could hard-DELETE a `terms` row
-- directly via the REST API — setting every one of that term's
-- `assignments.term_id` to null (`on delete set null`) and silently
-- orphaning/hiding all of that term's marks everywhere they're read. That
-- contradicts this project's soft-delete-everywhere convention (CLAUDE.md
-- non-negotiable #5: "Deletes are soft"). This is purely "remove the
-- ability to hard-delete a term" — no new soft-delete UI action is added
-- here; none exists today and none was requested.
--
-- Fix B: default-term seeding only ever seeded the CURRENT calendar year.
-- A school onboarding in the back half of a year (e.g. Nov 2026, right
-- before the Jan 2027 go-live) got terms that had already ended, with
-- nothing forward-year to select. Both the trigger (new schools going
-- forward) and a one-time top-up backfill (existing schools, additive only)
-- now seed current year AND next year.


-- =============================================================================
-- Fix A — terms: remove hard-delete capability.
-- =============================================================================
drop policy "terms: admins delete" on public.terms;

-- select/insert/update grants on public.terms are untouched — only delete
-- is revoked.
revoke delete on public.terms from authenticated;


-- =============================================================================
-- Fix B — seed current + next year's default terms, going forward.
-- =============================================================================
-- Same small, pure helper (`sa_default_term_seed`, unchanged) — only the
-- trigger function that calls it changes, to call it twice.
create or replace function public.seed_default_terms_for_school()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_year int := extract(year from now())::int;
begin
    insert into public.terms (school_id, name, starts_on, ends_on, sort_order)
    select new.id, s.name, s.starts_on, s.ends_on, s.sort_order
    from public.sa_default_term_seed(v_year) s;

    insert into public.terms (school_id, name, starts_on, ends_on, sort_order)
    select new.id, s.name, s.starts_on, s.ends_on, s.sort_order
    from public.sa_default_term_seed(v_year + 1) s;

    return new;
end;
$$;

-- Same hygiene as the original migration: this is SECURITY DEFINER and
-- meant to fire ONLY as the trigger, never called directly as an RPC.
-- `create or replace` doesn't reset grants, but re-stating this is cheap
-- insurance against a future edit forgetting it.
revoke execute on function public.seed_default_terms_for_school() from public, anon, authenticated;

-- Top-up backfill for EXISTING schools: the original migration's backfill
-- already ran once and gave every school that existed then a current-year
-- set of 4 terms — this does NOT touch those rows or re-run for them. It
-- only adds a next-year set to any school that doesn't already have one,
-- guarded by "does this school have any term starting in that year" (not
-- "does this school have zero terms at all", since every school already has
-- some terms from the original backfill or the original trigger).
insert into public.terms (school_id, name, starts_on, ends_on, sort_order)
select sch.id, seed.name, seed.starts_on, seed.ends_on, seed.sort_order
from public.schools sch
cross join public.sa_default_term_seed(extract(year from now())::int + 1) seed
where not exists (
    select 1
    from public.terms t
    where t.school_id = sch.id
      and extract(year from t.starts_on)::int = extract(year from now())::int + 1
);


-- Re-run the structural RLS coverage check, per this project's standing
-- convention for every migration touching RLS.
select public.check_rls_coverage();
