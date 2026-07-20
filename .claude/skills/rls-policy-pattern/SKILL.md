---
name: rls-policy-pattern
description: How Escolent enforces tenant isolation with Postgres Row-Level Security — the tenant-scoping pattern, the grant/revoke discipline, the append-only pattern, and the platform gotchas that cost real time to discover. Use whenever writing or reviewing RLS policies, or adding a table that holds school/student/guardian data.
---

# RLS policy pattern

Non-negotiable #1: tenant isolation is enforced by the database, never by application
code remembering to filter. Every pattern here was proven — and in two cases, broken
and fixed — on the real `escolent-dev` project during Phase 0's backup/restore drill.

## The tenant-scoping mechanism

Do not rely on JWT custom claims for `school_id`. The proven pattern: a
`memberships`-style table mapping `auth.uid()` → `school_id`, read from inside the
policy:

    school_id = (select school_id from memberships where user_id = auth.uid())

Wrap repeated checks in small, named `SECURITY DEFINER` helper functions
(`is_school_member()`, `is_school_staff()`, `is_school_admin()`,
`is_guardian_of_student()` in this schema) rather than inlining the subquery in every
policy. Each resolves the caller from `auth.uid()` internally and accepts no
caller-supplied identity — that's what makes them safe to allowlist for direct
callability (see the SECURITY DEFINER section below).

## Every protected table needs both, every time

    alter table <table> enable row level security;
    alter table <table> force row level security;

`ENABLE` alone is not enough — it still lets the table owner and certain roles bypass
policies. Missing either statement is a bug, not a style choice.

## The grant/revoke discipline — do this in the SAME migration that creates the table

This is the single most expensive lesson from this week: a bulk statement like

    revoke all on all tables in schema public from anon;

only affects tables that **already exist** at the moment it runs. It is not a standing
rule — a table created in a *later* migration, without repeating this exact line (or an
equivalent per-table revoke), starts out however Postgres's ambient default privileges
say it should, not however you assume. On Supabase specifically, **every fresh project
ships its own out-of-the-box default that grants `anon` everything on new tables**,
independent of anything your own migrations do. Concretely, that means:

- Every migration that creates a table must pair `CREATE TABLE` with an explicit
  `REVOKE ALL ... FROM anon` in the *same file*, not assume an earlier migration's
  bulk revoke still covers it.
- Additionally close the *standing* rule, not just current state, so future tables
  can't reopen this by omission:

      alter default privileges for role postgres in schema public
          revoke all on tables from anon;

  (`ALTER DEFAULT PRIVILEGES` only affects objects created *after* it runs — it is not
  retroactive, so you need both the bulk current-state revoke above *and* this.)

- **Known, permanent platform boundary:** this same default-privileges pattern also
  exists `FOR ROLE supabase_admin` on every Supabase project, and it is **not fixable**
  from a project's own migrations — `ALTER DEFAULT PRIVILEGES FOR ROLE X` requires being
  or holding membership in X, and `supabase_admin` is deliberately kept out of reach of
  the `postgres` role project owners get (proven twice: identical `permission denied to
  change default privileges`, SQLSTATE 42501, on both the real cloud project and a
  from-scratch local `supabase start` stack). Don't attempt to route around it. The
  correct, only available mitigation is **detection**, not prevention — see the coverage
  check below, run regularly.

## The append-only pattern (three independent locks, not one)

For any table that must never be edited or deleted after the fact (audit logs, above
all): don't rely on a single mechanism, because each one fails differently.

1. **No UPDATE/DELETE policy at all** for the role that would otherwise need one. With
   RLS forced and no matching policy, the default is deny. Cheapest lock, but only
   covers roles subject to RLS in the first place.
2. **`revoke update, delete on <table> from authenticated, anon;`** — even a future
   migration that accidentally adds a policy can't exercise a privilege the role
   doesn't have.
3. **A trigger that unconditionally rejects UPDATE/DELETE.** This is the one lock that
   also covers `service_role` and any SECURITY DEFINER function — RLS and GRANTs don't
   apply to `service_role` or to a definer function running as its owner, but a trigger
   fires for every row change, every role, no exceptions.

## SECURITY DEFINER functions: EXECUTE must be revoked from anon/authenticated

A SECURITY DEFINER function runs with its *owner's* privileges. If it's also directly
callable as a PostgREST RPC by `anon`/`authenticated`, an untrusted client can use it to
bypass RLS entirely — this was a real, caught bug in this schema (`log_event()` could
forge an audit row into *any* school by passing an arbitrary `school_id`, because
Supabase grants EXECUTE to PUBLIC by default). Every SECURITY DEFINER function needs:

    revoke execute on function <fn>() from public, anon, authenticated;

The four tenant-scoping helper functions above are the *only* deliberate exception —
each resolves identity from `auth.uid()` internally and returns only a boolean about
the caller's own membership, so direct callability is low-risk, unlike a function that
accepts a caller-supplied identity.

## The structural coverage check — run it at the end of every migration

A `check_rls_coverage()` function (SQL, checked into the migration that owns it) that
inspects Postgres's own catalogs and raises loudly if any of these ever regress:

- Every table in `public` has RLS both enabled *and* forced.
- No policy's `qual`/`with_check` is the literal constant `true`.
- `anon` has zero table privileges anywhere in `public` — checked directly against
  `information_schema.role_table_grants`, not inferred.
- No SECURITY DEFINER function is EXECUTE-able by `anon`/`authenticated` outside an
  explicit, commented allowlist.

Call it unconditionally (`select public.check_rls_coverage();`) at the bottom of any
migration that touches grants, RLS, or SECURITY DEFINER functions — a real regression
then fails the migration itself, at deploy time, not months later.

**Catalog checks are necessary but not sufficient.** They prove structure, not
behavior — they cannot prove Guardian 1 actually can't read Student 2's record. That
needs a real signed-in-session behavioral test (two schools, two impersonated users,
asserting zero rows leak either direction) — see `supabase/tests/test_rls_isolation.py`
for the proven pattern, run automatically in `ci.yml` against a from-scratch local
stack on every push.

## A raw restore reintroduces gaps a live fix already closed — verify after every restore

Fixing `escolent-dev`'s live grants does **not** protect a restore built from a raw
`pg_dump`. `pg_dump`'s schema-only dump only emits an explicit `REVOKE` for a role that
*currently has* a privilege — a table with a clean ACL on the source dumps with no
`anon` statement at all. A fresh restore target starts with Supabase's own unfixed
default-privileges baseline, so early-created tables silently reopen the exact gap
that was just closed on the live source, regardless of how clean the source is. Any
restore-from-backup — the drill, or a real incident — needs an explicit post-restore
re-harden pass (`revoke all on all tables in schema public from anon;`, re-run against
the restored target) before the restored system is safe to trust. This is a genuine
disaster-recovery requirement, not a test-only workaround.

## Verify with a direct catalog query, not just "the check passed"

After any grant-related migration, confirm with the actual catalog, not only the
coverage function's own pass/fail:

    select table_name, privilege_type
    from information_schema.role_table_grants
    where grantee = 'anon' and table_schema = 'public';
    -- must return zero rows

    select defaclrole::regrole, defaclnamespace::regnamespace, defaclobjtype, defaclacl
    from pg_default_acl
    where defaclnamespace::regnamespace::text = 'public';
    -- confirms the STANDING rule changed, not just current state
