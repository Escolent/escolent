-- Escolent RLS helper functions.
--
-- Every RLS policy in this project is built from these four functions instead
-- of repeating the same EXISTS(...) join in every policy. That is a
-- maintainability choice, not just a style preference: if we ever change how
-- membership status is represented, we fix it in one place instead of in
-- thirty policies.
--
-- All four:
--   * are SECURITY DEFINER — so a caller can be authorized against
--     `memberships`/`guardians`/`student_guardians` without needing a SELECT
--     policy on those tables that would let them read rows they shouldn't;
--   * pin search_path = '' and schema-qualify every reference (public.x,
--     auth.uid()), so they cannot be hijacked by a session's search_path;
--   * are STABLE, not VOLATILE — they only read, never write, and marking
--     them STABLE lets Postgres cache the result within one statement instead
--     of re-running the same EXISTS query once per row it's checking;
--   * resolve the caller from auth.uid() INTERNALLY. None of them accept a
--     caller-supplied user id as a parameter — a policy can never be tricked
--     into authorizing "on behalf of" a different user by passing one in.

-- ---------------------------------------------------------------------------
-- is_school_member — true if the caller holds ANY active membership
-- (owner/admin/staff/guardian) at this school.
-- ---------------------------------------------------------------------------
create or replace function public.is_school_member(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.memberships m
        where m.user_id = auth.uid()
          and m.school_id = p_school_id
          and m.status = 'active'
          and m.deleted_at is null
    );
$$;

-- ---------------------------------------------------------------------------
-- is_school_staff — true if the caller is owner, admin, or staff at this
-- school. This is the boundary between "can write student/class/enrolment
-- records" and "read only" — guardians are never staff.
-- ---------------------------------------------------------------------------
create or replace function public.is_school_staff(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.memberships m
        where m.user_id = auth.uid()
          and m.school_id = p_school_id
          and m.status = 'active'
          and m.deleted_at is null
          and m.role in ('owner', 'admin', 'staff')
    );
$$;

-- ---------------------------------------------------------------------------
-- is_school_admin — true if the caller is owner or admin at this school.
-- This is the boundary for administrative actions: managing invites, staff
-- records, and other members' roles.
-- ---------------------------------------------------------------------------
create or replace function public.is_school_admin(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.memberships m
        where m.user_id = auth.uid()
          and m.school_id = p_school_id
          and m.status = 'active'
          and m.deleted_at is null
          and m.role in ('owner', 'admin')
    );
$$;

-- ---------------------------------------------------------------------------
-- is_guardian_of_student — true if the caller has an active guardian
-- membership somewhere, has a guardians row in that SAME school, and that
-- guardians row is linked (student_guardians, not soft-deleted) to this
-- student. This is the whole "family can see their own child and nobody
-- else's" rule, and every other guardian-visibility policy is built on it.
-- ---------------------------------------------------------------------------
create or replace function public.is_guardian_of_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.memberships m
        join public.guardians g
            on g.user_id = m.user_id
           and g.school_id = m.school_id
        join public.student_guardians sg
            on sg.guardian_id = g.id
           and sg.student_id = p_student_id
        where m.user_id = auth.uid()
          and m.role = 'guardian'
          and m.status = 'active'
          and m.deleted_at is null
          and g.deleted_at is null
          and sg.deleted_at is null
    );
$$;

-- ---------------------------------------------------------------------------
-- A note on EXECUTE privileges (deliberately UNCHANGED from Postgres/Supabase
-- defaults for these four functions — read before "fixing" this).
--
-- Every OTHER SECURITY DEFINER function in this schema (log_event,
-- handle_new_user, ai_content_enforce_state_machine,
-- guardians_prevent_self_service_tenant_change) has had EXECUTE explicitly
-- REVOKEd from public/anon/authenticated, because being directly callable as
-- a PostgREST RPC by an untrusted client is a real privilege-escalation risk
-- for those (see the CRITICAL fix on log_event in
-- 20260718120400_audit_append_only.sql). We deliberately do NOT do the same
-- here, for a different reason than "it's safe" — it's that revoking would
-- BREAK EVERY RLS POLICY IN THE SYSTEM.
--
-- Here's why. All thirty-plus RLS policies in 20260718120300_rls_policies.sql
-- call one of these four functions from inside a USING or WITH CHECK clause,
-- e.g. `using (public.is_school_staff(school_id))`. That function call is
-- evaluated as part of the query, AS THE QUERYING ROLE (`authenticated`) —
-- SECURITY DEFINER only changes whose privileges are used for actions INSIDE
-- the function body (so it can read `memberships` without memberships
-- needing its own SELECT policy); it does NOT waive the EXECUTE privilege
-- check needed to call the function in the first place. That check applies
-- identically whether the function is called directly as an RPC or embedded
-- inside a policy expression — Postgres does not distinguish those two
-- cases. So if we revoked EXECUTE from `authenticated` on, say,
-- is_school_staff(), every single policy that calls it would start failing
-- with "permission denied for function is_school_staff" the moment an
-- authenticated user tried to touch students, classes, enrolments, staff,
-- ai_content, or any other table gated by it — i.e. almost the entire
-- product.
--
-- Leaving direct RPC-callability of these four in place is accepted as
-- low-risk (unlike log_event, which can FORGE a row into an arbitrary
-- school): all four resolve the caller from auth.uid() INTERNALLY, accept no
-- caller-supplied identity, and return only a boolean about the CALLER'S OWN
-- membership. An authenticated user calling
-- `select is_school_admin('<any school id>')` directly learns only whether
-- THEY are an admin at that school — the same fact the app already needs to
-- show them, not a data leak. anon calling any of the four always gets
-- `false`, since auth.uid() is null with no JWT. The migration
-- 20260718120600_rls_coverage_test.sql check for "no SECURITY DEFINER
-- function is directly callable by anon/authenticated" explicitly allowlists
-- these four functions by name, with this same reasoning repeated there.
