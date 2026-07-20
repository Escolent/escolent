-- Escolent — close the parallel anon default-privileges gap for
-- supabase_admin-created tables, likely the real cause of the original drift.
--
-- 20260720170000_reclose_anon_table_grants.sql fixed the standing
-- default-privileges rule FOR ROLE postgres -- because our own migrations
-- always run as postgres. After applying it, a direct query against
-- pg_default_acl on the live dev database showed a SEPARATE, untouched rule:
--
--   supabase_admin | public | r (relation) | anon=arwdDxtm (effectively ALL,
--   including TRUNCATE)
--
-- i.e. any table created in `public` by the `supabase_admin` role -- not
-- `postgres` -- still auto-grants anon everything, TRUNCATE included, the
-- exact same class of gap check_rls_coverage() caught on public.ai_content.
--
-- This plausibly explains the original mystery, more precisely than we could
-- say before: our own migrations create every table as postgres, and
-- ai_content's creation (20260718120000_initial_schema.sql, same file as the
-- correctly-ordered bulk revoke) was clean. Postgres privileges do not
-- silently reappear on their own once revoked -- so something AFTER that
-- clean deploy re-granted anon on ai_content specifically. Supabase's own
-- platform-side tooling (e.g. Studio's Table Editor) plausibly performs its
-- DDL as supabase_admin, not postgres, since it needs broader-than-project
-- access. Any such action touching ai_content would hit exactly this
-- still-open rule and reintroduce the grant, with zero involvement from our
-- own migrations -- which is consistent with everything observed so far.
--
-- Same fix, same reasoning as before, just for the other role that can
-- create objects in this schema.

alter default privileges for role supabase_admin in schema public
    revoke all on tables from anon;

-- Belt and suspenders: re-assert the current-state revoke too, in case
-- supabase_admin has already created something in public that the first
-- migration's `revoke all on all tables in schema public from anon` also
-- caught (that revoke is unconditional and covers every table regardless of
-- which role created it, so this is expected to be a no-op today -- but
-- cheap, idempotent, and consistent with the same belt-and-suspenders
-- pattern used everywhere else in this schema).
revoke all on all tables in schema public from anon;

select public.check_rls_coverage();
