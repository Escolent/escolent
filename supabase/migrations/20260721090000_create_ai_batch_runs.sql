-- ai_batch_runs — the concrete, RLS-verified anchor for tenant scope on the
-- AI gateway's headless batch path (Phase 1 AI gateway design,
-- read-claude-md-and-confirm-shimmying-meteor.md, Part B / C4).
--
-- The gateway's synchronous path (one-off report-card comment, parent
-- message draft) runs as `authenticated`, using the calling staff member's
-- own session — RLS on ai_generations/ai_content enforces tenant scope
-- directly, the same way as every other table in this schema.
--
-- The overnight batch path (1,400 report cards in one Cloud Run job) cannot
-- do that: there is no signed-in session for a cron job, so there is no
-- auth.uid() for RLS to check against at execution time. Running that whole
-- path as service_role is correct (it is the literal "background job" case
-- rls-policy-pattern's standing rule carves out) — but service_role bypasses
-- RLS entirely, so *something* has to be the one place tenant scope was
-- actually verified against a real identity, or the whole batch path is an
-- app-level "trust me" from end to end.
--
-- This table is that one place. A staff member's own authenticated Server
-- Action inserts exactly one row here to schedule a run — this INSERT's
-- WITH CHECK is the sole moment in the entire batch path where Postgres
-- checks a real, JWT-derived identity against a real membership. Every
-- later service_role step (submit, poll, ingest) reads school_id back off
-- THIS row, by primary key (id / batch_id) — never from a schoolId
-- parameter threaded through the call chain, which would be exactly the
-- kind of app-level filter non-negotiable #1 rules out.
create table public.ai_batch_runs (
    id              uuid primary key default gen_random_uuid(),
    -- Anthropic's own batch id. Null until the service_role submit step
    -- actually calls messages.batches.create() — see the plan's C4 §2.
    batch_id        text unique,
    school_id       uuid not null references public.schools (id) on delete cascade,
    -- Mirrors the AiTask union (plan C1). Kept a CHECK, not a Postgres enum,
    -- matching every other closed-set text column in this schema (status
    -- below, ai_generations.status, ai_content.status) — adding a new task
    -- is then a one-line CHECK change, not an enum-altering migration.
    task            text not null check (task in ('report_card.comment', 'parent_message.draft')),
    -- Nullable, ON DELETE SET NULL — deliberately NOT "not null" as first
    -- drafted. This is an audit anchor: if the referenced prompt is later
    -- deleted, the record that a run was scheduled, by whom, for which
    -- school, must survive, exactly like ai_generations.prompt_id. The
    -- service_role submit step (C4 §2) must still fail loudly if prompt_id
    -- is null at submit time — a null here means "the prompt this run
    -- pointed to no longer exists," not "no prompt was ever chosen."
    prompt_id       uuid references public.prompts (id) on delete set null,
    prompt_version  int,
    -- Nullable, ON DELETE SET NULL — not CASCADE. A NOT NULL + CASCADE FK
    -- here (as first drafted) would let deleting a staff member's auth.users
    -- row silently delete this row too, which for an in-flight run
    -- (status='processing', already submitted and billed to Anthropic)
    -- would strand `ingestBatch(runId)` with nothing to look up on report
    -- day. Every other "who did this" pointer in this schema
    -- (audit_events.actor_user_id, ai_content.approved_by, staff.user_id,
    -- guardians.user_id, invites.invited_by, prompts.created_by) is
    -- `on delete set null` for exactly this reason — memberships.user_id is
    -- the one deliberate exception, because a membership IS the user's
    -- link. This column follows the audit-pointer convention, not the
    -- membership one.
    requested_by    uuid references auth.users (id) on delete set null,
    status          text not null default 'pending'
                        check (status in ('pending', 'submitted', 'processing', 'ended', 'ingested', 'failed')),
    -- batch_id must exist once a run has actually reached Anthropic.
    -- 'pending'/'failed' are the only statuses legal before submission (a
    -- run can fail before ever being submitted, e.g. no students to
    -- generate for), so 'failed' is deliberately excluded from this list
    -- rather than folded in with submitted/processing/ended/ingested.
    check (status not in ('submitted', 'processing', 'ended', 'ingested') or batch_id is not null),
    -- ingested_at is set if and only if status = 'ingested' — a coherence
    -- guard on the two fields the ingest step (C4 §3) writes together.
    check ((status = 'ingested') = (ingested_at is not null)),
    created_at      timestamptz not null default now(),
    -- No auto-bump trigger exists anywhere in this schema for updated_at
    -- (see every other table) — the service_role submit/ingest steps must
    -- set this explicitly on every UPDATE, same as application code already
    -- has to do everywhere else.
    updated_at      timestamptz not null default now(),
    ingested_at     timestamptz
);

alter table public.ai_batch_runs enable row level security;
alter table public.ai_batch_runs force row level security;

create index ai_batch_runs_school_id_idx on public.ai_batch_runs (school_id);
create index ai_batch_runs_requested_by_idx on public.ai_batch_runs (requested_by);

-- Partial, not a plain b-tree on the full column: the batch executor only
-- ever polls for runs still in flight, and after a couple of years the
-- overwhelming majority of rows are 'ingested' — a full index on a
-- 6-value column where 95%+ of rows are the value nobody queries is an
-- unbalanced structure the poller keeps walking for a handful of live rows.
-- This index stays small forever because rows fall out of it the moment
-- they finish.
create index ai_batch_runs_inflight_idx on public.ai_batch_runs (status)
    where status in ('pending', 'submitted', 'processing');

-- Explicit grants, matching every other table in this schema (see initial
-- migration's "AREA 5 — EXPLICIT TABLE-LEVEL GRANTS": we set every grant
-- ourselves rather than relying on Supabase's platform defaults).
grant select, insert, update, delete on public.ai_batch_runs to authenticated;

-- Explicit, idempotent anon revoke — not left to the
-- `alter default privileges for role postgres` fix in
-- 20260720170000_reclose_anon_table_grants.sql alone. That fix should cover
-- any table created after it, but 20260720173000 documents this exact
-- platform (a parallel supabase_admin default-privileges path) already
-- surprising this project once. This table carries the single invariant
-- the whole batch path depends on, so it gets the belt this schema's own
-- convention uses elsewhere (AREA 5, both reclose migrations), not just the
-- suspenders of the coverage check below.
revoke all on public.ai_batch_runs from anon;

-- Only INSERT and SELECT policies exist for `authenticated`. There is no
-- UPDATE/DELETE policy: like ai_generations, only service_role transitions
-- status/sets batch_id/ingested_at (the submit/poll/ingest steps in C4), and
-- with RLS FORCED, the absence of a policy denies both by default for
-- `authenticated` — the same "first, cheapest lock" pattern already used for
-- audit_events and ai_generations.
--
-- The WITH CHECK also constrains prompt_id, not just school_id: without
-- this, a staff member who somehow obtained another school's private
-- prompt id could pin it onto their own school's run, and the submit step
-- would render THEIR students' report cards from ANOTHER school's rubric/
-- house-style template — no student data crosses schools, but another
-- tenant's private config would. The exists() check composes with
-- `prompts`' own SELECT policy (school_id is null or is_school_member
-- (school_id)) rather than re-deriving it: if the actor cannot see the
-- prompt under their own session, this subquery returns no rows and the
-- insert is rejected, regardless of whether the row exists in the database.
create policy "ai_batch_runs: staff schedule runs for their own school"
on public.ai_batch_runs
for insert
to authenticated
with check (
    public.is_school_staff(school_id)
    and (
        prompt_id is null
        or exists (select 1 from public.prompts p where p.id = prompt_id)
    )
);

create policy "ai_batch_runs: staff view their own school's runs"
on public.ai_batch_runs
for select
to authenticated
using (public.is_school_staff(school_id));

-- Guards against the *accidental* double-click, not the deliberate re-run.
-- A Deputy Head clicking "generate report cards" twice (or two staff doing
-- it within the same hour) would otherwise schedule two runs for the same
-- school, doubling both Anthropic spend and the number of AI draft comments
-- teachers have to reconcile. A full fix (dedup per reporting cycle) needs
-- a term/cycle concept that does not exist anywhere in this schema yet —
-- deliberately not invented here as a side effect of this migration; that
-- is a real, separate schema decision for whoever designs the gradebook/
-- report-cycle tables. This index only prevents a SECOND run for the same
-- (school_id, task) while one is still genuinely in flight; it does not,
-- and cannot yet, distinguish "the same reporting cycle" from "a
-- legitimate later one."
create unique index ai_batch_runs_one_inflight_per_school_task_uidx
    on public.ai_batch_runs (school_id, task)
    where status in ('pending', 'submitted', 'processing');

-- Re-run the structural RLS coverage check now that a new table exists, same
-- as every other migration that touches RLS/grants (see
-- 20260720170000_reclose_anon_table_grants.sql) — this migration fails
-- loudly at deploy time if anything regressed, rather than shipping a false
-- sense of safety.
select public.check_rls_coverage();
