-- Escolent AI content state machine — the trigger that actually enforces
-- "no AI-generated content about a child reaches a parent without a human
-- approving it" (CLAUDE.md non-negotiable #2).
--
-- Why a trigger and not just the CHECK constraints in the initial schema:
-- a CHECK constraint can only see the ONE row being written, in isolation.
-- It cannot tell the difference between a row that legitimately walked
-- draft -> approved -> published over three separate updates, and a single
-- INSERT that fabricates a row already sitting at status = 'published'. A
-- trigger sees OLD and NEW, so it can see the transition, not just the
-- destination.
--
-- This is also the one piece of enforcement in the whole schema that holds
-- even against service_role. RLS policies (migration 120300) do not apply to
-- service_role at all — and the AI gateway that writes ai_content rows will,
-- in practice, often run as service_role from a trusted backend job. If the
-- gateway had a bug (or a bad prompt caused a bad output, or a future
-- refactor introduced a shortcut), a naive design would let it insert a row
-- straight at status = 'published' with nothing to stop it. THIS TRIGGER IS
-- WHAT ACTUALLY STOPS THE AI GATEWAY — WHICH MAY RUN AS SERVICE_ROLE — FROM
-- AUTO-PUBLISHING CONTENT TO A PARENT. Triggers fire on every row change
-- regardless of role or RLS; only disabling the trigger itself (a
-- deliberate, auditable DDL change) gets around it.
--
-- This trigger enforces three separate guarantees; all three closed real
-- holes found across three rounds of adversarial review:
--
--   1. INSERT-ALWAYS-DRAFT. Every new row — AI-authored or human-authored —
--      must be inserted at status = 'draft', full stop. Before this fix,
--      only AI-authored rows were checked; a human-authored row could be
--      INSERTed directly at status = 'published' with approved_by left
--      NULL, because the same-row CHECK constraint in the initial schema
--      only requires approved_by/approved_at to be BOTH null or BOTH set —
--      which trivially passes when both are null. That let content reach a
--      parent with no approver at all. Now there is exactly one path to
--      'published' for every row, regardless of who/what authored it:
--      draft -> approved -> published, one human-driven UPDATE at a time.
--
--   2. EDIT-AFTER-APPROVAL-FORCES-REDRAFT. Before this fix, an UPDATE that
--      left `status` unchanged (e.g. approved -> approved) skipped every
--      check below and could silently change ANY other column — including
--      `body`/`edited_body` — on an already-approved or already-published
--      row. That meant content could be swapped out AFTER a human approved
--      a DIFFERENT body, and the swapped text would reach a parent still
--      carrying the original approver's name and the original approved_at
--      timestamp — approval theatre, not real sign-off. Now, any UPDATE
--      that changes body, edited_body, subject_student_id, class_id, or
--      content_type on a row whose OLD status was 'approved' or 'published'
--      is force-demoted back to 'draft' (and its approved_by/approved_at/
--      published_at are cleared), REGARDLESS of what status the caller
--      tried to set in that same UPDATE. Those five columns are watched
--      because together they are exactly what a human approver actually
--      signed off on: body/edited_body is WHAT it says, subject_student_id/
--      class_id is WHO/WHAT it is about, and content_type is WHAT KIND of
--      content it claims to be — change any of them and the approval that
--      already happened no longer applies to the row in front of you. (An
--      earlier version of this guard watched only body/edited_body, which
--      left a real hole: a caller could UPDATE an approved/published row's
--      subject_student_id from Child A to Child B — same school, so the
--      composite FK still passes — leaving body and status untouched, and
--      the guardian-read policy would then show Child B's guardian a
--      comment written and approved for Child A, still bearing Child A's
--      approver and approved_at.) The edit itself is still allowed — this
--      is not a block, it is an automatic re-request for sign-off — but it
--      must be approved and published again, by a human looking at the NEW
--      row, before it can reach a parent. This check runs BEFORE the
--      transition-legality checks below, so any of these five changes is
--      caught even if the caller also tried to change status in the same
--      statement.
--
--   3. APPROVAL-ATTRIBUTION-IS-TRIGGER-OWNED. Guarantee 2 only fires when
--      one of the five watched columns actually changes. That left a
--      separate hole: ANY UPDATE starting from an already-approved or
--      already-published row could still set approved_by/approved_at to
--      ANY value the caller chose — forging who approved the content and
--      when, with nothing to stop it. This is not limited to the
--      status-unchanged case (approved -> approved, published ->
--      published): it also covers every status-changing edge that starts
--      from 'approved' or 'published' — most importantly approved ->
--      published, the path every parent-visible row actually takes, and
--      approved -> rejected. A caller could flip status to 'published' and
--      forge approved_by/approved_at in the SAME statement, and nothing
--      else in this trigger re-validates or freezes those two columns on
--      that edge — the approval record itself could be forged or erased on
--      the main publish path. So the guard below fires on ANY UPDATE where
--      old.status in ('approved', 'published') — regardless of what
--      new.status is, and regardless of whether status is changing in the
--      same statement — and overwrites new.approved_by/new.approved_at
--      back to old.approved_by/old.approved_at, before this row ever
--      reaches the "no status change" shortcut or the transition-legality
--      checks further down. The only edge where approved_by/approved_at
--      are allowed to be SET by the caller is the legitimate draft ->
--      approved transition below, where the approver-validation logic
--      checks the value before accepting it — that edge is naturally
--      excluded here, because old.status = 'draft' is never a member of
--      ('approved', 'published'). Outside that one edge, the trigger — not
--      the caller — owns those two columns, no matter what old.status was
--      or what new.status the caller is asking for in the same statement.

create or replace function public.ai_content_enforce_state_machine()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_approver_is_staff boolean;
begin
    if tg_op = 'INSERT' then
        -- EVERY new row — AI-authored or human-authored — must be born as a
        -- draft. This is the exact case the adversarial review flagged:
        --   insert into ai_content (..., authored_by = 'human', status = 'published')
        -- (approved_by/approved_at left NULL) must fail, even though every
        -- individual column value "looks" legal on its own (approved_by and
        -- approved_at are both null, which satisfies the same-row CHECK in
        -- the initial schema; status is a valid enum value). It fails HERE,
        -- because no row of any kind is allowed to be born already
        -- approved/published/rejected — there is exactly one legal way to
        -- reach those states, and it is the UPDATE path below, one human
        -- decision at a time.
        --
        -- We reject rather than silently coerce new.status to 'draft',
        -- deliberately: silently overwriting what the caller asked for would
        -- hide a bug in whatever inserted the row (they would believe they
        -- created approved/published content and never find out they
        -- didn't). Failing loudly forces the caller to fix their insert.
        if new.status <> 'draft' then
            raise exception
                'ai_content: content must be inserted as draft, not %', new.status;
        end if;

        return new;
    end if;

    -- From here on, tg_op = 'UPDATE'.

    -- EDIT-AFTER-APPROVAL-FORCES-REDRAFT (see header comment, guarantee 2).
    -- Checked BEFORE the "no status change" shortcut and the
    -- transition-legality edge list below, so it catches a change even when
    -- the caller left status alone (approved -> approved / published ->
    -- published) or tried to advance status in the SAME statement as the
    -- edit (e.g. sneaking a change into an approved -> published update). If
    -- this fires, we return immediately: the resulting old-status -> 'draft'
    -- transition is not one of the normal user-facing edges in the list
    -- below (and never should be) — it is this trigger's own corrective
    -- action, not a transition the caller is asking for, so it does not
    -- need to satisfy that list.
    --
    -- These are the columns that determine who this content is about, what
    -- it says, or who approved it — any of them changing after approval
    -- means the approval no longer applies: body/edited_body (what it
    -- says), subject_student_id/class_id (who/what it is about), and
    -- content_type (what kind of content it claims to be).
    if old.status in ('approved', 'published')
       and (new.body is distinct from old.body
            or new.edited_body is distinct from old.edited_body
            or new.subject_student_id is distinct from old.subject_student_id
            or new.class_id is distinct from old.class_id
            or new.content_type is distinct from old.content_type) then
        new.status := 'draft';
        new.approved_by := null;
        new.approved_at := null;
        new.published_at := null;
        return new;
    end if;

    -- APPROVAL-ATTRIBUTION-IS-TRIGGER-OWNED (see header comment,
    -- guarantee 3). Reaching this line means old.status was NOT
    -- approved/published — nothing to protect yet, this row has never been
    -- signed off, and approved_by/approved_at are about to be validated
    -- fresh by the draft -> approved block below if that's the transition
    -- being requested — OR old.status WAS approved/published and none of
    -- the five watched columns above changed (a body/subject/class/type
    -- edit on an approved/published row already got redrafted and returned
    -- above, so it never reaches this line at all).
    --
    -- In that second case, approved_by/approved_at are not the caller's to
    -- set on THIS update, no matter what new.status the caller is asking
    -- for in the SAME statement. approved -> approved, published ->
    -- published, approved -> published, and approved -> rejected all land
    -- here identically — the condition below does not look at new.status
    -- at all, only at old.status. Pin approved_by/approved_at back to
    -- whatever they already were, regardless of what values came in on
    -- `new`, BEFORE the "no status change" shortcut and the
    -- transition-legality checks below ever see this row. This stops both
    -- `update ai_content set approved_by = '<someone else>' where status =
    -- 'approved'` (status left alone) AND `update ai_content set status =
    -- 'published', approved_by = '<someone else>' where status =
    -- 'approved'` (status advancing to 'published' in the same statement —
    -- the normal, main publish path every parent-visible row takes) from
    -- forging attribution.
    if old.status in ('approved', 'published') then
        new.approved_by := old.approved_by;
        new.approved_at := old.approved_at;
    end if;

    -- No status change (and no watched-column change on an
    -- approved/published row, handled above): always allowed. This covers
    -- editing metadata that isn't one of the five watched columns, and the
    -- legitimate no-op cases (draft -> draft, approved -> approved,
    -- published -> published, rejected -> rejected).
    if new.status = old.status then
        return new;
    end if;

    -- Every other transition must be one of these four edges. Anything not
    -- in this list — most importantly draft -> published directly, which
    -- would skip human review entirely — is rejected.
    if not (
        (old.status = 'draft' and new.status = 'approved')
        or (old.status = 'draft' and new.status = 'rejected')
        or (old.status = 'approved' and new.status = 'published')
        or (old.status = 'approved' and new.status = 'rejected')
    ) then
        raise exception
            'ai_content: illegal status transition % -> %', old.status, new.status;
    end if;

    -- draft -> approved: this is the actual moment of human sign-off, so we
    -- verify approved_by is a real, ACTIVE, HUMAN staff member (owner/admin/
    -- staff — never a guardian, never an AI actor) of THIS content's school.
    if old.status = 'draft' and new.status = 'approved' then
        if new.approved_by is null then
            raise exception 'ai_content: approved_by is required when approving';
        end if;

        select exists (
            select 1
            from public.memberships m
            where m.user_id = new.approved_by
              and m.school_id = new.school_id
              and m.status = 'active'
              and m.deleted_at is null
              and m.role in ('owner', 'admin', 'staff')
        )
        into v_approver_is_staff;

        if not v_approver_is_staff then
            raise exception
                'ai_content: approved_by must be an active human staff member of this school';
        end if;

        if new.approved_at is null then
            new.approved_at := now();
        end if;
    end if;

    -- approved -> published: defense in depth. The transition check above
    -- already guarantees the only edge that can reach 'published' is from
    -- 'approved', so old.status = 'approved' is already true here — this
    -- explicit check is a second, independent guard in case that list above
    -- is ever edited and this block is not updated to match.
    if new.status = 'published' then
        if old.status <> 'approved' then
            raise exception
                'ai_content: content must pass through approved before publishing';
        end if;

        if new.published_at is null then
            new.published_at := now();
        end if;
    end if;

    return new;
end;
$$;

create trigger ai_content_state_machine
    before insert or update on public.ai_content
    for each row execute function public.ai_content_enforce_state_machine();

-- Hygiene, defense in depth: this function is SECURITY DEFINER and meant to
-- fire ONLY as the `ai_content_state_machine` trigger above, never called
-- directly. Revoking EXECUTE here is safe (unlike the four RLS helpers in
-- 20260718120200_rls_helpers.sql, see the note there) because a trigger
-- function is invoked by Postgres itself when the trigger fires, not by the
-- DML-issuing role calling it as an ordinary function — this revoke cannot
-- break the trigger, it only removes the ability to call this function
-- directly as an RPC.
revoke execute on function public.ai_content_enforce_state_machine() from public, anon, authenticated;

-- Adversarial cases this closes, spelled out (not a live test — see migration
-- 20260718120600_rls_coverage_test.sql for what IS runnable here, and the
-- comment in that file about the external behavioral test suite):
--
-- Case 1 — insert-always-draft (guarantee #1 above):
--
--   insert into public.ai_content (
--       school_id, content_type, body, authored_by, status,
--       approved_by, approved_at
--   ) values (
--       '<some school>', 'report_comment', '{"text": "..."}'::jsonb, 'ai', 'published',
--       '<some uuid>', now()
--   );
--
-- Before this trigger existed, every individual column value here was
-- individually legal (status is a valid enum value, approved_by/approved_at
-- are both set so the same-row CHECK in the initial schema passes) — the
-- ONLY thing wrong with this insert is that it never actually went through
-- review. After this migration, this insert raises
-- 'ai_content: content must be inserted as draft, not published' and the
-- row is never created. The same is true for a HUMAN-authored row inserted
-- directly at 'published' with approved_by left NULL — that used to slip
-- through entirely (see guarantee #1), and now raises the same exception.
--
-- Case 2 — edit-after-approval-forces-redraft (guarantee #2 above):
--
--   -- row is already status = 'approved', approved_by = <teacher>,
--   -- approved_at = <yesterday>
--   update public.ai_content
--   set body = '{"text": "a completely different comment"}'::jsonb
--   where id = '<some row>' and status = 'approved';
--
-- Before this fix, `new.status = old.status` ('approved' = 'approved') made
-- this UPDATE return immediately with no checks at all — the body swap
-- succeeded silently, and the row still showed the ORIGINAL teacher as
-- approver. After this migration, the same UPDATE succeeds but the row
-- comes out the other side with status = 'draft', approved_by = NULL,
-- approved_at = NULL — the swapped body is saved, but it can never reach a
-- parent until a human approves THIS body, fresh.
--
-- Case 3 — re-targeting an approved/published row (guarantee #2, the
-- residual hole a round-2 review found in an earlier, body-only version of
-- this guard):
--
--   -- row is already status = 'published', subject_student_id = <Child A>,
--   -- approved_by = <teacher>, approved_at = <yesterday>, body untouched
--   update public.ai_content
--   set subject_student_id = '<Child B, same school>'
--   where id = '<some row>' and status = 'published';
--
-- Before this fix, only body/edited_body were watched, so this UPDATE
-- passed the composite FK check (Child B is in the same school) and the
-- watched-column check both, and succeeded silently — Child B's guardian
-- would then see, as 'published', a comment that was written and approved
-- about Child A. After this migration, subject_student_id is a watched
-- column, so this UPDATE also comes out the other side with status =
-- 'draft', approved_by = NULL, approved_at = NULL, published_at = NULL —
-- it can never reach ANY parent until a human approves THIS student/body
-- pairing, fresh.
--
-- Case 4 — forged approval attribution without touching a watched column,
-- status left unchanged (guarantee #3):
--
--   -- row is already status = 'approved', approved_by = <teacher>,
--   -- approved_at = <yesterday>
--   update public.ai_content
--   set approved_by = '<a different user id>'
--   where id = '<some row>' and status = 'approved';
--
-- Before guarantee #3 existed, this UPDATE changed no watched column and
-- left status unchanged, so it fell straight through to "no status change:
-- always allowed" and the forged approved_by stuck. The guard 3 check
-- overwrites new.approved_by back to old.approved_by (and new.approved_at
-- back to old.approved_at) before that shortcut is reached — the UPDATE
-- succeeds (it is not blocked), but the approver field the caller tried to
-- forge is silently restored to its true value.
--
-- Case 5 — forged approval attribution on the NORMAL publish path, status
-- changing in the SAME statement (guarantee #3, the edge a round-3 review
-- specifically checked because it is the path every parent-visible
-- ai_content row actually takes):
--
--   -- row is already status = 'approved', approved_by = <teacher>,
--   -- approved_at = <yesterday>, published_at = NULL
--   update public.ai_content
--   set status = 'published', approved_by = '<a forged user id>'
--   where id = '<some row>' and status = 'approved';
--
-- Guard 3's condition (`old.status in ('approved', 'published')`) does not
-- look at new.status at all, so this fires identically whether status is
-- left alone or is advancing to 'published' in the same statement.
-- new.approved_by/new.approved_at are overwritten back to
-- old.approved_by/old.approved_at BEFORE the transition-legality check
-- (which only validates that approved -> published is a legal STATUS edge,
-- not who is credited with the approval) and BEFORE the approved ->
-- published block that sets published_at ever run. The row lands as
-- status = 'published', approved_by = <teacher> (the forged id is
-- discarded), approved_at = <yesterday> (unchanged), published_at =
-- now() — the publish itself succeeds, exactly as it should, but the
-- approval record cannot be rewritten in the same breath as the publish.
-- The identical protection applies to approved -> rejected.
