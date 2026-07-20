---
name: supabase-migration-pattern
description: How Escolent writes, tests, and deploys Supabase migrations — file conventions, the local-first test loop, the manual deploy flow (today), and the platform-specific traps that cost real debugging time this week. Use whenever writing a new migration or debugging why one failed to apply.
---

# Supabase migration pattern

## File conventions

- One timestamped file per logical change: `supabase/migrations/YYYYMMDDHHMMSS_description.sql`.
- One migration = one coherent change, not a grab-bag. Prefer several small,
  well-named files over one large one.
- Comment density matches the safety stakes, not a fixed house style: a migration
  touching RLS, grants, or an append-only guarantee earns a long comment block
  explaining *why*, with the specific failure mode it prevents named explicitly (see
  `20260718120400_audit_append_only.sql` for the pattern — three independently-argued
  locks, not just three statements).
- **Never edit a migration that has already been successfully applied anywhere** —
  supersede it with a new, later-timestamped file instead. The one exception: a
  migration that **failed to apply** (confirmed — check the remote deploy output for
  which statement it failed on) was never recorded as applied, so it's safe to correct
  in place. This happened for real this week: a migration attempting
  `alter default privileges for role supabase_admin ...` failed identically on both
  cloud and a fresh local stack (a hard platform permission boundary, not a typo) — it
  was rewritten in place rather than superseded, because nothing had ever applied.

## Test locally before ever touching a cloud project

`ci.yml` boots a genuinely fresh local `supabase start` stack on every push and
auto-applies every file in `supabase/migrations/`, in order, from scratch — free, fast,
and completely independent of any cloud project. This is the first and cheapest gate:
if a migration doesn't apply cleanly to an empty stack, it won't apply cleanly anywhere
else either. `ci.yml` also runs the RLS behavioral suite
(`supabase/tests/test_rls_isolation.py`) against that same fresh stack — this is what
actually proves cross-tenant isolation, not just that tables exist.

## Deploying to a real project (manual today — see also: automating this)

Today, deploying to any cloud project is `supabase link --project-ref <ref>` +
`supabase db push`, run by hand from a linked machine — there is no CI-driven deploy
path yet. `db push` diffs against the target project's own remote migration-history
table, so it only applies what that specific project hasn't already seen.

**After any push that touches grants, RLS, or defaults, verify with a direct catalog
query — not just "the migration's own coverage check passed."** The coverage check
only reports the *first* violation it finds and stops; a direct, comprehensive query
(see `rls-policy-pattern`'s verify section) is what actually proves nothing else
regressed.

## Two platform boundaries worth knowing before you hit them

1. **`ALTER DEFAULT PRIVILEGES FOR ROLE X`** requires the connecting role to either
   *be* X or hold membership in it. `supabase_admin` is Supabase's own internal
   platform-management role, deliberately unreachable from the `postgres` role project
   owners get — on both cloud and a from-scratch local stack, identically. There is no
   SQL phrasing that gets around this; don't spend time retrying variants. The
   available mitigation is detection (the coverage check, run regularly), not
   prevention.
2. **A `--data-only` dump can include Supabase-platform-internal tables** (e.g.
   Storage's own vector-bucket bookkeeping, `storage.buckets_vectors` /
   `storage.vector_indexes`) that the project's own `postgres` role can't write to,
   even though they dump fine — these aren't part of any project's own schema or
   migrations. Confirmed harmless to `--exclude` from a data dump only after checking
   what they actually are (their real schema, from Supabase's own open-source
   `storage` repo, not assumed from the name) — never exclude a table from a backup on
   a guess.

## The restore drill is the actual test of whether backups are real

`backup.yml`'s dump → fresh restore → verify cycle is what proves a backup is usable,
not just that a dump file exists. Any migration touching grants or RLS should be
re-verified by triggering this drill after deploying it — a fix confirmed on the live
project does not automatically mean a *restore* of that project would come back
equally safe (see `rls-policy-pattern`'s note on raw restores reintroducing closed
gaps). Green on this drill, with the coverage check's own NOTICE output showing a pass,
is the actual bar for "done," not "the migration applied without error."
