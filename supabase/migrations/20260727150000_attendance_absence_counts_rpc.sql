-- Attendance — attendance_notable_absentees RPC. staff-reviewer fix (build
-- dbcfb46, finding #3): the "which students have missed the most this
-- term" query (web/app/(app)/attendance/actions.ts's countNotableAbsentees,
-- and the same shape inlined in [classId]/actions.ts) used to fetch every
-- register in the term across every class, then every absent mark on every
-- one of those registers, into a Server Action, and aggregate in JS with a
-- Map. At a real school that's potentially thousands of registers/marks a
-- term across dozens of classes — a real risk of hitting PostgREST
-- request-size/URL-length limits on the `.in("register_id", [...huge
-- list...])` call, and a lot of data pulled into application code just to
-- count it. This migration pushes that aggregation into Postgres instead.
--
-- ⚑ JUDGMENT: deliberately NOT `security definer`. Every function in this
-- schema that IS `security definer` (is_school_staff, log_event, etc. —
-- see 20260718120200_rls_helpers.sql) needs to be, because it has to read a
-- table (`memberships`, mostly) the CALLER has no SELECT policy on. This
-- function has no such need: it only ever reads attendance_marks and
-- attendance_registers, both of which the calling staff member ALREADY has
-- a normal `select` RLS policy on (20260727140000_attendance.sql). Leaving
-- this as the Postgres default (SECURITY INVOKER) means it runs AS the
-- calling `authenticated` role, so `is_school_staff(school_id)` on both
-- tables' own SELECT policies applies to every row this function reads —
-- exactly as if the same join had been written as an ordinary
-- supabase-js .from() query, just executed inside Postgres instead of
-- round-tripped through PostgREST as intermediate rows. RLS rule #2 ("no
-- service_role or DEFINER-style bypass on a user-facing query path") is
-- what this whole design is built to avoid — a SECURITY DEFINER version of
-- this function would be a strictly worse, harder-to-reason-about way to
-- get the same answer, not a faster one: the join itself is what's
-- expensive, not which role runs it.
--
-- Because this is NOT security definer, it does not need (and must not
-- get) an entry in check_rls_coverage()'s v_definer_allowlist — that
-- allowlist only concerns SECURITY DEFINER functions in the first place.
-- The explicit grants below are the only thing standing between this and
-- `anon` calling it directly, matching the "nothing is ever granted to
-- anon" posture stated in 20260718120300_rls_policies.sql (an anon caller
-- would get zero rows back anyway, since is_school_staff() resolves
-- auth.uid() to null for an unauthenticated request — but we don't lean on
-- that alone, same belt-and-suspenders posture as every table grant in
-- this schema).
create or replace function public.attendance_notable_absentees(
    p_school_id   uuid,
    p_class_ids   uuid[],
    p_start_date  date,
    p_end_date    date,
    p_min_count   integer
)
returns table (student_id uuid, absence_count bigint)
language sql
stable
set search_path = ''
as $$
    select am.student_id, count(*) as absence_count
    from public.attendance_marks am
    join public.attendance_registers ar
        on ar.id = am.register_id
       and ar.school_id = am.school_id
    where am.school_id = p_school_id
      and ar.school_id = p_school_id
      and ar.class_id = any (p_class_ids)
      and ar.date between p_start_date and p_end_date
      and am.status = 'absent'
      and am.deleted_at is null
      and ar.deleted_at is null
    group by am.student_id
    having count(*) >= p_min_count
$$;

revoke execute on function public.attendance_notable_absentees(uuid, uuid[], date, date, integer)
    from public, anon;
grant execute on function public.attendance_notable_absentees(uuid, uuid[], date, date, integer)
    to authenticated;

-- Re-run the structural RLS coverage check, same as every migration that
-- touches grants/functions in this schema.
select public.check_rls_coverage();
