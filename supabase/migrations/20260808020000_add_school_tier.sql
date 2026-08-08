-- schools.tier — the first piece of subscription-tier infrastructure anywhere in
-- this schema. Built narrowly to unblock the Understanding Engine (R6) tier gate
-- (REQUIREMENTS.md §1.3's Free/Add-on/Full School-OS/Payments/Enterprise map,
-- TASKS.md T-23/T-24) — NOT a general billing/subscription system. There is no
-- signup flow, payment integration, or tier-selection UI anywhere in this codebase
-- yet; this column exists so a tier CAN be read and checked, not because a school
-- can currently choose or pay for one through the product itself.
--
-- ⚑ JUDGMENT on the default: 'full_school_os', not 'free'. Every feature actually
-- built and in use today (SIS, attendance, gradebook, report-card generation) is
-- described in REQUIREMENTS.md §1.3 as Full School-OS-and-above-only, and NONE of
-- them currently check this column at all — they were built and shipped before any
-- tier concept existed. Defaulting new rows to 'free' would be silently retroactive
-- scope creep: the first school this column ever applies to would find nothing
-- newly gated (because nothing built yet checks it) except a school manually set to
-- 'free' for testing. 'full_school_os' is the one default that changes the
-- observable behaviour of ZERO currently-shipped features for ZERO currently-
-- existing or future schools until a real signup/billing flow explicitly assigns a
-- different tier — which is exactly the narrow, additive scope this task asked for.
alter table public.schools
    add column tier text not null default 'full_school_os'
        check (tier in ('free', 'add_on', 'full_school_os', 'enterprise'));

-- Payments is deliberately NOT a value in this column. Per REQUIREMENTS.md §1.3,
-- "Payments" is an add-on TO either the add_on or full_school_os tier, not a base
-- tier a school is ever ON instead of one of the other four — modelling it as a
-- fifth sibling value here would let a row express "tier = payments" with no base
-- tier at all, a state REQUIREMENTS.md's own tier map says cannot exist. When the
-- Payments add-on is actually built (blocked on R11-00 per REQUIREMENTS.md §17.2,
-- itself blocked on the fee-tracking schema existing first), it should be its own
-- boolean or nullable column ON this row (e.g. `payments_enabled boolean`), not a
-- fifth value squeezed into this CHECK.
--
-- This migration touches neither RLS policies nor grants — the existing "schools:
-- members can read their school" / "schools: admin update" policies
-- (20260718120300_rls_policies.sql) already cover every column on this table,
-- this one included, with no new policy needed. Per
-- 20260721110000_ai_batch_runs_submitting_status.sql's own precedent for a
-- constraint-only change, check_rls_coverage() is not re-run here.
