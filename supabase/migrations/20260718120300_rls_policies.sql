-- Escolent RLS policies — the policy wall.
--
-- Every table already has RLS ENABLED AND FORCED (from the initial schema
-- migration), which means every table currently denies ALL access to
-- everyone. This migration adds the policies that open the specific,
-- narrow doors each role needs. Every policy below is `to authenticated` —
-- nothing is ever granted to `anon`; an unauthenticated request gets zero
-- rows from every table in this schema, always.
--
-- Every write policy (insert/update/delete) has both USING and WITH CHECK,
-- and unless a comment says otherwise, the two clauses are identical: USING
-- controls which EXISTING rows you may touch, WITH CHECK controls what the
-- row must look like AFTER your write. Getting only one of the two right is
-- a classic RLS bug (e.g. a WITH CHECK-only policy lets you update a row you
-- can't even see).

-- =============================================================================
-- schools
-- =============================================================================
-- Members can read their own school; admins (owner/admin role) can update
-- their own school's row (e.g. rename it, fix the timezone). There is
-- deliberately no insert/delete policy: schools are created only by the
-- SECURITY DEFINER sign-up trigger (handle_new_user, migration 120100),
-- which runs as the function's owner and therefore bypasses RLS entirely —
-- it does not need, and must not be given, an `authenticated`-role insert
-- policy to do its job. Deletion is out of scope for v1.
create policy "schools: members can read their school"
on public.schools
for select
to authenticated
using (public.is_school_member(id));

create policy "schools: admin update"
on public.schools
for update
to authenticated
using (public.is_school_admin(id))
with check (public.is_school_admin(id));


-- =============================================================================
-- memberships
-- =============================================================================
-- Everyone can see their own membership row (so the app can show "who am I,
-- here"); staff can see the whole roster. Only admins manage roles/invites.
create policy "memberships: self or staff can read"
on public.memberships
for select
to authenticated
using (user_id = auth.uid() or public.is_school_staff(school_id));

create policy "memberships: admins insert"
on public.memberships
for insert
to authenticated
with check (public.is_school_admin(school_id));

create policy "memberships: admins update"
on public.memberships
for update
to authenticated
using (public.is_school_admin(school_id))
with check (public.is_school_admin(school_id));

create policy "memberships: admins delete"
on public.memberships
for delete
to authenticated
using (public.is_school_admin(school_id));


-- =============================================================================
-- students
-- =============================================================================
-- Staff can read every student at their school; a guardian can read only
-- their own child(ren). Guardians NEVER get a write policy here — only staff
-- create/edit/soft-delete student records.
create policy "students: staff or guardian can read"
on public.students
for select
to authenticated
using (public.is_school_staff(school_id) or public.is_guardian_of_student(id));

create policy "students: staff insert"
on public.students
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "students: staff update"
on public.students
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "students: staff delete"
on public.students
for delete
to authenticated
using (public.is_school_staff(school_id));


-- =============================================================================
-- guardians
-- =============================================================================
-- Staff can read every guardian at their school; a guardian can read their
-- own record. Staff manage guardian records fully; a guardian may update
-- their OWN row (e.g. correct a phone number) but see the trigger below —
-- pure RLS cannot stop them from also trying to change school_id or user_id
-- on that same self-service update, so a trigger closes that gap.
create policy "guardians: staff or self can read"
on public.guardians
for select
to authenticated
using (public.is_school_staff(school_id) or user_id = auth.uid());

create policy "guardians: staff insert"
on public.guardians
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "guardians: staff delete"
on public.guardians
for delete
to authenticated
using (public.is_school_staff(school_id));

create policy "guardians: staff or self can update"
on public.guardians
for update
to authenticated
using (public.is_school_staff(school_id) or user_id = auth.uid())
with check (public.is_school_staff(school_id) or user_id = auth.uid());

-- RLS policies can only inspect the row being written — they cannot compare
-- OLD vs NEW column values against each other. That means the UPDATE policy
-- above cannot, by itself, stop a guardian from updating their own row AND
-- changing its school_id or user_id in the same statement (both the old and
-- new row would independently satisfy `user_id = auth.uid()` — or would they:
-- if they change user_id to someone else's id, the WITH CHECK would then
-- require staff — but changing school_id alone while keeping user_id as
-- themselves would slip through). This trigger closes that gap explicitly:
-- a non-staff caller may never change school_id or user_id on their own
-- guardian row, full stop.
create or replace function public.guardians_prevent_self_service_tenant_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if public.is_school_staff(old.school_id) or public.is_school_staff(new.school_id) then
        return new;
    end if;

    if new.school_id is distinct from old.school_id
       or new.user_id is distinct from old.user_id then
        raise exception 'guardians: only staff may change school_id or user_id on a guardian record';
    end if;

    return new;
end;
$$;

-- Hygiene, defense in depth: this function is SECURITY DEFINER and meant to
-- fire ONLY as the `guardians_before_update_pin_tenant` trigger below, never
-- called directly. Revoking EXECUTE here is safe (unlike the four RLS
-- helpers in 20260718120200_rls_helpers.sql) because trigger functions are
-- invoked by Postgres itself when the trigger fires, not by the
-- DML-issuing role calling them as an ordinary function — so this revoke
-- cannot break the trigger below, it only removes the ability to call this
-- function directly as an RPC.
revoke execute on function public.guardians_prevent_self_service_tenant_change() from public, anon, authenticated;

create trigger guardians_before_update_pin_tenant
    before update on public.guardians
    for each row execute function public.guardians_prevent_self_service_tenant_change();


-- =============================================================================
-- student_guardians
-- =============================================================================
-- SELECT: staff can read every link at their school; a guardian can read
-- only the links that are actually theirs (join through their own guardians
-- rows by user_id — NOT through is_guardian_of_student(), which would be
-- circular since that function itself queries this table).
--
-- INSERT/UPDATE/DELETE: staff ONLY. There is no guardian branch on any write
-- policy here, on purpose — a guardian must never be able to link themselves
-- (or anyone else) to a student under any circumstance. This is the fix for
-- the critical finding that a guardian-write path here would let a guardian
-- add themselves as a guardian of an arbitrary child.
create policy "student_guardians: staff or matching guardian can read"
on public.student_guardians
for select
to authenticated
using (
    public.is_school_staff(school_id)
    or guardian_id in (
        select g.id from public.guardians g where g.user_id = auth.uid()
    )
);

create policy "student_guardians: staff insert only"
on public.student_guardians
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "student_guardians: staff update only"
on public.student_guardians
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "student_guardians: staff delete only"
on public.student_guardians
for delete
to authenticated
using (public.is_school_staff(school_id));


-- =============================================================================
-- staff
-- =============================================================================
create policy "staff: self or staff can read"
on public.staff
for select
to authenticated
using (user_id = auth.uid() or public.is_school_staff(school_id));

create policy "staff: admins insert"
on public.staff
for insert
to authenticated
with check (public.is_school_admin(school_id));

create policy "staff: admins update"
on public.staff
for update
to authenticated
using (public.is_school_admin(school_id))
with check (public.is_school_admin(school_id));

create policy "staff: admins delete"
on public.staff
for delete
to authenticated
using (public.is_school_admin(school_id));


-- =============================================================================
-- classes
-- =============================================================================
-- A guardian can see a class only if their own child is (or was) enrolled in
-- it — not the whole school's timetable.
create policy "classes: staff or enrolled student's guardian can read"
on public.classes
for select
to authenticated
using (
    public.is_school_staff(school_id)
    or exists (
        select 1
        from public.enrolments e
        where e.class_id = classes.id
          and public.is_guardian_of_student(e.student_id)
    )
);

create policy "classes: staff insert"
on public.classes
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "classes: staff update"
on public.classes
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "classes: staff delete"
on public.classes
for delete
to authenticated
using (public.is_school_staff(school_id));


-- =============================================================================
-- enrolments
-- =============================================================================
create policy "enrolments: staff or guardian can read"
on public.enrolments
for select
to authenticated
using (public.is_school_staff(school_id) or public.is_guardian_of_student(student_id));

create policy "enrolments: staff insert"
on public.enrolments
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "enrolments: staff update"
on public.enrolments
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "enrolments: staff delete"
on public.enrolments
for delete
to authenticated
using (public.is_school_staff(school_id));


-- =============================================================================
-- invites
-- =============================================================================
-- Only admins manage invites. The sign-up bootstrap trigger (120100) reads
-- `invites` too, but it runs SECURITY DEFINER as the function owner, so it is
-- not subject to (and is not blocked by) this `authenticated`-role policy.
create policy "invites: admins read"
on public.invites
for select
to authenticated
using (public.is_school_admin(school_id));

create policy "invites: admins insert"
on public.invites
for insert
to authenticated
with check (public.is_school_admin(school_id));

create policy "invites: admins update"
on public.invites
for update
to authenticated
using (public.is_school_admin(school_id))
with check (public.is_school_admin(school_id));

create policy "invites: admins delete"
on public.invites
for delete
to authenticated
using (public.is_school_admin(school_id));


-- =============================================================================
-- audit_events
-- =============================================================================
-- SELECT is STRICTLY is_school_member(school_id) — no "or school_id is null"
-- branch. That means a row with school_id = NULL (a pre-tenant system event)
-- is invisible to every tenant user, no matter who they are; only service_role
-- (which bypasses RLS) can read those.
--
-- There is deliberately NO insert, update, or delete policy at all here, for
-- any role, ever. audit_events accepts writes ONLY through the
-- public.log_event() SECURITY DEFINER function (migration
-- 20260718120400_audit_append_only.sql), which is itself callable only by
-- service_role — never by `authenticated` directly. An earlier version of
-- this policy set had `with check (is_school_staff(school_id))` on INSERT,
-- which let any authenticated staff member write an audit_events row
-- directly via PostgREST with WHATEVER before/after/actor_type/actor_label
-- values they chose — i.e. forge evidence in the one table that exists to
-- keep everyone honest. Removing that policy entirely (rather than trying to
-- tighten its WITH CHECK) is the fix: with RLS forced and no INSERT policy,
-- `authenticated` gets a flat deny on INSERT, full stop, and log_event
-- becomes the only door. Read-only for humans, write-only-via-trusted-
-- function for the system — that is what makes this an append-only log at
-- the RLS layer. Two further, independent locks (a REVOKE and a trigger) are
-- added in migration 20260718120400_audit_append_only.sql so append-only
-- (no UPDATE/DELETE) holds even against a bug in this file or a future
-- service_role connection.
create policy "audit_events: members can read their school's events"
on public.audit_events
for select
to authenticated
using (public.is_school_member(school_id));


-- =============================================================================
-- prompts
-- =============================================================================
-- Global prompts (school_id IS NULL) are readable by every authenticated
-- user; a school's own override is readable only by that school's members.
-- WITH CHECK requires school_id IS NOT NULL on every write, which means an
-- authenticated user — even a school admin — can NEVER write a global
-- (school_id IS NULL) prompt through this policy. Global prompts are seeded
-- and maintained only via migrations / service_role, never through the app.
create policy "prompts: global or own-school prompts are readable"
on public.prompts
for select
to authenticated
using (school_id is null or public.is_school_member(school_id));

create policy "prompts: school admins insert their own override"
on public.prompts
for insert
to authenticated
with check (school_id is not null and public.is_school_admin(school_id));

create policy "prompts: school admins update their own override"
on public.prompts
for update
to authenticated
using (school_id is not null and public.is_school_admin(school_id))
with check (school_id is not null and public.is_school_admin(school_id));

create policy "prompts: school admins delete their own override"
on public.prompts
for delete
to authenticated
using (school_id is not null and public.is_school_admin(school_id));


-- =============================================================================
-- ai_generations
-- =============================================================================
-- Staff-only read/insert. In practice the AI gateway itself runs as a
-- trusted backend job (service_role), which bypasses RLS — this policy
-- exists for any direct, staff-triggered path that goes through the
-- `authenticated` role instead. There is no update/delete policy: like
-- audit_events, this is a call log and should never be mutated, though
-- (unlike audit_events) that is enforced here only by convention/omission of
-- a policy, not by the extra trigger/revoke machinery in migration 120400.
create policy "ai_generations: staff can read"
on public.ai_generations
for select
to authenticated
using (public.is_school_staff(school_id));

create policy "ai_generations: staff can insert"
on public.ai_generations
for insert
to authenticated
with check (public.is_school_staff(school_id));


-- =============================================================================
-- ai_content
-- =============================================================================
-- Staff can read everything at their school, drafts included — including
-- their own soft-deleted rows, so history/audit stays visible to staff. A
-- guardian can read a piece of content ONLY if it is about their own child,
-- it has reached status = 'published', AND it has not been soft-deleted —
-- a draft, an approved-but-not-yet-published comment, or a published
-- comment the school has since retracted (deleted_at set) is never visible
-- to a parent. Without the deleted_at check, a school soft-deleting a
-- published comment (believing they had retracted it) would not actually
-- have hidden it from the guardian — nothing else filters deleted_at on
-- this table. Guardians never get a write policy: read-only,
-- published-and-not-deleted-only. There is no delete policy either —
-- soft-delete goes through the update policy (setting deleted_at), matching
-- the soft-deletes-everywhere rule; nothing hard-deletes AI content.
--
-- Whether an update is actually a LEGAL status transition (e.g. blocking
-- draft -> published) is enforced by the trigger in migration
-- 20260718120500_ai_content_state_machine.sql, not by this policy.
create policy "ai_content: staff read all, guardians read published about their child"
on public.ai_content
for select
to authenticated
using (
    public.is_school_staff(school_id)
    or (
        status = 'published'
        and deleted_at is null
        and public.is_guardian_of_student(subject_student_id)
    )
);

create policy "ai_content: staff insert"
on public.ai_content
for insert
to authenticated
with check (public.is_school_staff(school_id));

create policy "ai_content: staff update"
on public.ai_content
for update
to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));


-- =============================================================================
-- import_batches / import_rows / external_id_map
-- =============================================================================
-- Staff-only, full CRUD, all scoped to their own school. Nobody outside
-- school staff (and nobody outside the school at all) ever sees an in-flight
-- migration.
create policy "import_batches: staff select"
on public.import_batches for select to authenticated
using (public.is_school_staff(school_id));

create policy "import_batches: staff insert"
on public.import_batches for insert to authenticated
with check (public.is_school_staff(school_id));

create policy "import_batches: staff update"
on public.import_batches for update to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "import_batches: staff delete"
on public.import_batches for delete to authenticated
using (public.is_school_staff(school_id));

create policy "import_rows: staff select"
on public.import_rows for select to authenticated
using (public.is_school_staff(school_id));

create policy "import_rows: staff insert"
on public.import_rows for insert to authenticated
with check (public.is_school_staff(school_id));

create policy "import_rows: staff update"
on public.import_rows for update to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "import_rows: staff delete"
on public.import_rows for delete to authenticated
using (public.is_school_staff(school_id));

create policy "external_id_map: staff select"
on public.external_id_map for select to authenticated
using (public.is_school_staff(school_id));

create policy "external_id_map: staff insert"
on public.external_id_map for insert to authenticated
with check (public.is_school_staff(school_id));

create policy "external_id_map: staff update"
on public.external_id_map for update to authenticated
using (public.is_school_staff(school_id))
with check (public.is_school_staff(school_id));

create policy "external_id_map: staff delete"
on public.external_id_map for delete to authenticated
using (public.is_school_staff(school_id));
