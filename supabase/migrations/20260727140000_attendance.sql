-- Attendance — attendance_registers (header, one per class per day) +
-- attendance_marks (one per enrolled student per register), mirroring
-- Gradebook's assignment(header)/submission(row) shape (design spec §0
-- Finding 3, `resilient-gliding-liskov-agent-ad9f14df79675ab1e.md`).
--
-- Per ADR-010's addendum, attendance stores NO term_id anywhere: a
-- register's date is the fact, term derives from it losslessly at read
-- time via `terms` (school-scoped, `date BETWEEN starts_on AND ends_on`).
--
-- Both tables get RLS ENABLED AND FORCED, explicit grants, and their
-- policies in THIS SAME migration — never a follow-up (RLS rule #1).
--
-- ⚑ JUDGMENT calls from the approved build plan are called out inline with
-- the same marker, so a future reader can find them without re-reading the
-- whole plan.

-- =============================================================================
-- attendance_registers — one row per class per day. The header a teacher
-- acts on and attests to (submitted_by/submitted_at, exactly parallel to
-- ai_content.approved_by) — never frozen; re-opening an already-submitted
-- register lands on the same screen for amendment (design spec §1).
-- =============================================================================
create table public.attendance_registers (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    class_id        uuid not null,
    date            date not null,
    status          text not null default 'draft'
                        check (status in ('draft', 'submitted')),
    -- ⚑ JUDGMENT: composite FK to staff(id, school_id), NOT auth.users(id).
    -- The design spec's own Finding 3 says "submitted_by" without naming a
    -- target; I'm following Gradebook's just-shipped precedent
    -- (assignments.created_by / submissions.graded_by -> staff), not
    -- ai_content.approved_by's older auth.users(id) convention, for
    -- consistency with the peer feature built one commit before this one.
    -- Nullable for the same reason resolveCurrentStaffId can return null (an
    -- owner/admin with no HR `staff` row must still be able to submit).
    submitted_by    uuid,
    submitted_at    timestamptz,
    -- Provenance (RLS standing rule #3 — "first-class from the start, not
    -- bolted on"): was this register's SUBMIT action itself approved via the
    -- AI assistant's "submit" proposal, or a manual tap? Beyond the design
    -- spec's literal Finding-3 column list, same kind of addition Gradebook
    -- made for `external_id` — flagged in the build plan, not silently added.
    submitted_via   text not null default 'manual'
                        check (submitted_via in ('manual', 'ai_assisted')),
    ai_generation_id uuid,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    deleted_at      timestamptz,
    constraint attendance_registers_id_school_uq unique (id, school_id),
    constraint attendance_registers_class_school_fk
        foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
    constraint attendance_registers_submitted_by_school_fk
        foreign key (submitted_by, school_id) references public.staff (id, school_id) on delete set null,
    constraint attendance_registers_ai_generation_school_fk
        foreign key (ai_generation_id, school_id) references public.ai_generations (id, school_id) on delete set null,
    -- Same-row coherence: 'submitted' status implies both attestation fields
    -- are set, and vice versa (mirrors ai_content_approved_both_or_neither).
    -- There is no "unsubmit" action in this design (§1: the register is
    -- never frozen, but it never reverts to 'draft' once submitted either —
    -- a later change is an AMENDMENT, tracked in attendance_register_
    -- amendments below, not a status flip back).
    constraint attendance_registers_submitted_coherence
        check ((status = 'submitted') = (submitted_by is not null and submitted_at is not null))
);

-- A class has at most one live register per day — re-submitting the same
-- day upserts this same row rather than accumulating duplicates.
create unique index attendance_registers_class_date_active_uidx
    on public.attendance_registers (class_id, date)
    where deleted_at is null;

create index attendance_registers_school_id_idx on public.attendance_registers (school_id);
create index attendance_registers_class_id_idx on public.attendance_registers (class_id);
create index attendance_registers_date_idx on public.attendance_registers (date);

alter table public.attendance_registers enable row level security;
alter table public.attendance_registers force row level security;


-- =============================================================================
-- attendance_marks — one row per enrolled student per register. The single
-- grade-bearing-equivalent table Screen 3/4's history and the report
-- generator's "present 94% this term" evidence both read.
-- =============================================================================
create table public.attendance_marks (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    register_id     uuid not null,
    student_id      uuid not null,
    status          text not null
                        check (status in ('present', 'late', 'absent', 'excused')),
    -- The reason on an excused absence (design spec §3 Screen 2: "Reason —
    -- optional"). Nullable, free text — a controlled reason-code list is a
    -- later refinement, same posture as Gradebook's symbolic-grade flag.
    note            text,
    -- Provenance (RLS standing rule #3), same reasoning as
    -- attendance_registers.submitted_via above, but per-STUDENT: the AI
    -- assistant's "mark" proposal writes exactly one student's status, so
    -- the provenance belongs on the mark row, not (only) the register.
    set_via         text not null default 'manual'
                        check (set_via in ('manual', 'ai_assisted')),
    ai_generation_id uuid,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    deleted_at      timestamptz,
    constraint attendance_marks_register_school_fk
        foreign key (register_id, school_id) references public.attendance_registers (id, school_id) on delete cascade,
    constraint attendance_marks_student_school_fk
        foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade,
    constraint attendance_marks_ai_generation_school_fk
        foreign key (ai_generation_id, school_id) references public.ai_generations (id, school_id) on delete set null
);

-- One live mark per (register, student) — re-saving upserts this same row
-- rather than accumulating duplicate marks for the same child on the same
-- day (mirrors submissions_assignment_student_active_uidx).
create unique index attendance_marks_register_student_active_uidx
    on public.attendance_marks (register_id, student_id)
    where deleted_at is null;

create index attendance_marks_school_id_idx on public.attendance_marks (school_id);
create index attendance_marks_register_id_idx on public.attendance_marks (register_id);
create index attendance_marks_student_id_idx on public.attendance_marks (student_id);

alter table public.attendance_marks enable row level security;
alter table public.attendance_marks force row level security;


-- =============================================================================
-- attendance_register_amendments — real before/after diff history for a
-- register that changes AFTER its original submission (design spec §1: "the
-- change is audited... and an audit_events row").
--
-- ⚑ JUDGMENT — this is deliberately NOT a write into `audit_events`. Reading
-- 20260718120300_rls_policies.sql and 20260718120400_audit_append_only.sql
-- directly: `audit_events` has NO insert policy for `authenticated` at all,
-- and its one write path, `log_event()`, has EXECUTE revoked from
-- `authenticated` and granted only to `service_role` — deliberately, after
-- an earlier version of this exact policy let any staff member forge an
-- audit row. A user-facing register-amend Server Action running as the
-- caller's own session cannot reach that function without routing through
-- service_role, which non-negotiable RLS rule #2 forbids on a user-facing
-- query path. Reopening log_event()'s grant would reintroduce the forgery
-- risk it was closed against. So this is a NEW, ordinary, normally-RLS'd,
-- staff-writable table — same shape as every other table in this schema —
-- entirely separate from the locked-down audit_events machinery, which this
-- migration does not touch.
--
-- One row per amendment (a write that lands on an ALREADY-submitted
-- register), holding a full snapshot of the register's marks before and
-- after — not a last-writer-wins pointer. `attendance_registers.
-- submitted_by`/`submitted_at` stay fixed at the ORIGINAL submission; this
-- table is where "who touched it since, and what changed" actually lives.
-- =============================================================================
create table public.attendance_register_amendments (
    id              uuid primary key default gen_random_uuid(),
    school_id       uuid not null references public.schools (id) on delete cascade,
    register_id     uuid not null,
    -- Nullable for the same reason attendance_registers.submitted_by is —
    -- an owner/admin with no HR `staff` row must still be able to amend.
    amended_by      uuid,
    amended_at      timestamptz not null default now(),
    -- Each snapshot is a JSON array of {student_id, status, note} — the
    -- register's marks immediately before / immediately after this write.
    -- `not null` (unlike audit_events.before/after, which are genuinely
    -- optional for e.g. a create event): an amendment ALWAYS has both sides
    -- by definition — it only exists because something changed.
    before          jsonb not null,
    after           jsonb not null,
    created_at      timestamptz not null default now(),
    constraint attendance_register_amendments_register_school_fk
        foreign key (register_id, school_id) references public.attendance_registers (id, school_id) on delete cascade,
    constraint attendance_register_amendments_amended_by_school_fk
        foreign key (amended_by, school_id) references public.staff (id, school_id) on delete set null
);

create index attendance_register_amendments_school_id_idx on public.attendance_register_amendments (school_id);
create index attendance_register_amendments_register_id_idx on public.attendance_register_amendments (register_id);

alter table public.attendance_register_amendments enable row level security;
alter table public.attendance_register_amendments force row level security;


-- =============================================================================
-- Explicit grants — matching every other table in this schema (initial
-- migration's "AREA 5"). No DELETE grant on any of the three tables:
-- soft-delete only, decided up front here rather than as a Gradebook-style
-- follow-up fix (Gradebook's own staff-reviewer pass had to retrofit this
-- onto `terms` after the fact — doing it correctly from the start this
-- time). attendance_register_amendments additionally gets no UPDATE grant
-- either — it is a call log and should never be mutated, enforced here only
-- by convention/omission of a policy (the SAME lighter pattern
-- ai_generations already uses, per its own comment in
-- 20260718120300_rls_policies.sql), not the heavier trigger/revoke
-- machinery reserved for the one flagship audit_events table.
-- =============================================================================
grant select, insert, update on public.attendance_registers, public.attendance_marks to authenticated;
grant select, insert on public.attendance_register_amendments to authenticated;
revoke all on public.attendance_registers, public.attendance_marks, public.attendance_register_amendments from anon;


-- =============================================================================
-- RLS policies
-- =============================================================================
-- Same accepted v1.00 gap as Gradebook/ADR-009: is_school_staff (ANY staff
-- at the school), not "only this class's teacher" — no teacher <-> class
-- teaching-assignment table exists yet. Not solved here.
create policy "attendance_registers: staff can read"
on public.attendance_registers
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "attendance_registers: staff can insert"
on public.attendance_registers
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "attendance_registers: staff can update"
on public.attendance_registers
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "attendance_marks: staff can read"
on public.attendance_marks
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "attendance_marks: staff can insert"
on public.attendance_marks
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "attendance_marks: staff can update"
on public.attendance_marks
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

-- attendance_register_amendments: read + insert only, no update/delete
-- policy at all (deny by default, RLS forced) — append-only by convention.
create policy "attendance_register_amendments: staff can read"
on public.attendance_register_amendments
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "attendance_register_amendments: staff can insert"
on public.attendance_register_amendments
for insert
to authenticated
with check (public.is_school_staff(school_id));


-- =============================================================================
-- The "Ask Escolent" attendance assistant — a new AI-gateway task
-- (lib/ai/tasks.ts: 'attendance.assistant'), global (school_id IS NULL),
-- version 1. Same seeding pattern as report_card.comment/parent_message.draft
-- (20260718120700_seed_prompts.sql).
--
-- What makes this task genuinely different from every existing one: the
-- model NEVER decides which real student a write applies to, and NEVER
-- answers a data question itself. It only classifies intent and echoes back
-- what it heard (student_name_raw) or which of two supported query shapes
-- was asked (query_type) — deterministic, unit-tested backend code
-- (web/lib/attendance/assistant.ts) does the actual roster-matching and the
-- actual data lookup. This is the ADR-011 hardening requirement: matching
-- happens against the REAL roster with real code, never a model's own
-- judgment call about which child was meant.
--
-- model_default 'claude-haiku' (resolves to claude-haiku-4-5): this is a
-- short classification task, not authored prose — Haiku is comfortably
-- sufficient. params.max_words is small (60) since the only legal output is
-- one compact JSON object; keeps the gateway's maxTokens heuristic tight,
-- which matters for cost discipline on a task meant to be called often.
insert into public.prompts (key, version, template, model_default, params, school_id, is_active)
values
    (
        'attendance.assistant',
        1,
        $prompt$You are Escolent's attendance assistant for {{class_name}}, on {{today}}. A staff member asked: "{{query}}"

Here is the class roster (a JSON array of {id, name} — id values are opaque identifiers; use them only to know who exists, never invent a new one):
{{roster_json}}

Reply with ONLY one JSON object and nothing else — no prose, no markdown code fences — matching exactly one of these four shapes:

A question about attendance that has already happened:
{"kind":"query","query_type":"absent_on_date","date":"<a date the school would understand, e.g. an ISO date, or a relative word like 'yesterday'/'today'>"}
or
{"kind":"query","query_type":"most_missed_this_term"}
or, if the question does not clearly match either of those:
{"kind":"query","query_type":"unsupported"}

A request to mark ONE student's status for today:
{"kind":"mark","student_name_raw":"<the name or name fragment exactly as the staff member said it, verbatim>","status":"present" or "late" or "absent" or "excused"}

A request to submit today's register as currently marked:
{"kind":"submit"}

Anything else, or anything you are not confident about:
{"kind":"unclear"}

Rules: never invent a student name that has no basis in what the staff member actually said. Never decide WHICH real student a name refers to yourself — always echo back exactly what they said in student_name_raw and let the system match it against the real roster. Never answer a query with a specific number or name yourself — only classify which supported query_type it is; the system computes the real answer separately, from real records. If you are not sure what was meant, reply {"kind":"unclear"} rather than guessing.$prompt$,
        'claude-haiku',
        jsonb_build_object('max_words', 60),
        null,
        true
    )
on conflict (key, version) where school_id is null do nothing;


-- Re-run the structural RLS coverage check now that three new tables exist,
-- same as every other migration that adds one — fails loudly at deploy time
-- if anything regressed, rather than shipping a false sense of safety.
select public.check_rls_coverage();
