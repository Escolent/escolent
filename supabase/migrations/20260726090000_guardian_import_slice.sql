-- Guardian import slice — two small, additive schema changes.
--
-- 1. `guardians` has NO unique business-key index today, unlike `students`
--    (students_school_source_external_uidx). Without one, a re-run of the
--    same guardian CSV would happily insert a second row for the same real
--    guardian at the database level — the guardian commit path's own
--    self-dedup (checking external_id_map before inserting) is the FIRST
--    line of defense, but this index is the second, matching the exact
--    "belt and suspenders" precedent students already has: application code
--    doing the right thing is not a substitute for the database refusing
--    the wrong thing.
create unique index guardians_school_source_external_uidx
    on public.guardians (school_id, source_system, external_id)
    where external_id is not null and deleted_at is null;

-- 2. `import_batches` has no entity-type column — today only students are
--    ever imported, so `target_table` is hardcoded 'students' at the
--    mapping step and every row in a batch is implicitly a student row.
--    The guardian slice needs to know which target a batch is FOR before
--    mapping even starts (to pick the right candidate field list on the map
--    screen), so this is chosen once, at upload time, not inferred later.
--    `not null default 'students'` keeps every already-existing batch valid
--    with no backfill needed — they were all student imports.
alter table public.import_batches
    add column entity_type text not null default 'students'
        check (entity_type in ('students', 'guardians'));

-- Re-run the structural RLS coverage check now that a table's shape has
-- changed, same as every other migration that touches a table RLS already
-- covers (see 20260721090000_create_ai_batch_runs.sql) — fails loudly at
-- deploy time if anything regressed, rather than shipping a false sense of
-- safety. Neither change above touches RLS policies themselves (guardians
-- and import_batches keep their existing policies unchanged), so this is a
-- no-op check, not a migration of the policies.
select public.check_rls_coverage();
