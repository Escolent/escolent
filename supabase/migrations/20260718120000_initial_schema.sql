-- Escolent record spine — initial schema.
--
-- This migration creates every table in the v1 "record spine" (students, guardians,
-- staff, classes, enrolment, the audit log, the AI tables, and the migration/ingestion
-- tables) plus their indexes and constraints. It is DDL only — no RLS *policies* live
-- here (those are Task 4, migration 20260718120300_rls_policies.sql) — but Row-Level
-- Security is ENABLED AND FORCED on every table the moment it is created, in this same
-- file. That ordering matters: a table with RLS enabled and no policy yet DENIES ALL
-- ACCESS (fail-closed — safe but temporarily unusable). A table with no RLS at all
-- ALLOWS ALL ACCESS to anyone with a database connection (fail-open — catastrophic for
-- a table full of children's names, dates of birth, and contact details). We never let
-- a table exist, even for the length of one migration file, without RLS already on.
--
-- Tenant isolation model: `schools` is the tenant root. Every other spine table carries
-- a `school_id`. Most FKs are simple (child -> schools.id). Several relationships — the
-- ones that join two tenant-scoped rows to each other (student_guardians, enrolments,
-- classes.homeroom_staff_id, ai_content.subject_student_id, ai_content.class_id,
-- ai_content.ai_generation_id, import_rows.batch_id) — use COMPOSITE foreign
-- keys of the form (child_id, school_id) REFERENCES parent(id, school_id). This makes
-- it impossible, at the database level, to link a student in School A to a guardian row
-- that actually belongs to School B, even if application code got the join wrong. See
-- docs/DATA-MODEL.md for the full explanation with examples.
--
-- Extensions.
create extension if not exists pgcrypto;   -- gen_random_uuid() for primary keys
create extension if not exists vector;     -- pgvector, declared now; no vector columns yet


-- =============================================================================
-- AREA 1 — THE SPINE (schools, people, classes, enrolment)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- schools — the tenant root. Everything else in the database belongs to one.
-- ---------------------------------------------------------------------------
create table public.schools (
    id          uuid primary key default gen_random_uuid(),
    name        text not null,
    legal_name  text,
    timezone    text not null default 'Europe/London',
    locale      text,
    region      text,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    deleted_at  timestamptz
);

alter table public.schools enable row level security;
alter table public.schools force row level security;

-- ---------------------------------------------------------------------------
-- memberships — links an auth.users row to a school with a role. This is the
-- ONLY place a user's access to a school is recorded. A person can hold more
-- than one membership (e.g. staff at one school, guardian at another) — that
-- is the whole reason this is a join table rather than a column on the user.
-- ---------------------------------------------------------------------------
create table public.memberships (
    id          uuid primary key default gen_random_uuid(),
    school_id   uuid not null references public.schools (id) on delete cascade,
    user_id     uuid not null references auth.users (id) on delete cascade,
    role        text not null check (role in ('owner', 'admin', 'staff', 'guardian')),
    status      text not null default 'invited' check (status in ('invited', 'active', 'suspended')),
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    deleted_at  timestamptz
);

-- A user can only hold one *active-lineage* membership per school at a time
-- (re-inviting after a soft-deleted membership is fine — the partial index
-- only guards the live rows).
create unique index memberships_school_user_active_uidx
    on public.memberships (school_id, user_id)
    where deleted_at is null;

create index memberships_school_id_idx on public.memberships (school_id);
create index memberships_user_id_idx on public.memberships (user_id);

alter table public.memberships enable row level security;
alter table public.memberships force row level security;

-- ---------------------------------------------------------------------------
-- students
-- ---------------------------------------------------------------------------
create table public.students (
    id                  uuid primary key default gen_random_uuid(),
    school_id           uuid not null references public.schools (id) on delete cascade,
    external_id         text,
    source_system       text,
    first_name          text not null,
    last_name           text not null,
    preferred_name      text,
    dob                 date,
    gender              text,
    enrollment_status   text not null check (enrollment_status in ('applicant', 'enrolled', 'withdrawn', 'alumnus')),
    admission_date      date,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    deleted_at          timestamptz,
    -- Required so other tables can hold a composite FK of (student_id, school_id)
    -- that binds a child row to the SAME school as its parent — see file header.
    constraint students_id_school_uq unique (id, school_id)
);

-- A given source system's external id must map to at most one live student
-- per school (used by the migration agent to avoid duplicate imports).
create unique index students_school_source_external_uidx
    on public.students (school_id, source_system, external_id)
    where external_id is not null and deleted_at is null;

create index students_school_id_idx on public.students (school_id);

alter table public.students enable row level security;
alter table public.students force row level security;

-- ---------------------------------------------------------------------------
-- guardians
-- ---------------------------------------------------------------------------
create table public.guardians (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    user_id         uuid references auth.users (id) on delete set null,
    first_name      text not null,
    last_name       text not null,
    email           text,
    phone           text,
    external_id     text,
    source_system   text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    deleted_at      timestamptz,
    constraint guardians_id_school_uq unique (id, school_id)
);

create index guardians_school_id_idx on public.guardians (school_id);
create index guardians_user_id_idx on public.guardians (user_id);

alter table public.guardians enable row level security;
alter table public.guardians force row level security;

-- ---------------------------------------------------------------------------
-- student_guardians — who is a guardian of which student, and how (custody,
-- contact priority). This is the join the "guardian can only see their own
-- child" rule hangs off, so its own write access is staff-only, no exceptions
-- (a guardian must never be able to add themselves to a different family).
-- ---------------------------------------------------------------------------
create table public.student_guardians (
    id                uuid primary key default gen_random_uuid(),
    school_id         uuid not null references public.schools (id) on delete cascade,
    student_id        uuid not null,
    guardian_id       uuid not null,
    relationship      text,
    is_primary        boolean not null default false,
    has_custody       boolean,
    contact_priority  int,
    created_at        timestamptz not null default now(),
    deleted_at        timestamptz,
    -- Composite FKs: the student and the guardian must belong to the SAME
    -- school as this link row. Without this, a bug (or a compromised
    -- service_role script) could link Student in School A to Guardian in
    -- School B and RLS would never catch it, because RLS filters ROWS, not
    -- the correctness of the ids stored inside them.
    constraint student_guardians_student_school_fk
        foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
    constraint student_guardians_guardian_school_fk
        foreign key (guardian_id, school_id) references public.guardians (id, school_id) on delete cascade
);

create unique index student_guardians_student_guardian_active_uidx
    on public.student_guardians (student_id, guardian_id)
    where deleted_at is null;

create index student_guardians_school_id_idx on public.student_guardians (school_id);
create index student_guardians_student_id_idx on public.student_guardians (student_id);
create index student_guardians_guardian_id_idx on public.student_guardians (guardian_id);

alter table public.student_guardians enable row level security;
alter table public.student_guardians force row level security;

-- ---------------------------------------------------------------------------
-- staff
-- ---------------------------------------------------------------------------
create table public.staff (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    user_id         uuid references auth.users (id) on delete set null,
    first_name      text not null,
    last_name       text not null,
    email           text,
    job_title       text,
    department      text,
    external_id     text,
    source_system   text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    deleted_at      timestamptz,
    constraint staff_id_school_uq unique (id, school_id)
);

create index staff_school_id_idx on public.staff (school_id);
create index staff_user_id_idx on public.staff (user_id);

alter table public.staff enable row level security;
alter table public.staff force row level security;

-- ---------------------------------------------------------------------------
-- classes
-- ---------------------------------------------------------------------------
create table public.classes (
    id                  uuid primary key default gen_random_uuid(),
    school_id           uuid not null references public.schools (id) on delete cascade,
    name                text not null,
    subject             text,
    academic_year       text,
    grade_level         text,
    homeroom_staff_id   uuid,
    external_id         text,
    source_system       text,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    deleted_at          timestamptz,
    constraint classes_id_school_uq unique (id, school_id),
    -- Composite FK to staff, binding tenant. homeroom_staff_id is nullable
    -- (not every class has a homeroom teacher yet); Postgres composite FKs
    -- default to MATCH SIMPLE, which only enforces the constraint when NONE
    -- of the referencing columns are null — so a null homeroom_staff_id is
    -- always valid, and a non-null one must point at a staff row in this
    -- SAME school. That is what "nullable-safe" means here.
    constraint classes_homeroom_staff_school_fk
        foreign key (homeroom_staff_id, school_id) references public.staff (id, school_id) on delete set null
);

create index classes_school_id_idx on public.classes (school_id);
create index classes_homeroom_staff_id_idx on public.classes (homeroom_staff_id);

alter table public.classes enable row level security;
alter table public.classes force row level security;

-- ---------------------------------------------------------------------------
-- enrolments — which student is in which class, and for how long.
-- ---------------------------------------------------------------------------
create table public.enrolments (
    id          uuid primary key default gen_random_uuid(),
    school_id   uuid not null references public.schools (id) on delete cascade,
    student_id  uuid not null,
    class_id    uuid not null,
    start_date  date,
    end_date    date,
    created_at  timestamptz not null default now(),
    deleted_at  timestamptz,
    constraint enrolments_student_school_fk
        foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
    constraint enrolments_class_school_fk
        foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade
);

-- A student can only be in the same class once at a time (end_date null means
-- "still enrolled"); re-enrolling after a withdrawal starts a new row.
create unique index enrolments_student_class_open_uidx
    on public.enrolments (student_id, class_id)
    where deleted_at is null and end_date is null;

create index enrolments_school_id_idx on public.enrolments (school_id);
create index enrolments_student_id_idx on public.enrolments (student_id);
create index enrolments_class_id_idx on public.enrolments (class_id);

alter table public.enrolments enable row level security;
alter table public.enrolments force row level security;

-- ---------------------------------------------------------------------------
-- invites — the ONLY legitimate way a new user is attached to an EXISTING
-- school. See 20260718120100_auth_membership_bootstrap.sql: the sign-up
-- trigger never trusts a school_id or role supplied by the client; it only
-- trusts a token it looks up in this table.
-- ---------------------------------------------------------------------------
create table public.invites (
    id            uuid primary key default gen_random_uuid(),
    school_id     uuid not null references public.schools (id) on delete cascade,
    email         text not null,
    role          text not null check (role in ('owner', 'admin', 'staff', 'guardian')),
    token         text not null unique,
    expires_at    timestamptz not null,
    accepted_at   timestamptz,
    invited_by    uuid references auth.users (id) on delete set null,
    created_at    timestamptz not null default now()
);

create index invites_school_id_idx on public.invites (school_id);
create index invites_email_idx on public.invites (email);

alter table public.invites enable row level security;
alter table public.invites force row level security;


-- =============================================================================
-- AREA 2 — THE AUDIT LOG (append-only, monthly partitioned)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- audit_events — every change to a record, made by a human, the AI, or the
-- system. This table is partitioned by month from day one, because an
-- append-only log of every change across every school grows forever, and a
-- single unpartitioned table that size eventually makes every index bloated
-- and every backup slow. Partitioning now (while it's cheap and mechanical)
-- avoids a painful migration later once the table has real volume in it.
--
-- The primary key must include the partition key (occurred_at) — that is a
-- Postgres requirement for range-partitioned tables, not a design choice.
--
-- school_id is nullable ONLY for system events that happen before any school
-- exists (e.g. platform-level jobs). It must never be null for an event tied
-- to a school's data — the RLS policy in migration 120300 depends on that.
-- There is no deleted_at column: audit rows are never deleted, soft or hard.
-- See migration 20260718120400_audit_append_only.sql for the enforcement.
-- ---------------------------------------------------------------------------
create table public.audit_events (
    id              bigint generated always as identity,
    school_id       uuid references public.schools (id),
    actor_type      text not null check (actor_type in ('human', 'ai', 'system')),
    actor_user_id   uuid references auth.users (id) on delete set null,
    actor_label     text,
    action          text not null,
    entity_table    text not null,
    entity_id       text not null,
    before          jsonb,
    after           jsonb,
    request_id      uuid,
    occurred_at     timestamptz not null default now(),
    primary key (id, occurred_at)
) partition by range (occurred_at);

comment on table public.audit_events is
    'Append-only change log, monthly range-partitioned on occurred_at. '
    'New partitions must be created by an operator every month — see the '
    'comment block in 20260718120400_audit_append_only.sql. There is '
    'deliberately no default/catch-all partition: an insert for a month with '
    'no partition FAILS LOUDLY, so we find out immediately that ops has '
    'fallen behind, rather than silently losing or mis-filing an audit row.';

-- Partitions pre-provisioned from launch through mid-2027 (2026-07 through
-- 2027-06 inclusive; the upper bound of the last one is exclusive,
-- 2027-07-01) — comfortably past the January 2027 launch target, so the
-- school-record spine has somewhere to write audit rows for its first six
-- months live without an operator needing to touch this table on day one.
create table public.audit_events_2026_07 partition of public.audit_events
    for values from ('2026-07-01') to ('2026-08-01');
create table public.audit_events_2026_08 partition of public.audit_events
    for values from ('2026-08-01') to ('2026-09-01');
create table public.audit_events_2026_09 partition of public.audit_events
    for values from ('2026-09-01') to ('2026-10-01');
create table public.audit_events_2026_10 partition of public.audit_events
    for values from ('2026-10-01') to ('2026-11-01');
create table public.audit_events_2026_11 partition of public.audit_events
    for values from ('2026-11-01') to ('2026-12-01');
create table public.audit_events_2026_12 partition of public.audit_events
    for values from ('2026-12-01') to ('2027-01-01');
create table public.audit_events_2027_01 partition of public.audit_events
    for values from ('2027-01-01') to ('2027-02-01');
create table public.audit_events_2027_02 partition of public.audit_events
    for values from ('2027-02-01') to ('2027-03-01');
create table public.audit_events_2027_03 partition of public.audit_events
    for values from ('2027-03-01') to ('2027-04-01');
create table public.audit_events_2027_04 partition of public.audit_events
    for values from ('2027-04-01') to ('2027-05-01');
create table public.audit_events_2027_05 partition of public.audit_events
    for values from ('2027-05-01') to ('2027-06-01');
create table public.audit_events_2027_06 partition of public.audit_events
    for values from ('2027-06-01') to ('2027-07-01');

create index audit_events_school_id_idx on public.audit_events (school_id);
create index audit_events_actor_user_id_idx on public.audit_events (actor_user_id);
create index audit_events_entity_idx on public.audit_events (entity_table, entity_id);

-- Enabling RLS on the PARENT of a partitioned table is sufficient for every
-- query that goes through the parent's name (`audit_events`) — Postgres
-- applies the parent's policies to every partition a query touches. That
-- covers the normal path (the app always queries `audit_events`, never a
-- monthly partition by name).
alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

-- Belt and suspenders, same spirit as the append-only trigger in migration
-- 20260718120400: we also enable + force RLS on EACH partition directly.
-- Reason: a partition is a real, physical table with its own pg_class row,
-- and PostgREST/Supabase's API can only be trusted to hide partitions from
-- the API by convention, not by a guarantee we control here. If anything
-- were ever able to query `audit_events_2026_07` BY NAME instead of through
-- the parent, we want that access to fail closed (deny-all, because no
-- policies are defined on the partitions themselves) rather than fail open
-- because RLS was simply never turned on for that specific relation.
alter table public.audit_events_2026_07 enable row level security;
alter table public.audit_events_2026_07 force row level security;
alter table public.audit_events_2026_08 enable row level security;
alter table public.audit_events_2026_08 force row level security;
alter table public.audit_events_2026_09 enable row level security;
alter table public.audit_events_2026_09 force row level security;
alter table public.audit_events_2026_10 enable row level security;
alter table public.audit_events_2026_10 force row level security;
alter table public.audit_events_2026_11 enable row level security;
alter table public.audit_events_2026_11 force row level security;
alter table public.audit_events_2026_12 enable row level security;
alter table public.audit_events_2026_12 force row level security;
alter table public.audit_events_2027_01 enable row level security;
alter table public.audit_events_2027_01 force row level security;
alter table public.audit_events_2027_02 enable row level security;
alter table public.audit_events_2027_02 force row level security;
alter table public.audit_events_2027_03 enable row level security;
alter table public.audit_events_2027_03 force row level security;
alter table public.audit_events_2027_04 enable row level security;
alter table public.audit_events_2027_04 force row level security;
alter table public.audit_events_2027_05 enable row level security;
alter table public.audit_events_2027_05 force row level security;
alter table public.audit_events_2027_06 enable row level security;
alter table public.audit_events_2027_06 force row level security;


-- =============================================================================
-- AREA 3 — AI (prompts, generation log, generated content)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- prompts — every prompt the AI gateway uses lives here, versioned, not
-- hardcoded in application code. A row with school_id = NULL is a global,
-- platform-wide prompt (e.g. the default report-comment template); a row
-- with school_id set is that one school's override (their own house style).
-- ---------------------------------------------------------------------------
create table public.prompts (
    id              uuid primary key default gen_random_uuid(),
    key             text not null,
    version         int not null,
    template        text not null,
    model_default   text,
    params          jsonb,
    school_id       uuid references public.schools (id) on delete cascade,
    is_active       boolean not null default true,
    created_at      timestamptz not null default now(),
    created_by      uuid references auth.users (id) on delete set null
);

-- Two separate partial unique indexes because "unique per key+version" means
-- something different for a global prompt (no school_id) than for a school's
-- override (school_id present) — a single index across all three columns
-- would let every school collide on the same (key, version, NULL) triple.
create unique index prompts_key_version_global_uidx
    on public.prompts (key, version)
    where school_id is null;

create unique index prompts_key_version_school_uidx
    on public.prompts (key, version, school_id)
    where school_id is not null;

create index prompts_school_id_idx on public.prompts (school_id);
create index prompts_key_idx on public.prompts (key);

alter table public.prompts enable row level security;
alter table public.prompts force row level security;

-- ---------------------------------------------------------------------------
-- ai_generations — the log of every single call to the AI gateway. This is
-- the table non-negotiable #4 in CLAUDE.md refers to: input, output, model,
-- tokens, cost, latency, and whether a human corrected the result. Nothing
-- calls an AI SDK directly anywhere else in the codebase; everything that
-- happens through ai.run() lands a row here.
-- ---------------------------------------------------------------------------
create table public.ai_generations (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    prompt_id       uuid references public.prompts (id) on delete set null,
    prompt_version  int,
    task            text not null,
    model           text not null,
    input           jsonb,
    output          jsonb,
    input_tokens    int,
    output_tokens   int,
    cost_usd        numeric(10, 6),
    latency_ms      int,
    status          text not null check (status in ('ok', 'error', 'timeout')),
    human_corrected boolean not null default false,
    created_at      timestamptz not null default now(),
    -- Required so ai_content can hold a composite FK of (ai_generation_id,
    -- school_id) that binds a generation-log row to the SAME school as the
    -- ai_content row that cites it — see file header.
    constraint ai_generations_id_school_uq unique (id, school_id)
);

create index ai_generations_school_id_idx on public.ai_generations (school_id);
create index ai_generations_prompt_id_idx on public.ai_generations (prompt_id);

alter table public.ai_generations enable row level security;
alter table public.ai_generations force row level security;

-- ---------------------------------------------------------------------------
-- ai_content — actual AI-generated content about a student or a class (a
-- report comment, a draft parent message, etc). This is where the
-- teacher-in-the-loop rule (non-negotiable #2) is enforced: every row starts
-- as a 'draft' and can only reach a parent once a human has approved it.
--
-- The status/authored_by CHECKs below only validate a SINGLE row in
-- isolation — they cannot see whether a row LEGALLY got from 'draft' to
-- 'approved'. That history-aware enforcement (the actual state machine) is a
-- TRIGGER in 20260718120500_ai_content_state_machine.sql, deliberately not a
-- CHECK constraint, because a CHECK constraint can be satisfied by a single
-- INSERT that fabricates an already-approved row — a trigger sees the
-- transition, a CHECK never does.
-- ---------------------------------------------------------------------------
create table public.ai_content (
    id                  uuid primary key default gen_random_uuid(),
    school_id           uuid not null references public.schools (id) on delete cascade,
    content_type        text not null,
    subject_student_id  uuid,
    class_id            uuid,
    body                jsonb not null,
    status              text not null default 'draft' check (status in ('draft', 'approved', 'published', 'rejected')),
    authored_by         text not null default 'ai' check (authored_by in ('ai', 'human')),
    ai_generation_id    uuid,
    prompt_id           uuid references public.prompts (id) on delete set null,
    model               text,
    edited_body         jsonb,
    approved_by         uuid references auth.users (id) on delete set null,
    approved_at         timestamptz,
    published_at        timestamptz,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    deleted_at          timestamptz,
    -- Same-row consistency only (both set or both null) — NOT the
    -- history-dependent "approved implies came from draft" rule; see the
    -- trigger note above.
    constraint ai_content_approved_both_or_neither
        check ((approved_by is null) = (approved_at is null)),
    -- Composite FKs, nullable-safe (MATCH SIMPLE) the same way as
    -- classes.homeroom_staff_id above: not every piece of AI content is
    -- about one specific student (e.g. a whole-class message), or tied to a
    -- class, or backed by a logged AI generation (a human-authored row may
    -- have none) — but when subject_student_id/class_id/ai_generation_id IS
    -- set, the row it points at must belong to this SAME school.
    constraint ai_content_subject_student_school_fk
        foreign key (subject_student_id, school_id) references public.students (id, school_id) on delete cascade,
    constraint ai_content_class_school_fk
        foreign key (class_id, school_id) references public.classes (id, school_id) on delete set null,
    constraint ai_content_ai_generation_school_fk
        foreign key (ai_generation_id, school_id) references public.ai_generations (id, school_id) on delete set null
);

create index ai_content_school_id_idx on public.ai_content (school_id);
create index ai_content_subject_student_id_idx on public.ai_content (subject_student_id);
create index ai_content_class_id_idx on public.ai_content (class_id);
create index ai_content_ai_generation_id_idx on public.ai_content (ai_generation_id);
create index ai_content_prompt_id_idx on public.ai_content (prompt_id);

alter table public.ai_content enable row level security;
alter table public.ai_content force row level security;


-- =============================================================================
-- AREA 4 — INGESTION / MIGRATION (used by the migration agent)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- import_batches — one row per file/run of the migration agent.
-- ---------------------------------------------------------------------------
create table public.import_batches (
    id            uuid primary key default gen_random_uuid(),
    school_id     uuid not null references public.schools (id) on delete cascade,
    source_system text not null,
    status        text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
    file_ref      text,
    row_count     int,
    error_count   int,
    created_by    uuid references auth.users (id) on delete set null,
    created_at    timestamptz not null default now(),
    completed_at  timestamptz,
    -- Required so import_rows can hold a composite FK of (batch_id,
    -- school_id) that binds a row to the SAME school as the batch it was
    -- imported in — see file header.
    constraint import_batches_id_school_uq unique (id, school_id)
);

create index import_batches_school_id_idx on public.import_batches (school_id);

alter table public.import_batches enable row level security;
alter table public.import_batches force row level security;

-- ---------------------------------------------------------------------------
-- import_rows — one row per source row in a batch. A bad row is quarantined
-- here (status = 'quarantined') rather than being forced into the spine —
-- this is what stops a malformed CSV row from corrupting a student record.
-- ---------------------------------------------------------------------------
create table public.import_rows (
    id                  uuid primary key default gen_random_uuid(),
    school_id           uuid not null references public.schools (id) on delete cascade,
    batch_id            uuid not null,
    source_row_number   int,
    raw                 jsonb not null,
    target_table        text,
    mapped              jsonb,
    status              text not null default 'pending' check (status in ('pending', 'mapped', 'quarantined', 'committed')),
    confidence          numeric(4, 3),
    error               text,
    committed_entity_id uuid,
    created_at          timestamptz not null default now(),
    -- Composite FK, same pattern as elsewhere in this file: batch_id is
    -- NOT NULL (every import row belongs to exactly one batch), so this is
    -- always enforced — the row's batch must belong to this SAME school.
    constraint import_rows_batch_school_fk
        foreign key (batch_id, school_id) references public.import_batches (id, school_id) on delete cascade
);

create index import_rows_school_id_idx on public.import_rows (school_id);
create index import_rows_batch_id_idx on public.import_rows (batch_id);

alter table public.import_rows enable row level security;
alter table public.import_rows force row level security;

-- ---------------------------------------------------------------------------
-- external_id_map — remembers "source system X's id Y is our student Z", so
-- re-running an import is idempotent instead of creating duplicates. No
-- deleted_at: a mapping row is either correct or superseded by a new import,
-- not something we soft-delete.
-- ---------------------------------------------------------------------------
create table public.external_id_map (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    entity_table    text not null,
    entity_id       uuid not null,
    source_system   text not null,
    external_id     text not null,
    created_at      timestamptz not null default now()
);

create unique index external_id_map_school_source_table_external_uidx
    on public.external_id_map (school_id, source_system, entity_table, external_id);

create index external_id_map_school_id_idx on public.external_id_map (school_id);
create index external_id_map_entity_idx on public.external_id_map (entity_table, entity_id);

alter table public.external_id_map enable row level security;
alter table public.external_id_map force row level security;


-- =============================================================================
-- AREA 5 — EXPLICIT TABLE-LEVEL GRANTS
-- =============================================================================
--
-- Every table above already has RLS ENABLED AND FORCED, so on its own that
-- already denies all access to everyone until a policy opens a door
-- (migration 20260718120300_rls_policies.sql). But RLS and GRANTs are two
-- separate, independent layers in Postgres: a role needs a table-level
-- privilege (e.g. SELECT) to even ATTEMPT a query in the first place — RLS
-- then filters which ROWS that attempt can see/touch. Get the grants wrong
-- and either (a) `authenticated` has no privilege at all, so every policy
-- we just wrote is unreachable dead code and the whole app 403s, or (b)
-- `anon` ends up with a table privilege it should never have, so an
-- unauthenticated request can attempt a query that RLS then has to be
-- perfectly correct to block — a second, unnecessary chance to get it wrong.
--
-- We do not rely on Supabase's own bootstrap default privileges
-- (`alter default privileges in schema public grant ... to anon,
-- authenticated, service_role`, which a fresh Supabase project sets up for
-- itself outside of our migrations) to get this right. That default is not
-- something this repository controls or can see reviewed in a migration
-- diff, and depending on exactly when/how a given project was provisioned,
-- it is the kind of assumption that holds in a hand-rolled local test
-- harness and silently fails to hold — or holds differently — against a
-- real Supabase project. So we set every grant explicitly and
-- unconditionally here, in the same migration that creates the tables,
-- rather than assuming a platform default:
--
--   - REVOKE all table privileges from `anon`. No table in this schema is
--     ever meant to be reachable by an unauthenticated request — every
--     policy in 20260718120300_rls_policies.sql is `to authenticated`
--     only, on purpose (see that file's header comment). Revoking here
--     means that stays true even if `anon` had picked up a table grant from
--     somewhere else — it has nothing to filter with RLS in the first
--     place.
--   - GRANT select/insert/update/delete on every table to `authenticated`,
--     explicitly. This is what gives our RLS policies something to filter:
--     `authenticated` can now ATTEMPT any of these four operations on any
--     table, and the specific policy (or its absence, e.g. audit_events has
--     no insert policy at all) decides row-by-row what actually succeeds.
--   - GRANT usage on the schema itself to both `anon` and `authenticated` —
--     required just to resolve `public.<table>` at all; it grants no access
--     to any table's contents on its own.
--
-- This runs on EVERY table currently in `public.*` at the point this
-- statement executes — i.e. every table created above in this same
-- migration. Any table added in a LATER migration must either re-run this
-- pattern for itself or rely on this having already run; the coverage check
-- in 20260718120600_rls_coverage_test.sql checks RLS coverage (enabled +
-- forced + no wide-open policy + anon has no table grants) on every table
-- in `public` at deploy time regardless of which migration created it, so a
-- future table that skips this would be caught there.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on schema public to anon, authenticated;
