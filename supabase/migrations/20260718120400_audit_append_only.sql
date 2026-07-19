-- Escolent audit log — append-only enforcement, and the trusted write path.
--
-- audit_events is the record of who did what to a child's data. If it can be
-- edited or deleted, it stops being evidence and becomes just another table.
-- We lock it down with THREE independent mechanisms, because each one
-- protects against a different failure:
--
--   1. No UPDATE/DELETE policy exists for audit_events (see migration
--      120300). With RLS FORCED and no matching policy, the default is
--      DENY for the `authenticated` role. This is the first, cheapest lock —
--      but it only protects against the `authenticated` role, and only for
--      as long as nobody ever adds a policy by mistake.
--
--   2. REVOKE the underlying privilege entirely (below). Even if a future
--      migration accidentally added an UPDATE/DELETE policy for
--      `authenticated`, the role would still have no UPDATE/DELETE grant to
--      exercise it against.
--
--   3. A trigger that unconditionally rejects UPDATE and DELETE (below).
--      This is the one lock that also covers `service_role` and any future
--      SECURITY DEFINER function — RLS and GRANTs do not apply to
--      service_role or to a definer function running as a privileged owner,
--      but a trigger fires for every row change, for every role, with no
--      exceptions. Disabling the trigger is the only way around it, and that
--      is a deliberate, auditable DDL change, not an accidental data write.

-- (1) Documented above; no SQL needed — the absence of a policy IS the lock.

-- (2) Belt.
revoke update, delete on public.audit_events from authenticated, anon;

-- (3) Suspenders.
create or replace function public.audit_events_block_mutation()
returns trigger
language plpgsql
as $$
begin
    raise exception 'audit_events is append-only: % is not permitted', tg_op;
end;
$$;

create trigger audit_events_no_update
    before update on public.audit_events
    for each row execute function public.audit_events_block_mutation();

create trigger audit_events_no_delete
    before delete on public.audit_events
    for each row execute function public.audit_events_block_mutation();

-- Hygiene, defense in depth: audit_events_block_mutation is a trigger
-- function, meant to fire automatically on UPDATE/DELETE against
-- audit_events, not to be called directly as `select
-- audit_events_block_mutation()`. Firing as a trigger does not go through
-- the EXECUTE-privilege check below (Postgres invokes trigger functions
-- itself, it does not check the DML-issuing role's EXECUTE grant on the
-- trigger function) — so this revoke cannot break the triggers above. It
-- just removes a pointless direct-call surface. (This function is not
-- SECURITY DEFINER, so it was never a privilege-escalation risk the way
-- log_event below was — this revoke is pure hygiene, not a fix for a real
-- bypass.)
revoke execute on function public.audit_events_block_mutation() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- log_event — the one sanctioned way trusted server-side code writes an
-- audit row. SECURITY DEFINER so it can insert regardless of the caller's
-- own RLS visibility (e.g. a Cloud Run job acting on behalf of a school).
-- Deliberately VOLATILE (the default) rather than STABLE, because it writes.
-- ---------------------------------------------------------------------------
create or replace function public.log_event(
    p_school_id     uuid,
    p_actor_type    text,
    p_actor_user_id uuid,
    p_actor_label   text,
    p_action        text,
    p_entity_table  text,
    p_entity_id     text,
    p_before        jsonb,
    p_after         jsonb,
    p_request_id    uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id bigint;
begin
    insert into public.audit_events (
        school_id, actor_type, actor_user_id, actor_label,
        action, entity_table, entity_id, before, after, request_id
    )
    values (
        p_school_id, p_actor_type, p_actor_user_id, p_actor_label,
        p_action, p_entity_table, p_entity_id, p_before, p_after, p_request_id
    )
    returning id into v_id;

    return v_id;
end;
$$;

-- CRITICAL: log_event is SECURITY DEFINER, which means it runs with the
-- privileges of the function's OWNER, not the caller's — it can insert into
-- audit_events regardless of the caller's own RLS visibility, and it trusts
-- WHATEVER p_school_id it is passed with no check that the caller actually
-- belongs to that school. Supabase, by default, grants EXECUTE on every new
-- function to PUBLIC (which anon and authenticated both inherit), which
-- would make this callable directly as `POST /rest/v1/rpc/log_event` by ANY
-- signed-in (or even anonymous) client — letting them forge an audit row
-- into ANY school just by passing its id. The revoke below closes that: only
-- service_role (trusted backend code — migration jobs, the AI gateway,
-- overnight report generation) may call log_event directly. Every other
-- path into audit_events is already closed (see 20260718120300_rls_
-- policies.sql: there is no INSERT policy for `authenticated` at all), so
-- after this revoke, log_event as service_role is the ONLY way an
-- audit_events row is ever written.
revoke execute on function public.log_event(
    uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid
) from public, anon, authenticated;

grant execute on function public.log_event(
    uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid
) to service_role;

-- ---------------------------------------------------------------------------
-- Ops note — partition maintenance (manual in v1, not automated).
--
-- audit_events is range-partitioned by month (see 20260718120000_initial_
-- schema.sql), with partitions pre-provisioned from 2026-07 through 2027-06
-- inclusive — comfortably past the January 2027 launch target, so nobody
-- has to touch this table in the first six months a school is live. Someone
-- (a human, or a small scheduled Cloud Run job once we build one) must
-- create the NEXT month's partition well before 2027-06 runs out, e.g.:
--
--   create table public.audit_events_2027_07 partition of public.audit_events
--       for values from ('2027-07-01') to ('2027-08-01');
--   alter table public.audit_events_2027_07 enable row level security;
--   alter table public.audit_events_2027_07 force row level security;
--
-- The two ALTER TABLE lines are not optional — see the "belt and suspenders"
-- comment on the partition creation in 20260718120000_initial_schema.sql.
-- Every new partition needs RLS enabled and forced on itself directly, in
-- addition to inheriting the parent's policies, so a query that somehow
-- names the partition directly still fails closed.
--
-- There is deliberately no default/catch-all partition (see the comment on
-- the table itself): a missing partition makes inserts fail loudly instead
-- of silently mis-filing or losing an audit row.
--
-- When old partitions eventually need to be pruned for storage/compliance
-- reasons, use `DROP TABLE public.audit_events_2026_07` (or `ALTER TABLE
-- public.audit_events DETACH PARTITION ...` first, if it needs to be
-- archived rather than destroyed) — this is DDL against a whole partition,
-- not a DELETE against rows, so it is unaffected by (and does not need to
-- get past) the append-only trigger above.
