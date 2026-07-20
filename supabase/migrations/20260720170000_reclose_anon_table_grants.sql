-- Escolent — reclose the anon/table-privilege gap found by the backup
-- restore drill, and make it structurally impossible to reopen.
--
-- The first real run of .github/workflows/backup.yml (dump cloud dev ->
-- restore into a fresh local stack -> verify) surfaced a live finding:
-- `anon` currently has TRUNCATE (and, per the underlying grant, effectively
-- ALL privileges) on public.ai_content in the actual dev database. TRUNCATE
-- is never subject to Row-Level Security, no matter how the policies are
-- written -- so this was a real gap in the single most safety-critical
-- invariant in this schema (see 20260718120600_rls_coverage_test.sql,
-- check (c): "anon must have no table privileges anywhere in public").
--
-- Why this happened despite 20260718120000_initial_schema.sql already
-- creating ai_content (line 506) and then running
-- `revoke all on all tables in schema public from anon;` (line 692) in the
-- same migration, in the correct order: Postgres privileges are permanent
-- state once revoked -- they do not silently reappear on their own. That
-- means something AFTER the original deploy re-granted anon a privilege on
-- this table. The most likely mechanism is Supabase's own project-wide
-- default-privileges baseline
-- (`alter default privileges for role postgres in schema public grant all
-- on tables to anon`, confirmed present in a fresh schema dump of this
-- project) reasserting itself outside of our own migrations -- e.g. via a
-- Studio action, a table rewrite, or platform automation. We cannot fully
-- forensically prove the exact trigger from inside a migration file, and we
-- do not need to: the fix below closes the gap regardless of cause.
--
-- Two layers, matching the "belt and suspenders, make the class of bug
-- impossible" pattern already established in 20260718120400_audit_append_only.sql
-- and in check_rls_coverage() itself for the log_event() SECURITY DEFINER bug:
--
--   1. Re-run the original bulk revoke. Idempotent, and catches ai_content
--      plus anything else that may have drifted the same way but that
--      check_rls_coverage() hasn't reached yet (it stops at the first bad
--      grant it finds).
--
--   2. Change the STANDING default-privileges rule itself, not just the
--      current state. `alter default privileges` only affects objects
--      created AFTER it runs, so this does not (and cannot) undo #1 -- it
--      prevents the next table, however it gets created, from starting out
--      anon-writable in the first place.

revoke all on all tables in schema public from anon;

alter default privileges for role postgres in schema public
    revoke all on tables from anon;

-- Run the coverage check again now, as part of applying this migration. If
-- any other table has the same drift and #1 above didn't catch it (it
-- should -- it is unconditional and covers every table in public), this
-- migration fails loudly at deploy time instead of shipping a false sense
-- of safety.
select public.check_rls_coverage();
