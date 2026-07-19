-- Escolent RLS coverage check.
--
-- This is a CATALOG-level check: it inspects Postgres's own system catalogs
-- (pg_class, pg_policies, information_schema) to prove structural properties
-- that must always hold, no matter which tables exist today or get added
-- next month. It cannot prove that the POLICIES are correct (e.g. that a
-- guardian genuinely cannot read another family's child) — that requires an
-- actual signed-in session for two different users, which needs a running
-- Supabase auth context. See the comment block at the bottom of this file
-- for exactly what that behavioral test must additionally prove, and where
-- it belongs.
--
-- The function is called at the bottom of this migration, so the migration
-- itself FAILS if coverage is broken at deploy time — not just when someone
-- remembers to run it later. A new table added in a future migration with no
-- RLS, or a policy that accidentally evaluates to "true" for everyone, will
-- fail the very next `supabase db push` / `supabase migration up`, before it
-- ever reaches production.

create or replace function public.check_rls_coverage()
returns void
language plpgsql
as $$
declare
    -- Deliberate, named exceptions to "every table has RLS enabled and
    -- forced". Empty today — if this ever needs an entry, that entry must
    -- come with a comment explaining why the table is exempt.
    v_allowlist text[] := array[]::text[];
    -- Deliberate, named exceptions to "no SECURITY DEFINER function in
    -- public may be directly callable (EXECUTE) by anon or authenticated".
    -- These four RLS helper functions are the ONLY entries, and they are
    -- here on purpose, not by oversight: every RLS policy in
    -- 20260718120300_rls_policies.sql calls one of them from inside a
    -- USING/WITH CHECK clause, and Postgres checks EXECUTE privilege
    -- against the QUERYING role for every function call embedded in a
    -- query — including one inside a policy expression — regardless of
    -- whether that function is SECURITY DEFINER. SECURITY DEFINER only
    -- changes whose privileges are used for actions INSIDE the function
    -- body; it does not waive the EXECUTE check needed to call the
    -- function in the first place. Revoking EXECUTE from `authenticated`
    -- on any of these four would make every policy that calls it fail with
    -- "permission denied for function ..." — i.e. break read/write access
    -- to nearly every table in the schema. Direct RPC-callability of these
    -- four is low-risk (unlike a function such as log_event, which can
    -- forge a row into an arbitrary school): each one resolves the caller
    -- from auth.uid() internally, accepts no caller-supplied identity, and
    -- returns only a boolean about the CALLER'S OWN membership. Full
    -- reasoning: 20260718120200_rls_helpers.sql.
    v_definer_allowlist text[] := array[
        'is_school_member',
        'is_school_staff',
        'is_school_admin',
        'is_guardian_of_student'
    ];
    v_table            record;
    v_bad_policy       record;
    v_anon_grant       record;
    v_bad_definer_fn   record;
begin
    -- (a) Every ordinary or partitioned table in `public` must have RLS both
    -- enabled and FORCED, unless explicitly allowlisted above.
    for v_table in
        select c.relname
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind in ('r', 'p') -- ordinary tables + partitioned parents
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

    -- (b) No policy should be trivially wide open (a qual or with_check that
    -- is literally the constant `true`, which would grant every row to every
    -- caller regardless of the helper functions being used elsewhere).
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

    -- (c) `anon` must have no table privileges anywhere in `public`. Every
    -- policy in this schema is `to authenticated`; if anon ever picked up a
    -- grant (e.g. from a future `grant ... to public`), RLS or no RLS, an
    -- unauthenticated request could touch data it should never see.
    --
    -- This is not a hope that Supabase's own bootstrap default privileges
    -- happen to leave anon with nothing — that default is provisioned
    -- outside our migrations and is not something to depend on sight
    -- unseen. It is EXPLICITLY ENFORCED by migration
    -- 20260718120000_initial_schema.sql, which unconditionally revokes all
    -- table privileges from `anon` and grants them to `authenticated`
    -- instead, in the same migration that creates the tables (see that
    -- file's "AREA 5 — EXPLICIT TABLE-LEVEL GRANTS" section). This check
    -- here is what PROVES that revoke actually held, at deploy time, rather
    -- than being the only thing standing between anon and every table.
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

    -- (d) No SECURITY DEFINER function in `public` may be directly callable
    -- (EXECUTE) by anon or authenticated, unless its name is in the
    -- v_definer_allowlist above. A SECURITY DEFINER function runs with the
    -- DEFINER's privileges, not the caller's — so if it is ALSO callable
    -- directly as a PostgREST RPC (POST /rest/v1/rpc/<name>) by anon or
    -- authenticated, an untrusted client can use it to bypass RLS entirely.
    -- This is exactly the CRITICAL bug found in adversarial review on
    -- public.log_event() (see 20260718120400_audit_append_only.sql): it let
    -- any signed-in — or even anonymous — caller forge an audit_events row
    -- into ANY school by passing an arbitrary school_id, because Supabase
    -- grants EXECUTE to PUBLIC by default and nothing had revoked it. This
    -- check makes that class of bug impossible to reintroduce silently: any
    -- future SECURITY DEFINER function that forgets its REVOKE EXECUTE
    -- statement fails the very next migration run, the same way a missing
    -- RLS policy does in check (a) above.
    --
    -- We use has_function_privilege() rather than joining
    -- information_schema.routine_privileges, because the latter only lists
    -- EXPLICIT grants for the current role/PUBLIC and does not reliably
    -- expand "granted to PUBLIC" into "therefore anon and authenticated
    -- have it" the way has_function_privilege() does when asked directly
    -- about those roles.
    --
    -- Excluded by return type, not by name: functions that RETURN
    -- event_trigger (e.g. Supabase Cloud's platform-installed
    -- public.rls_auto_enable(), which auto-enables RLS on newly created
    -- tables as a safety net) can NEVER be invoked as an ordinary function
    -- or PostgREST RPC — Postgres itself restricts event-trigger functions
    -- to being called only by the DDL event-trigger dispatcher, regardless
    -- of what EXECUTE privilege is granted on them. So has_function_privilege
    -- reporting EXECUTE for anon/authenticated on such a function is not a
    -- real hole; checking it is meaningless and would be a false positive.
    -- We exclude the whole class by prorettype rather than adding names to
    -- v_definer_allowlist, so any current or future Supabase-platform
    -- event-trigger function is covered automatically, without this
    -- migration needing to be updated every time Supabase adds one.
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

-- Hygiene, defense in depth: this function is only ever meant to be run
-- as part of applying a migration (as the migration/owner role, by the
-- explicit `select public.check_rls_coverage();` call below) — it is not
-- SECURITY DEFINER (it only reads system catalogs, which every role can do)
-- and is not a real privilege-escalation risk, but there is no reason for
-- `anon`/`authenticated` to be able to call it directly either, so we
-- revoke that as hygiene. This does not affect the call below: the
-- function's OWNER always retains EXECUTE on it regardless of what has been
-- revoked from other roles.
revoke execute on function public.check_rls_coverage() from public, anon, authenticated;

-- Run it now, as part of applying this migration.
select public.check_rls_coverage();

-- ---------------------------------------------------------------------------
-- What this file does NOT (and cannot) prove — the follow-up task.
--
-- The check above proves structure (RLS is on, policies aren't trivially
-- open, anon is locked out). It does NOT prove BEHAVIOR — that the policies
-- actually keep School A out of School B's data, or Guardian 1 out of
-- Guardian 2's child, when a real request comes in as a real signed-in user.
-- That needs an external, application-level test suite (a TypeScript
-- integration test against a local Supabase instance, or a pgTAP suite run
-- the same way), because it needs to:
--
--   1. Seed two schools, each with its own staff member, student, and
--      guardian.
--   2. Sign in (via Supabase's local JWT signing, exactly like a real
--      client would) as each of those users in turn.
--   3. As School A's staff/guardian, assert every SELECT against School B's
--      rows returns ZERO rows, on every table that carries a school_id.
--   4. As School A's staff/guardian, assert every INSERT/UPDATE that tries
--      to write a School B row (or link a School A row to a School B row)
--      FAILS.
--   5. Within School A itself, assert Guardian 1 cannot read Student 2's
--      record, class enrolments, or ai_content — even though both students
--      are in the same school — while Guardian 1 CAN read everything about
--      their own child.
--   6. Assert the ai_content state machine trigger (migration 120500)
--      rejects the adversarial insert documented there, using a real
--      session, not just as an isolated SQL statement — including the
--      human-authored-published-with-no-approver case (guarantee #1) and
--      the approved-row-body-swap case (guarantee #2: edit an approved
--      row's body and assert it comes back status = 'draft' with
--      approved_by/approved_at cleared), both as a real staff session.
--   7. Assert an `authenticated` staff session cannot INSERT directly into
--      audit_events (no policy exists for it any more — see migration
--      120300) and cannot call public.log_event() as an RPC (EXECUTE was
--      revoked — see migration 120400); only a service_role connection
--      calling log_event() should succeed.
--
-- This belongs in the app repo's test suite (e.g. tests/rls/*.test.ts run
-- against `supabase start`), not in a migration — it needs a running auth
-- context that a migration file cannot provide. Flagged here as an explicit
-- follow-up task so it does not get lost.
