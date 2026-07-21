-- ai_generations/ai_content — idempotency keys closing a retry-duplication gap found
-- during review of the AI gateway's synchronous path (lib/ai/gateway.ts, plan C6).
--
-- insertGeneration()'s retry loop does one INSERT ... RETURNING id per attempt. If the
-- INSERT commits server-side but the HTTP response never reaches the client (a proxy
-- timeout, a dropped connection, a serverless function killed mid-response), the
-- gateway sees an error and retries — and with nothing tying the retry to the original
-- attempt, Postgres has no way to know this is "the same logical write." The retry
-- succeeds as a brand-new INSERT, producing two ai_generations rows for one real
-- Claude call and silently overcounting cost/token usage in what CLAUDE.md
-- non-negotiable #4 calls "the company's most valuable asset."
--
-- ai_content has the identical exposure on its OWN retry path: AiContentError is
-- deliberately designed to be retried by the CALLER without re-calling Claude (plan
-- D3), which means a caller-driven retry after a lost response can create a second
-- ai_content row for the same generation.
--
-- Two different fixes for two different shapes of "what uniquely identifies this
-- logical write":
--
--   * ai_generations has no natural dedup key of its own — it needs an app-generated
--     one. request_id is generated ONCE by gateway.ts's run(), before its retry loop
--     begins, and reused verbatim across every attempt for that call. The DEFAULT
--     below is never actually relied on by that path (the app always supplies its own
--     value explicitly) — it exists only as a safety net so the NOT NULL constraint
--     can never be violated by some other future caller that forgets to set one. A
--     DB-side default would be actively wrong if the app path used it instead of
--     generating its own: a fresh default per retry attempt defeats the entire point.
--
--   * ai_content already HAS a natural dedup key: ai_generation_id. Nothing in this
--     design calls for two content rows citing the same generation, so the unique
--     constraint below is a real data-integrity invariant in its own right, not just a
--     retry workaround — it happens to also be exactly what a retry needs in order to
--     detect "this already exists" and fetch it instead of duplicating it.
--
-- Correction from an earlier draft of this migration: it originally reasoned "this
-- doesn't touch RLS, grants, or default privileges, so it skips the coverage check."
-- That reasoning addressed the wrong threat model. `add column ... default
-- gen_random_uuid()` below is NOT metadata-only — gen_random_uuid() is VOLATILE, so
-- Postgres cannot use the PG11 "constant value stashed in the catalog" fast path and
-- must rewrite the entire table (and its indexes) under an ACCESS EXCLUSIVE lock.
-- 20260720170000_reclose_anon_table_grants.sql documents a REAL, already-confirmed
-- incident on this exact schema: anon ended up with TRUNCATE/ALL on ai_content, and
-- that migration's own comment names the suspected trigger as "a table rewrite, or
-- platform automation." This migration performs precisely that operation, on
-- ai_generations — the AI call log, non-negotiable #4's "most valuable asset" — so it
-- gets the same belt-and-suspenders tail as both prior anon-grant migrations, not a
-- skip.
--
-- (Also worth flagging for whoever next touches this: the rewrite above is a non-event
-- ONLY because this table is empty pre-launch. Copying "ADD COLUMN NOT NULL DEFAULT
-- gen_random_uuid()" onto a populated ai_generations later would take an ACCESS
-- EXCLUSIVE lock on the table every AI call writes to. The scale-safe version at that
-- point is: add the column nullable, backfill in batches, then SET DEFAULT + SET NOT
-- NULL — not this single statement.)

alter table public.ai_generations
    add column request_id uuid not null default gen_random_uuid();

create unique index ai_generations_request_id_uidx
    on public.ai_generations (request_id);

-- Supersedes the plain (non-unique) index from the initial migration — a unique index
-- already serves every lookup the old one did, so keeping both would just be two
-- indexes doing overlapping work. Partial (excluding NULLs): ai_generation_id is
-- nullable (human-authored content may have none), and any number of content rows with
-- NO backing generation at all is fine — only "two rows pointing at the SAME
-- generation" is the invariant being closed here.
drop index if exists public.ai_content_ai_generation_id_idx;

create unique index ai_content_ai_generation_id_uidx
    on public.ai_content (ai_generation_id)
    where ai_generation_id is not null;

-- Belt-and-suspenders tail, identical to 20260720170000/20260720173000 — re-assert the
-- anon revoke and re-run the structural coverage check now that ai_generations has
-- been rewritten, in case that rewrite reasserted the platform-default anon grant this
-- schema has already been bitten by once. Cost is ~zero (the table is empty
-- pre-launch, the check is catalog-only); the alternative is shipping a rewrite on the
-- AI call log with no verification that anon didn't just get TRUNCATE on it.
revoke all on all tables in schema public from anon;

select public.check_rls_coverage();
