-- ai_batch_runs — adds a 'submitting' status, closing a real concurrency gap found
-- during adversarial review of the batch path (lib/ai/batch.ts).
--
-- submitBatch's idempotency guard was a plain check-then-act: read the row, and if
-- batch_id is already set, return early — otherwise proceed to call Anthropic. Two
-- overlapping invocations for the SAME runId (an overlapping cron tick while a slow
-- submitBatch call is still in flight; two Cloud Run workers) can both pass that read
-- before either writes anything, and both create a REAL, BILLED Anthropic batch for
-- the same run. The existing ai_batch_runs_one_inflight_per_school_task_uidx partial
-- index does not help here — it prevents a second PENDING ROW for the same
-- (school_id, task), not two concurrent submissions of the SAME row.
--
-- The fix is an atomic claim: `UPDATE ai_batch_runs SET status = 'submitting' WHERE id
-- = :id AND status = 'pending'`, checked for exactly one affected row, BEFORE calling
-- Anthropic. Only one concurrent caller's UPDATE can ever match — Postgres's own
-- row-level locking during the UPDATE is what makes this atomic, not application
-- logic. This needs a new status value to distinguish "claimed, about to call
-- Anthropic" from "pending" (nobody has tried yet) and "submitted" (Anthropic has
-- already returned a batch_id).
--
-- 'submitting' is deliberately EXCLUDED from the existing "batch_id must be set"
-- CHECK (status not in ('submitted','processing','ended','ingested') or batch_id is
-- not null) — a row claimed for submission has, by definition, not yet received a
-- batch_id back from Anthropic. That CHECK's OR-list does not need to change; only
-- the status enum itself does.
alter table public.ai_batch_runs
    drop constraint if exists ai_batch_runs_status_check;

alter table public.ai_batch_runs
    add constraint ai_batch_runs_status_check
    check (status in ('pending', 'submitting', 'submitted', 'processing', 'ended', 'ingested', 'failed'));

-- The partial index anchoring "no second pending/submitted/processing run for the
-- same (school_id, task)" (20260721090000) must also treat 'submitting' as in-flight —
-- otherwise a claimed-but-not-yet-submitted run would briefly fall outside the index's
-- WHERE clause and a second run could be scheduled underneath it.
drop index if exists public.ai_batch_runs_one_inflight_per_school_task_uidx;

create unique index ai_batch_runs_one_inflight_per_school_task_uidx
    on public.ai_batch_runs (school_id, task)
    where status in ('pending', 'submitting', 'submitted', 'processing');

-- This migration touches neither RLS policies, grants, nor a volatile column default —
-- constraint/index changes only, no table rewrite — so check_rls_coverage() is not
-- re-run here (see 20260721100000's own note on when that check is and isn't warranted).
--
-- Deliberately NOT touched: ai_batch_runs_inflight_idx (20260721090000), the OTHER
-- partial index on `status` — used by a future poller to find runs still awaiting
-- ingestion, `where status in ('pending', 'submitted', 'processing')`. That WHERE list
-- now differs from this migration's dedup index by exactly one value: it does NOT
-- include 'submitting'. This is intentional, not an oversight — a poller has no
-- business treating a row someone else is mid-claim on as something IT should act on;
-- surfacing 'submitting' rows to a poller is exactly the kind of "safe to auto-resume"
-- assumption this whole fix exists to rule out. Noted explicitly here so whoever builds
-- that poller doesn't "fix" this asymmetry by making the two indexes match.
