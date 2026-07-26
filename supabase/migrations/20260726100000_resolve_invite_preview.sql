-- resolve_invite_preview — the FIRST deliberate anon-callable exception to
-- "no anon RPC ever touches invites" (20260718120300_rls_policies.sql's own
-- header: "nothing is ever granted to anon; an unauthenticated request gets
-- zero rows from every table in this schema, always").
--
-- Why it exists: an invited signup (web/app/(auth)/signup/page.tsx, Direction
-- B auth redesign) wants to show WHICH school someone is joining and lock
-- their email BEFORE they have a session — there is no `authenticated` role
-- yet at that point, by definition.
--
-- Why this is safe despite accepting a caller-supplied value (unlike the four
-- identity-resolving helpers in 20260718120200_rls_helpers.sql, which accept
-- NO caller-supplied identity, only resolve auth.uid() internally): the token
-- itself IS the credential. It is a randomUUID() value — 122 bits of entropy —
-- generated server-side (web/app/(app)/settings/invites/actions.ts,
-- createInvite), never guessable, and shared only via the deliberately-
-- shareable signup link an admin copies and sends. This is functionally the
-- same trust model as a password-reset or magic-link token, and it is NOT a
-- new trust boundary for this schema: the EXISTING signup action
-- (web/app/(auth)/signup/actions.ts) already sends this same token to an
-- unauthenticated signUp() call, which the handle_new_user trigger (migration
-- 20260718120100) already trusts to resolve a school_id. This function only
-- lets the PAGE show, ahead of time, what the ACTION was already about to
-- trust — it does not let an untrusted caller learn or do anything the
-- existing flow didn't already imply.
--
-- Deliberately minimal return surface: ONLY school_name + email. Never the
-- invite's id, role, token, invited_by, or school_id — a caller with a valid
-- token learns just enough to render "You've been invited to X — use email
-- Y", nothing that helps enumerate or target anything else in the schema.
--
-- Deliberately excludes already-accepted or expired invites (accepted_at is
-- null and expires_at > now()) and soft-deleted schools — a stale/used/
-- expired token, or one whose school no longer exists, reveals nothing.
create or replace function public.resolve_invite_preview(p_token text)
returns table (school_name text, email text)
language sql
stable
security definer
set search_path = public
as $$
    select s.name, i.email
    from public.invites i
    join public.schools s on s.id = i.school_id
    where i.token = p_token
      and i.accepted_at is null
      and i.expires_at > now()
      and s.deleted_at is null
    limit 1;
$$;

-- Deliberate exception: EXECUTE granted to anon — the only function in this
-- entire schema anon can call — because the invited-signup page must call
-- this BEFORE any session exists. Every safeguard documented above (minimal
-- return surface, expiry/acceptance/soft-delete filtering, bearer-token trust
-- already relied on elsewhere) is what makes this safe to grant; it is not a
-- blanket relaxation of the "no anon" rule stated in 20260718120300_rls_policies.sql.
grant execute on function public.resolve_invite_preview(text) to anon, authenticated;

-- Re-declare check_rls_coverage() with resolve_invite_preview added to the
-- SECURITY DEFINER allowlist (5th entry; first ever amendment to this
-- function since it was written in 20260718120600_rls_coverage_test.sql) —
-- otherwise the very grant above would fail the coverage check's part (d).
-- Everything else in this function body is unchanged from that migration.
create or replace function public.check_rls_coverage()
returns void
language plpgsql
as $$
declare
    v_allowlist text[] := array[]::text[];
    -- Five entries now. The first four resolve the CALLER'S OWN identity from
    -- auth.uid() and accept no caller-supplied identity (see
    -- 20260718120600_rls_coverage_test.sql for the full original reasoning).
    -- resolve_invite_preview is a different, newer category — it DOES accept
    -- a caller-supplied value (the invite token) — and is allowlisted for the
    -- distinct reason documented in full at its own definition, immediately
    -- above in this same migration: the token is itself a high-entropy bearer
    -- credential this schema already trusts elsewhere (handle_new_user), and
    -- the function's return surface is deliberately minimal.
    v_definer_allowlist text[] := array[
        'is_school_member',
        'is_school_staff',
        'is_school_admin',
        'is_guardian_of_student',
        'resolve_invite_preview'
    ];
    v_table            record;
    v_bad_policy       record;
    v_anon_grant       record;
    v_bad_definer_fn   record;
begin
    for v_table in
        select c.relname
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind in ('r', 'p')
          and c.relname <> all (v_allowlist)
    loop
        if not exists (
            select 1
            from pg_class c2
            join pg_namespace n2 on n2.oid = c2.relnamespace
            where n2.nspname = 'public'
              and c2.relname = v_table.relname
              and c2.relrowsecurity = true
              and c2.relforcerowsecurity = true
        ) then
            raise exception
                'RLS coverage check failed: public.% does not have RLS both enabled and forced',
                v_table.relname;
        end if;
    end loop;

    for v_bad_policy in
        select schemaname, tablename, policyname
        from pg_policies
        where schemaname = 'public'
          and (qual = 'true' or with_check = 'true')
    loop
        raise exception
            'RLS coverage check failed: policy "%" on public.% has a wide-open qual/with_check',
            v_bad_policy.policyname, v_bad_policy.tablename;
    end loop;

    -- anon may hold TABLE privileges nowhere in this schema. Note this check
    -- is scoped to tables, not functions — resolve_invite_preview's EXECUTE
    -- grant to anon is a function privilege, checked separately in (d) below
    -- via the allowlist, and does not trip this check.
    for v_anon_grant in
        select table_name, privilege_type
        from information_schema.role_table_grants
        where grantee = 'anon'
          and table_schema = 'public'
    loop
        raise exception
            'RLS coverage check failed: anon has % on public.%',
            v_anon_grant.privilege_type, v_anon_grant.table_name;
    end loop;

    for v_bad_definer_fn in
        select p.oid::regprocedure::text as fn_signature
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.prosecdef = true
          and p.proname <> all (v_definer_allowlist)
          and p.prorettype <> 'pg_catalog.event_trigger'::regtype
          and (
              has_function_privilege('anon', p.oid, 'EXECUTE')
              or has_function_privilege('authenticated', p.oid, 'EXECUTE')
          )
    loop
        raise exception
            'RLS coverage check failed: SECURITY DEFINER function public.%(...) is directly callable by anon or authenticated — EXECUTE was not revoked',
            v_bad_definer_fn.fn_signature;
    end loop;

    raise notice
        'RLS coverage check passed: every public table enforces RLS, no wide-open policies, anon has no grants, no SECURITY DEFINER function is unexpectedly callable by anon/authenticated.';
end;
$$;

revoke execute on function public.check_rls_coverage() from public, anon, authenticated;

select public.check_rls_coverage();
