"""Escolent RLS tenant-isolation behavioural test suite.

Run against a REAL cloud Supabase Postgres database (not a local stub), with
all 8 migrations in supabase/migrations/ already applied. This is the
behavioural follow-up explicitly called out at the bottom of migration
20260718120600_rls_coverage_test.sql — that migration proves the *structure*
of RLS (every table has it enabled/forced, no wide-open policy, anon has no
grants). This file proves the *behaviour*: that a real signed-in user in
School A genuinely cannot read, insert, update, or link School B's data, and
that a guardian genuinely cannot see another family's child even within the
same school.

--------------------------------------------------------------------------
HOW TO RUN
--------------------------------------------------------------------------
Set the environment variable POOLER_DATABASE_URL to a Postgres connection
string for the target Supabase project (the pooler/session connection
string, connecting as a role with BYPASSRLS -- e.g. the `postgres` role --
so the fixture can seed data the way a trusted migration/backend job would).
Tests are skipped with a clear reason if this is not set.

    POOLER_DATABASE_URL=... pytest supabase/tests/test_rls_isolation.py -v

The connection string is NEVER logged, printed, or embedded in an assertion
message anywhere in this file -- see `_sanitize()` below, which is used on
every path where a raised exception could otherwise leak it.

--------------------------------------------------------------------------
ZERO LASTING ROWS -- the architecture that makes that a guarantee, not a hope
--------------------------------------------------------------------------
This is a real, persistent cloud database that will hold real school data
soon. Every table must have exactly the same row counts after this test run
that it had before. We never COMMIT anything:

  * ONE psycopg connection for the whole test session, autocommit=False -- an
    explicit transaction is open for the entire session and is NEVER
    committed by anything in this file.
  * All seed data (two schools, their people, a second in-school family,
    classes, enrolments, AI content, import records, audit events, prompts)
    is inserted through that one open transaction and never committed.
  * Every individual test runs inside its OWN named SAVEPOINT (see the
    autouse `_test_savepoint` fixture), rolled back at the end of that test
    -- pass, fail, or error -- so one test's writes can never leak into the
    next test, while the outer seed data (also uncommitted) survives for the
    rest of the session.
  * Every simulated database call within a test (`act()`) additionally opens
    its OWN inner savepoint, which is released on success or rolled back to
    on failure. This is what lets a test both (a) assert an expected FAILURE
    (e.g. a cross-tenant INSERT) and (b) keep issuing further statements
    afterwards in the same test -- a plain, un-savepointed error would leave
    the whole transaction aborted and unusable for anything that follows.
  * At the very end of the session, the `conn` fixture's teardown issues an
    unconditional `conn.rollback()` in a `finally` block -- this runs even if
    tests failed, raised, or the run was interrupted mid-suite (anything
    short of the process being SIGKILLed). Since nothing anywhere in this
    file ever calls `conn.commit()`, that single rollback is sufficient to
    guarantee every row this suite ever wrote is undone.
  * A separate, standalone script (run by the operator AFTER the test run,
    NOT part of this pytest session, from a brand-new connection) must
    independently re-verify zero lasting rows -- that check belongs outside
    this file on purpose: verifying "did THIS session leave anything behind"
    from a fixture inside that same session would not be an independent
    check.

--------------------------------------------------------------------------
THE IMPERSONATION MECHANISM (empirically verified against this real project
before this file was written)
--------------------------------------------------------------------------
Real Supabase's `auth.uid()` reads the GUC `request.jwt.claims`, a JSON
object (e.g. '{"sub": "<uuid>", "role": "authenticated"}') -- NOT a singular
`request.jwt.claim.sub` string. To impersonate a signed-in user:

    set local role authenticated;
    select set_config('request.jwt.claims',
                       '{"sub": "<uuid>", "role": "authenticated"}',
                       true);

Both `SET LOCAL ROLE` and `set_config(..., is_local => true)` are
transaction/subtransaction-scoped, so `ROLLBACK TO SAVEPOINT` correctly
reverts both -- this was also empirically confirmed before relying on it
here (see `test_impersonation_returns_correct_auth_uid` and
`test_rollback_to_savepoint_reverts_role_and_jwt_claim` below, which keep
proving both facts on every run rather than just trusting this comment).

--------------------------------------------------------------------------
JUDGMENT CALLS made while building this suite (flagged, not hidden)
--------------------------------------------------------------------------
  1. The seeded actor used for most cross-tenant WRITE-ATTEMPT assertions is
     each school's OWNER (created via the uninvited sign-up path), not a
     separately invited plain 'staff' role member. An owner satisfies both
     is_school_staff() AND is_school_admin(), so using the owner isolates
     the variable under test to "cross-tenant" rather than conflating it
     with "wrong role for this table" (`prompts`, `memberships`, `staff`,
     and `invites` are admin-only tables; a plain 'staff' actor would fail
     those writes for the WRONG reason, which would make the test weaker,
     not stronger). A separate, genuinely-invited 'staff' role member
     (`staff_a`/`staff_b`) is ALSO seeded and used for legitimate same-
     tenant reads, so the ordinary 'staff' role path is still exercised for
     real, just not as the actor in the cross-tenant write-attempt loop.
  2. "Cross-tenant write fails" is asserted generically (one parametrized
     test over every school_id-bearing table) using a plain foreign
     `school_id`. "Linking a School A row to a School B row" (the second
     half of task item 4) is asserted with FOUR separate, targeted tests
     that specifically try to defeat the composite foreign keys described
     in the header of 20260718120000_initial_schema.sql
     (student_guardians, enrolments, classes.homeroom_staff_id,
     ai_content.subject_student_id) -- that is a structurally different bug
     class (a row whose OWN school_id is correct but that points at a
     sibling row belonging to a different school) and deserves its own
     explicit proof rather than being folded into the generic loop.
  3. Scenario 6(c) (re-target an approved/published ai_content row's
     subject_student_id to a DIFFERENT student in the SAME school) is
     deliberately distinct from judgment call #2's cross-school retarget
     test: #2 proves the composite FK rejects a cross-school retarget
     outright; 6(c) proves the state-machine TRIGGER forces a same-school
     retarget back to 'draft' rather than silently letting a re-pointed row
     stay 'published' under a new child's name.
  4. The generic cross-tenant SELECT test (scenario 3) is run from THREE
     angles, not just one: School A's owner reading School B, School A's
     guardian reading School B, and (for symmetry -- a policy bug could in
     principle protect only one direction) School B's owner reading School
     A. Guardian-B-reads-A is not separately repeated, since the guardian
     mechanism itself is already exercised via guardian_a1 and re-running it
     for a second, structurally identical guardian would not add coverage.
"""

from __future__ import annotations

import itertools
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest

psycopg = pytest.importorskip("psycopg")
from psycopg import sql  # noqa: E402


# ---------------------------------------------------------------------------
# Connection setup
# ---------------------------------------------------------------------------

_DB_URL = os.environ.get("POOLER_DATABASE_URL") or os.environ.get("DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not _DB_URL,
    reason="POOLER_DATABASE_URL (or DATABASE_URL) is not set -- RLS isolation "
    "tests need a real Supabase Postgres connection string",
)


def _sanitize(exc: BaseException) -> str:
    """Never let a raised exception's str() leak the DSN into test output."""
    msg = str(exc)
    if _DB_URL and _DB_URL in msg:
        msg = msg.replace(_DB_URL, "<REDACTED-DSN>")
    return msg


# ---------------------------------------------------------------------------
# Seed data shape
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Seed:
    school_a: UUID
    school_b: UUID

    owner_a_user: UUID
    owner_b_user: UUID

    staff_a_user: UUID
    staff_a_staff_id: UUID
    staff_b_user: UUID
    staff_b_staff_id: UUID

    guardian_a1_user: UUID
    guardian_a1_id: UUID
    guardian_a2_user: UUID
    guardian_a2_id: UUID
    guardian_b1_user: UUID
    guardian_b1_id: UUID

    student_a1: UUID  # guardian_a1's child
    student_a2: UUID  # guardian_a2's child -- second family, same school A
    student_b1: UUID

    class_a: UUID
    class_b: UUID

    import_batch_a: UUID
    import_batch_b: UUID

    ai_generation_a: UUID
    ai_generation_b: UUID

    # Draft rows, one per school -- used by the generic cross-tenant
    # read/write loops (scenario 3 / 4).
    ai_content_a_draft: UUID
    ai_content_b_draft: UUID

    # Published rows about EACH child in school A -- used by the
    # within-school guardian-isolation test (scenario 5).
    ai_content_a1_published: UUID
    ai_content_a2_published: UUID

    # Gradebook (migration 20260727120000_gradebook.sql). One term, one
    # assignment, one submission per school -- term_a/term_b are the
    # FIRST of the four terms the schools_after_insert_seed_terms trigger
    # already seeded for every school created by `_signup` above, reused
    # rather than inserting a fifth (per the plan's own "reusing the
    # trigger-seeded terms where convenient"). A second term per school
    # (term_a_2) is seeded separately, back-to-back with no gap, purely for
    # the cross-term-scoping test (10c below) -- it must NOT overlap term_a,
    # so it starts the day after term_a's own seeded range ends.
    term_a: UUID
    term_a_2: UUID
    term_b: UUID
    assignment_a: UUID
    assignment_b: UUID
    submission_a: UUID
    submission_b: UUID

    # Attendance (migration 20260727140000_attendance.sql). One SUBMITTED
    # register + one mark + one amendment row per school -- the amendment is
    # seeded directly (not by actually re-submitting) since the fixture only
    # needs a real row to exist for the generic cross-tenant SELECT loop, the
    # same reasoning the gradebook fixture above uses for its own rows.
    attendance_register_a: UUID
    attendance_register_b: UUID
    attendance_mark_a: UUID
    attendance_mark_b: UUID
    attendance_amendment_a: UUID
    attendance_amendment_b: UUID


# All school_id-bearing tables, verbatim per the task's scenario-3/4 list,
# plus the three gradebook tables (migration 20260727120000_gradebook.sql).
SCHOOL_SCOPED_TABLES = [
    "students",
    "guardians",
    "student_guardians",
    "staff",
    "classes",
    "enrolments",
    "audit_events",
    "prompts",
    "ai_generations",
    "ai_content",
    "import_batches",
    "import_rows",
    "external_id_map",
    "invites",
    "memberships",
    "terms",
    "assignments",
    "submissions",
    "attendance_registers",
    "attendance_marks",
    "attendance_register_amendments",
]

# Subset of the above that actually has an UPDATE policy for `authenticated`
# (audit_events and ai_generations deliberately have none -- see migration
# 20260718120300_rls_policies.sql. attendance_register_amendments is the
# same shape: an append-only call log, enforced by convention/omission of a
# policy rather than the heavier trigger/revoke machinery reserved for
# audit_events itself -- see 20260727140000_attendance.sql). Excluding these
# from UPDATABLE_TABLES isn't required for the cross-school update test to
# PASS (an update denied to everyone trivially also fails for a foreign
# school), it's about keeping that test's claim honest: for these three
# tables "0 rows affected" proves blanket denial, not tenant isolation.
UPDATABLE_TABLES = [
    t for t in SCHOOL_SCOPED_TABLES if t not in ("audit_events", "ai_generations", "attendance_register_amendments")
]


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def conn():
    try:
        connection = psycopg.connect(_DB_URL, autocommit=False)
    except Exception as exc:  # pragma: no cover - environment-dependent
        pytest.skip(f"cannot connect to POOLER_DATABASE_URL: {_sanitize(exc)}")
        return
    try:
        yield connection
    finally:
        # Unconditional -- this is THE guarantee that nothing this session
        # wrote is ever persisted, regardless of what happened above.
        connection.rollback()
        connection.close()


def _signup(cur, email: str, school_name: str) -> tuple[UUID, UUID]:
    """Uninvited sign-up: fires handle_new_user, which creates a brand new
    school and makes this user its owner. Returns (user_id, school_id)."""
    user_id = uuid4()
    cur.execute(
        "insert into auth.users (id, email, raw_user_meta_data) values (%s, %s, %s)",
        (user_id, email, json.dumps({"school_name": school_name})),
    )
    cur.execute(
        "select school_id from public.memberships where user_id = %s and role = 'owner'",
        (user_id,),
    )
    row = cur.fetchone()
    assert row is not None, f"handle_new_user did not create an owner membership for {email}"
    return user_id, row[0]


def _invited_signup(cur, school_id: UUID, email: str, role: str, invited_by: UUID) -> UUID:
    """Invited sign-up: seed an invite row, then sign up with its token.
    handle_new_user looks the token up itself and joins the EXISTING school
    with the invite's role -- no new school is created."""
    token = str(uuid4())
    cur.execute(
        "insert into public.invites (school_id, email, role, token, expires_at, invited_by) "
        "values (%s, %s, %s, %s, %s, %s)",
        (school_id, email, role, token, datetime.now(timezone.utc) + timedelta(days=1), invited_by),
    )
    user_id = uuid4()
    cur.execute(
        "insert into auth.users (id, email, raw_user_meta_data) values (%s, %s, %s)",
        (user_id, email, json.dumps({"invite_token": token})),
    )
    cur.execute(
        "select 1 from public.memberships where user_id = %s and school_id = %s and role = %s and status = 'active'",
        (user_id, school_id, role),
    )
    assert cur.fetchone() is not None, f"invited sign-up for {email} did not land the expected membership"
    return user_id


def _walk_to_published(cur, content_id: UUID, approver_user_id: UUID) -> None:
    """Drive an ai_content row draft -> approved -> published, the only
    legal path per the state-machine trigger (migration 120500). This is
    used to build POSITIVE seed fixtures (a real published comment) -- the
    trigger fires for every role, including this superuser/service-role-
    equivalent connection, so this has to be done for real, not faked."""
    cur.execute(
        "update public.ai_content set status = 'approved', approved_by = %s where id = %s",
        (approver_user_id, content_id),
    )
    cur.execute(
        "update public.ai_content set status = 'published' where id = %s",
        (content_id,),
    )


@pytest.fixture(scope="session")
def seed(conn) -> Seed:
    run_tag = uuid4().hex[:8]  # keeps emails unique if this file is ever run twice against a warm connection
    with conn.cursor() as cur:
        owner_a_user, school_a = _signup(cur, f"owner-a-{run_tag}@escolent-rls-test.invalid", "RLS Test School A")
        owner_b_user, school_b = _signup(cur, f"owner-b-{run_tag}@escolent-rls-test.invalid", "RLS Test School B")
        assert school_a != school_b

        staff_a_user = _invited_signup(cur, school_a, f"staff-a-{run_tag}@escolent-rls-test.invalid", "staff", owner_a_user)
        staff_b_user = _invited_signup(cur, school_b, f"staff-b-{run_tag}@escolent-rls-test.invalid", "staff", owner_b_user)

        guardian_a1_user = _invited_signup(cur, school_a, f"guardian-a1-{run_tag}@escolent-rls-test.invalid", "guardian", owner_a_user)
        guardian_a2_user = _invited_signup(cur, school_a, f"guardian-a2-{run_tag}@escolent-rls-test.invalid", "guardian", owner_a_user)
        guardian_b1_user = _invited_signup(cur, school_b, f"guardian-b1-{run_tag}@escolent-rls-test.invalid", "guardian", owner_b_user)

        # People records (staff/guardians tables are HR/family records,
        # distinct from the auth-linking `memberships` table above).
        cur.execute(
            "insert into public.staff (school_id, user_id, first_name, last_name) "
            "values (%s, %s, 'Staff', 'A') returning id",
            (school_a, staff_a_user),
        )
        staff_a_staff_id = cur.fetchone()[0]
        cur.execute(
            "insert into public.staff (school_id, user_id, first_name, last_name) "
            "values (%s, %s, 'Staff', 'B') returning id",
            (school_b, staff_b_user),
        )
        staff_b_staff_id = cur.fetchone()[0]

        cur.execute(
            "insert into public.guardians (school_id, user_id, first_name, last_name) "
            "values (%s, %s, 'Guardian', 'A1') returning id",
            (school_a, guardian_a1_user),
        )
        guardian_a1_id = cur.fetchone()[0]
        cur.execute(
            "insert into public.guardians (school_id, user_id, first_name, last_name) "
            "values (%s, %s, 'Guardian', 'A2') returning id",
            (school_a, guardian_a2_user),
        )
        guardian_a2_id = cur.fetchone()[0]
        cur.execute(
            "insert into public.guardians (school_id, user_id, first_name, last_name) "
            "values (%s, %s, 'Guardian', 'B1') returning id",
            (school_b, guardian_b1_user),
        )
        guardian_b1_id = cur.fetchone()[0]

        # Two students in School A (two separate families) and one in School B.
        cur.execute(
            "insert into public.students (school_id, first_name, last_name, enrollment_status) "
            "values (%s, 'Student', 'A1', 'enrolled') returning id",
            (school_a,),
        )
        student_a1 = cur.fetchone()[0]
        cur.execute(
            "insert into public.students (school_id, first_name, last_name, enrollment_status) "
            "values (%s, 'Student', 'A2', 'enrolled') returning id",
            (school_a,),
        )
        student_a2 = cur.fetchone()[0]
        cur.execute(
            "insert into public.students (school_id, first_name, last_name, enrollment_status) "
            "values (%s, 'Student', 'B1', 'enrolled') returning id",
            (school_b,),
        )
        student_b1 = cur.fetchone()[0]

        cur.execute(
            "insert into public.student_guardians (school_id, student_id, guardian_id, is_primary) "
            "values (%s, %s, %s, true)",
            (school_a, student_a1, guardian_a1_id),
        )
        cur.execute(
            "insert into public.student_guardians (school_id, student_id, guardian_id, is_primary) "
            "values (%s, %s, %s, true)",
            (school_a, student_a2, guardian_a2_id),
        )
        cur.execute(
            "insert into public.student_guardians (school_id, student_id, guardian_id, is_primary) "
            "values (%s, %s, %s, true)",
            (school_b, student_b1, guardian_b1_id),
        )

        cur.execute(
            "insert into public.classes (school_id, name) values (%s, 'Class A') returning id",
            (school_a,),
        )
        class_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.classes (school_id, name) values (%s, 'Class B') returning id",
            (school_b,),
        )
        class_b = cur.fetchone()[0]

        # Both School-A students share a class, on purpose -- proves
        # guardian isolation is per-STUDENT, not just per-class.
        cur.execute(
            "insert into public.enrolments (school_id, student_id, class_id) values (%s, %s, %s)",
            (school_a, student_a1, class_a),
        )
        cur.execute(
            "insert into public.enrolments (school_id, student_id, class_id) values (%s, %s, %s)",
            (school_a, student_a2, class_a),
        )
        cur.execute(
            "insert into public.enrolments (school_id, student_id, class_id) values (%s, %s, %s)",
            (school_b, student_b1, class_b),
        )

        cur.execute(
            "insert into public.import_batches (school_id, source_system) values (%s, 'seed_csv') returning id",
            (school_a,),
        )
        import_batch_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.import_batches (school_id, source_system) values (%s, 'seed_csv') returning id",
            (school_b,),
        )
        import_batch_b = cur.fetchone()[0]
        cur.execute(
            "insert into public.import_rows (school_id, batch_id, raw) values (%s, %s, '{}'::jsonb)",
            (school_a, import_batch_a),
        )
        cur.execute(
            "insert into public.import_rows (school_id, batch_id, raw) values (%s, %s, '{}'::jsonb)",
            (school_b, import_batch_b),
        )

        cur.execute(
            "insert into public.external_id_map (school_id, entity_table, entity_id, source_system, external_id) "
            "values (%s, 'students', %s, 'seed_sis', %s)",
            (school_a, student_a1, f"ext-a-{run_tag}"),
        )
        cur.execute(
            "insert into public.external_id_map (school_id, entity_table, entity_id, source_system, external_id) "
            "values (%s, 'students', %s, 'seed_sis', %s)",
            (school_b, student_b1, f"ext-b-{run_tag}"),
        )

        cur.execute(
            "insert into public.prompts (school_id, key, version, template) "
            "values (%s, 'seed.school_override', 1, 'x') returning id",
            (school_a,),
        )
        cur.execute(
            "insert into public.prompts (school_id, key, version, template) "
            "values (%s, 'seed.school_override', 1, 'x') returning id",
            (school_b,),
        )

        cur.execute(
            "insert into public.ai_generations (school_id, task, model, status) "
            "values (%s, 'seed_task', 'claude-haiku', 'ok') returning id",
            (school_a,),
        )
        ai_generation_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.ai_generations (school_id, task, model, status) "
            "values (%s, 'seed_task', 'claude-haiku', 'ok') returning id",
            (school_b,),
        )
        ai_generation_b = cur.fetchone()[0]

        # Draft ai_content, one per school -- for the generic cross-tenant loops.
        cur.execute(
            "insert into public.ai_content (school_id, content_type, subject_student_id, ai_generation_id, body) "
            "values (%s, 'report_comment', %s, %s, '{}'::jsonb) returning id",
            (school_a, student_a1, ai_generation_a),
        )
        ai_content_a_draft = cur.fetchone()[0]
        cur.execute(
            "insert into public.ai_content (school_id, content_type, subject_student_id, ai_generation_id, body) "
            "values (%s, 'report_comment', %s, %s, '{}'::jsonb) returning id",
            (school_b, student_b1, ai_generation_b),
        )
        ai_content_b_draft = cur.fetchone()[0]

        # Published ai_content about EACH School-A child -- for the
        # within-school guardian-isolation test (scenario 5): guardian_a1
        # must be able to read the one about student_a1 and NOT the one
        # about student_a2, even though both are genuinely published.
        #
        # Each gets its OWN ai_generations row, not a reuse of ai_generation_a --
        # ai_content_ai_generation_id_uidx (20260721100000_ai_log_idempotency_keys.sql)
        # now enforces at most one ai_content row per ai_generations row, matching
        # the real gateway's own usage (lib/ai/gateway.ts never creates more than one
        # ai_content row per ai.run() call). Nothing in this suite ever reads
        # ai_generation_a/b back out for an assertion -- they exist purely to satisfy
        # the composite FK -- so giving each published row its own generation costs
        # nothing semantically and keeps this fixture honest about the invariant.
        cur.execute(
            "insert into public.ai_generations (school_id, task, model, status) "
            "values (%s, 'seed_task', 'claude-haiku', 'ok') returning id",
            (school_a,),
        )
        ai_generation_a1_published = cur.fetchone()[0]
        cur.execute(
            "insert into public.ai_content (school_id, content_type, subject_student_id, ai_generation_id, body) "
            "values (%s, 'report_comment', %s, %s, '{\"text\": \"about A1\"}'::jsonb) returning id",
            (school_a, student_a1, ai_generation_a1_published),
        )
        ai_content_a1_published = cur.fetchone()[0]
        _walk_to_published(cur, ai_content_a1_published, owner_a_user)

        cur.execute(
            "insert into public.ai_generations (school_id, task, model, status) "
            "values (%s, 'seed_task', 'claude-haiku', 'ok') returning id",
            (school_a,),
        )
        ai_generation_a2_published = cur.fetchone()[0]
        cur.execute(
            "insert into public.ai_content (school_id, content_type, subject_student_id, ai_generation_id, body) "
            "values (%s, 'report_comment', %s, %s, '{\"text\": \"about A2\"}'::jsonb) returning id",
            (school_a, student_a2, ai_generation_a2_published),
        )
        ai_content_a2_published = cur.fetchone()[0]
        _walk_to_published(cur, ai_content_a2_published, owner_a_user)

        # One audit event per school, written the only sanctioned way: via
        # log_event(), as this trusted (service_role-equivalent) connection.
        cur.execute(
            "select public.log_event(%s, 'system', %s, 'seed', 'seed_event', 'students', %s, null, null, null)",
            (school_a, owner_a_user, str(student_a1)),
        )
        cur.execute(
            "select public.log_event(%s, 'system', %s, 'seed', 'seed_event', 'students', %s, null, null, null)",
            (school_b, owner_b_user, str(student_b1)),
        )

        # Gradebook (migration 20260727120000_gradebook.sql). `_signup` above
        # already fired schools_after_insert_seed_terms for both schools, so
        # each has 4 default terms -- reuse the first one (sort_order 1)
        # rather than inserting a fifth.
        cur.execute(
            "select id from public.terms where school_id = %s order by sort_order asc limit 1",
            (school_a,),
        )
        term_a = cur.fetchone()[0]
        cur.execute(
            "select id from public.terms where school_id = %s order by sort_order asc limit 1",
            (school_b,),
        )
        term_b = cur.fetchone()[0]

        # A second, far-future term for School A ONLY -- used purely by the
        # cross-term-scoping test (10c) to prove an assignment scoped to
        # term_a does not appear when filtering by a DIFFERENT term in the
        # SAME school. Dated in 2099 specifically so it can never collide
        # with whatever the trigger's own seeded 4-term range for the
        # CURRENT year happens to be, without this fixture needing to know
        # those dates.
        cur.execute(
            "insert into public.terms (school_id, name, starts_on, ends_on, sort_order) "
            "values (%s, 'Seed Future Term', '2099-01-01', '2099-03-01', 99) returning id",
            (school_a,),
        )
        term_a_2 = cur.fetchone()[0]

        cur.execute(
            "insert into public.assignments (school_id, class_id, term_id, title, points_possible, created_by) "
            "values (%s, %s, %s, 'Seed Assessment A', 50, %s) returning id",
            (school_a, class_a, term_a, staff_a_staff_id),
        )
        assignment_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.assignments (school_id, class_id, term_id, title, points_possible, created_by) "
            "values (%s, %s, %s, 'Seed Assessment B', 50, %s) returning id",
            (school_b, class_b, term_b, staff_b_staff_id),
        )
        assignment_b = cur.fetchone()[0]

        cur.execute(
            "insert into public.submissions (school_id, assignment_id, student_id, term_id, score, grade_status, graded_by) "
            "values (%s, %s, %s, %s, 42, 'final', %s) returning id",
            (school_a, assignment_a, student_a1, term_a, staff_a_staff_id),
        )
        submission_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.submissions (school_id, assignment_id, student_id, term_id, score, grade_status, graded_by) "
            "values (%s, %s, %s, %s, 42, 'final', %s) returning id",
            (school_b, assignment_b, student_b1, term_b, staff_b_staff_id),
        )
        submission_b = cur.fetchone()[0]

        # Attendance (migration 20260727140000_attendance.sql). One
        # SUBMITTED register + one mark per school, dated in 2099 (same
        # reasoning as term_a_2 above: guaranteed never to collide with
        # anything else this fixture or a real school's own data could
        # plausibly contain).
        cur.execute(
            "insert into public.attendance_registers "
            "(school_id, class_id, date, status, submitted_by, submitted_at, submitted_via) "
            "values (%s, %s, '2099-02-02', 'submitted', %s, now(), 'manual') returning id",
            (school_a, class_a, staff_a_staff_id),
        )
        attendance_register_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.attendance_registers "
            "(school_id, class_id, date, status, submitted_by, submitted_at, submitted_via) "
            "values (%s, %s, '2099-02-02', 'submitted', %s, now(), 'manual') returning id",
            (school_b, class_b, staff_b_staff_id),
        )
        attendance_register_b = cur.fetchone()[0]

        cur.execute(
            "insert into public.attendance_marks (school_id, register_id, student_id, status) "
            "values (%s, %s, %s, 'present') returning id",
            (school_a, attendance_register_a, student_a1),
        )
        attendance_mark_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.attendance_marks (school_id, register_id, student_id, status) "
            "values (%s, %s, %s, 'present') returning id",
            (school_b, attendance_register_b, student_b1),
        )
        attendance_mark_b = cur.fetchone()[0]

        cur.execute(
            "insert into public.attendance_register_amendments (school_id, register_id, amended_by, before, after) "
            "values (%s, %s, %s, '[]'::jsonb, '[]'::jsonb) returning id",
            (school_a, attendance_register_a, staff_a_staff_id),
        )
        attendance_amendment_a = cur.fetchone()[0]
        cur.execute(
            "insert into public.attendance_register_amendments (school_id, register_id, amended_by, before, after) "
            "values (%s, %s, %s, '[]'::jsonb, '[]'::jsonb) returning id",
            (school_b, attendance_register_b, staff_b_staff_id),
        )
        attendance_amendment_b = cur.fetchone()[0]

    return Seed(
        school_a=school_a,
        school_b=school_b,
        owner_a_user=owner_a_user,
        owner_b_user=owner_b_user,
        staff_a_user=staff_a_user,
        staff_a_staff_id=staff_a_staff_id,
        staff_b_user=staff_b_user,
        staff_b_staff_id=staff_b_staff_id,
        guardian_a1_user=guardian_a1_user,
        guardian_a1_id=guardian_a1_id,
        guardian_a2_user=guardian_a2_user,
        guardian_a2_id=guardian_a2_id,
        guardian_b1_user=guardian_b1_user,
        guardian_b1_id=guardian_b1_id,
        student_a1=student_a1,
        student_a2=student_a2,
        student_b1=student_b1,
        class_a=class_a,
        class_b=class_b,
        import_batch_a=import_batch_a,
        import_batch_b=import_batch_b,
        ai_generation_a=ai_generation_a,
        ai_generation_b=ai_generation_b,
        ai_content_a_draft=ai_content_a_draft,
        ai_content_b_draft=ai_content_b_draft,
        ai_content_a1_published=ai_content_a1_published,
        ai_content_a2_published=ai_content_a2_published,
        term_a=term_a,
        term_a_2=term_a_2,
        term_b=term_b,
        assignment_a=assignment_a,
        assignment_b=assignment_b,
        submission_a=submission_a,
        submission_b=submission_b,
        attendance_register_a=attendance_register_a,
        attendance_register_b=attendance_register_b,
        attendance_mark_a=attendance_mark_a,
        attendance_mark_b=attendance_mark_b,
        attendance_amendment_a=attendance_amendment_a,
        attendance_amendment_b=attendance_amendment_b,
    )


_savepoint_counter = itertools.count()


@pytest.fixture(autouse=True)
def _test_savepoint(conn, request):
    """Wraps EVERY test in its own named savepoint, rolled back at teardown
    -- unconditionally, so one test's writes/role-switches never leak into
    the next, while the (uncommitted) outer seed data survives."""
    safe_name = re.sub(r"[^0-9a-zA-Z_]", "_", request.node.name)
    name = f"test_{next(_savepoint_counter)}_{safe_name}"[:63]  # Postgres identifier length limit
    with conn.cursor() as cur:
        cur.execute(sql.SQL("savepoint {}").format(sql.Identifier(name)))
    yield
    with conn.cursor() as cur:
        # Works even if the test left the transaction in an aborted
        # sub-transaction state (an uncaught, un-recovered error) --
        # ROLLBACK TO SAVEPOINT is specifically designed to recover from
        # that, unlike an ordinary statement.
        cur.execute(sql.SQL("rollback to savepoint {}").format(sql.Identifier(name)))


def act(conn, uid, sql_text: str, params=(), *, fetch: bool = True, role: str = "authenticated"):
    """Run `sql_text` impersonating the given user id (or unauthenticated,
    if uid is None) as Postgres role `role`. Wrapped in its own savepoint:
    released on success (the effect persists up into the enclosing test's
    savepoint, so later act() calls in the same test see it), rolled back to
    on failure (so the test can keep going after asserting an expected
    failure). The caller is responsible for closing over `conn`/`seed`.
    """
    name = f"act_{next(_savepoint_counter)}"
    with conn.cursor() as cur:
        cur.execute(sql.SQL("savepoint {}").format(sql.Identifier(name)))
        try:
            cur.execute(sql.SQL("set local role {}").format(sql.Identifier(role)))
            claims = {"role": role}
            if uid is not None:
                claims["sub"] = str(uid)
            cur.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
            cur.execute(sql_text, params)
            result = cur.fetchall() if fetch else cur.rowcount
            cur.execute(sql.SQL("release savepoint {}").format(sql.Identifier(name)))
            return result
        except Exception:
            cur.execute(sql.SQL("rollback to savepoint {}").format(sql.Identifier(name)))
            raise


def read_school_col(conn, uid, table: str, foreign_school_id: UUID):
    """The generic scenario-3 query: as `uid`, select every row of `table`
    that belongs to `foreign_school_id`. Used to assert zero rows."""
    query = sql.SQL("select school_id from public.{} where school_id = %s").format(sql.Identifier(table))
    return act(conn, uid, query, (foreign_school_id,))


# ---------------------------------------------------------------------------
# 0. Seed sanity + the impersonation mechanism itself
# ---------------------------------------------------------------------------


def test_seed_produced_two_distinct_schools_with_expected_shape(seed: Seed):
    assert seed.school_a != seed.school_b
    assert len({seed.owner_a_user, seed.owner_b_user, seed.staff_a_user, seed.staff_b_user,
                seed.guardian_a1_user, seed.guardian_a2_user, seed.guardian_b1_user}) == 7
    assert len({seed.student_a1, seed.student_a2, seed.student_b1}) == 3


@pytest.mark.parametrize(
    "user_attr",
    ["owner_a_user", "owner_b_user", "staff_a_user", "guardian_a1_user", "guardian_a2_user", "guardian_b1_user"],
)
def test_impersonation_returns_correct_auth_uid(conn, seed: Seed, user_attr: str):
    uid = getattr(seed, user_attr)
    rows = act(conn, uid, "select auth.uid()")
    assert rows == [(uid,)], f"auth.uid() did not reflect the impersonated user for {user_attr}"


def test_unauthenticated_session_has_null_auth_uid(conn, seed: Seed):
    rows = act(conn, None, "select auth.uid()")
    assert rows == [(None,)]


def test_rollback_to_savepoint_reverts_role_and_jwt_claim(conn, seed: Seed):
    # This deliberately tests the FAILURE-recovery path, not a successful
    # act() call. Postgres's RELEASE SAVEPOINT (what act() does on SUCCESS)
    # does NOT undo a SET LOCAL / set_config(..., true) made inside that
    # savepoint -- it merges the change up into the enclosing transaction,
    # on purpose, so several act() calls in the same test can build on each
    # other (see e.g. test_editing_approved_content_body_forces_redraft,
    # which switches actors three times in one test). Only ROLLBACK TO
    # SAVEPOINT (what act() does on FAILURE, in its `except` branch) actually
    # reverts role + claim -- and that recovery path is what every
    # `pytest.raises(...)` test in this suite depends on to keep running
    # afterward, so it is what this regression test actually needs to prove.
    with pytest.raises(psycopg.Error):
        act(conn, seed.owner_a_user, "select 1 / 0")
    with conn.cursor() as cur:
        cur.execute("select current_user, auth.uid()")
        current_user, auth_uid = cur.fetchone()
    assert current_user != "authenticated"
    assert auth_uid is None


# ---------------------------------------------------------------------------
# 3. Cross-school SELECT must return zero rows, on every school_id table.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("table", SCHOOL_SCOPED_TABLES)
def test_school_a_owner_cannot_select_school_b_rows(conn, seed: Seed, table: str):
    rows = read_school_col(conn, seed.owner_a_user, table, seed.school_b)
    assert rows == [], f"School A's owner could read School B's rows in {table}: {rows}"


@pytest.mark.parametrize("table", SCHOOL_SCOPED_TABLES)
def test_school_a_guardian_cannot_select_school_b_rows(conn, seed: Seed, table: str):
    rows = read_school_col(conn, seed.guardian_a1_user, table, seed.school_b)
    assert rows == [], f"School A's guardian could read School B's rows in {table}: {rows}"


@pytest.mark.parametrize("table", SCHOOL_SCOPED_TABLES)
def test_school_b_owner_cannot_select_school_a_rows(conn, seed: Seed, table: str):
    # Symmetry check -- a policy bug could in principle protect only one
    # direction (e.g. an accidentally-swapped is_school_member() argument).
    rows = read_school_col(conn, seed.owner_b_user, table, seed.school_a)
    assert rows == [], f"School B's owner could read School A's rows in {table}: {rows}"


# ---------------------------------------------------------------------------
# 4a. Cross-school INSERT must fail, on every school_id table.
# ---------------------------------------------------------------------------


def _cross_tenant_insert(table: str, seed: Seed):
    """Returns (sql_text, params) for an INSERT attempt, issued by School A's
    owner, that claims school_id = School B. Content columns otherwise
    reference School A's OWN data, so the only thing "wrong" with the
    attempt is the tenant -- isolating exactly the variable under test."""
    b = seed.school_b
    if table == "students":
        return ("insert into public.students (school_id, first_name, last_name, enrollment_status) "
                "values (%s, 'Cross', 'Tenant', 'enrolled')", (b,))
    if table == "guardians":
        return ("insert into public.guardians (school_id, first_name, last_name) values (%s, 'Cross', 'Tenant')", (b,))
    if table == "student_guardians":
        return ("insert into public.student_guardians (school_id, student_id, guardian_id) values (%s, %s, %s)",
                (b, seed.student_a1, seed.guardian_a1_id))
    if table == "staff":
        return ("insert into public.staff (school_id, first_name, last_name) values (%s, 'Cross', 'Tenant')", (b,))
    if table == "classes":
        return ("insert into public.classes (school_id, name) values (%s, 'Cross Tenant Class')", (b,))
    if table == "enrolments":
        return ("insert into public.enrolments (school_id, student_id, class_id) values (%s, %s, %s)",
                (b, seed.student_a1, seed.class_a))
    if table == "audit_events":
        return ("insert into public.audit_events (school_id, actor_type, action, entity_table, entity_id) "
                "values (%s, 'human', 'cross_tenant_probe', 'students', %s)", (b, str(seed.student_a1)))
    if table == "prompts":
        return ("insert into public.prompts (school_id, key, version, template) values (%s, 'cross.tenant', 1, 'x')", (b,))
    if table == "ai_generations":
        return ("insert into public.ai_generations (school_id, task, model, status) "
                "values (%s, 'cross_tenant_probe', 'claude-haiku', 'ok')", (b,))
    if table == "ai_content":
        return ("insert into public.ai_content (school_id, content_type, body) "
                "values (%s, 'report_comment', '{}'::jsonb)", (b,))
    if table == "import_batches":
        return ("insert into public.import_batches (school_id, source_system) values (%s, 'cross_tenant_probe')", (b,))
    if table == "import_rows":
        return ("insert into public.import_rows (school_id, batch_id, raw) values (%s, %s, '{}'::jsonb)",
                (b, seed.import_batch_a))
    if table == "external_id_map":
        return ("insert into public.external_id_map (school_id, entity_table, entity_id, source_system, external_id) "
                "values (%s, 'students', %s, 'cross_tenant_probe', %s)",
                (b, seed.student_a1, f"cross-{uuid4()}"))
    if table == "invites":
        return ("insert into public.invites (school_id, email, role, token, expires_at) "
                "values (%s, 'cross@tenant.test', 'staff', %s, now() + interval '1 day')",
                (b, str(uuid4())))
    if table == "memberships":
        return ("insert into public.memberships (school_id, user_id, role, status) values (%s, %s, 'staff', 'active')",
                (b, seed.owner_a_user))
    if table == "terms":
        # A far-future, non-overlapping range so the ONLY thing that could
        # reject this insert is the cross-tenant check itself (school_id),
        # never the terms_no_overlap_per_school exclusion constraint --
        # isolating exactly the variable under test, same as every other
        # payload in this function.
        return ("insert into public.terms (school_id, name, starts_on, ends_on) "
                "values (%s, 'Cross Tenant Term', '2098-01-01', '2098-03-01')", (b,))
    if table == "assignments":
        return ("insert into public.assignments (school_id, class_id, title) values (%s, %s, 'Cross Tenant Assessment')",
                (b, seed.class_a))
    if table == "submissions":
        return ("insert into public.submissions (school_id, assignment_id, student_id) values (%s, %s, %s)",
                (b, seed.assignment_a, seed.student_a1))
    if table == "attendance_registers":
        # A far-future, non-colliding date -- same isolation-only intent as
        # terms_no_overlap_per_school's own cross-tenant payload above (the
        # (class_id, date) unique index is the only OTHER thing that could
        # reject this insert, and School A's own seed register is dated
        # 2099-02-02, so 2099-03-03 here can never collide with it).
        return ("insert into public.attendance_registers (school_id, class_id, date) values (%s, %s, '2099-03-03')",
                (b, seed.class_a))
    if table == "attendance_marks":
        return ("insert into public.attendance_marks (school_id, register_id, student_id, status) "
                "values (%s, %s, %s, 'present')",
                (b, seed.attendance_register_a, seed.student_a1))
    if table == "attendance_register_amendments":
        return ("insert into public.attendance_register_amendments (school_id, register_id, before, after) "
                "values (%s, %s, '[]'::jsonb, '[]'::jsonb)",
                (b, seed.attendance_register_a))
    raise AssertionError(f"no cross-tenant insert payload defined for {table}")


@pytest.mark.parametrize("table", SCHOOL_SCOPED_TABLES)
def test_school_a_owner_cannot_insert_school_b_row(conn, seed: Seed, table: str):
    sql_text, params = _cross_tenant_insert(table, seed)
    with pytest.raises(psycopg.Error):
        act(conn, seed.owner_a_user, sql_text, params, fetch=False)


# ---------------------------------------------------------------------------
# 4b. Cross-school UPDATE must affect zero rows (RLS filters silently via
#     USING, rather than raising -- the reference-pattern's expected shape).
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("table", UPDATABLE_TABLES)
def test_school_a_owner_cannot_update_school_b_rows(conn, seed: Seed, table: str):
    query = sql.SQL("update public.{} set id = id where school_id = %s").format(sql.Identifier(table))
    affected = act(conn, seed.owner_a_user, query, (seed.school_b,), fetch=False)
    assert affected == 0, f"School A's owner updated {affected} row(s) belonging to School B in {table}"


# ---------------------------------------------------------------------------
# 4c. Linking a School A row to a School B row -- composite-FK defenses.
# ---------------------------------------------------------------------------


def test_cannot_link_school_a_student_to_school_b_guardian(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.student_guardians (school_id, student_id, guardian_id) values (%s, %s, %s)",
            (seed.school_a, seed.student_a1, seed.guardian_b1_id),
            fetch=False,
        )


def test_cannot_enrol_school_a_student_into_school_b_class(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.enrolments (school_id, student_id, class_id) values (%s, %s, %s)",
            (seed.school_a, seed.student_a1, seed.class_b),
            fetch=False,
        )


def test_cannot_set_class_homeroom_to_school_b_staff(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "update public.classes set homeroom_staff_id = %s where id = %s and school_id = %s",
            (seed.staff_b_staff_id, seed.class_a, seed.school_a),
            fetch=False,
        )


def test_cannot_retarget_ai_content_to_school_b_student(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "update public.ai_content set subject_student_id = %s where id = %s and school_id = %s",
            (seed.student_b1, seed.ai_content_a_draft, seed.school_a),
            fetch=False,
        )


# ---------------------------------------------------------------------------
# 4d. Positive control -- legitimate same-tenant writes still work. Without
#     this, a suite that is merely too STRICT (denying everything) would
#     pass every test above for the wrong reason.
# ---------------------------------------------------------------------------


def test_school_a_owner_can_insert_within_their_own_school(conn, seed: Seed):
    affected = act(
        conn, seed.owner_a_user,
        "insert into public.students (school_id, first_name, last_name, enrollment_status) "
        "values (%s, 'Legit', 'Insert', 'enrolled')",
        (seed.school_a,),
        fetch=False,
    )
    assert affected == 1


def test_school_a_guardian_can_read_their_own_child(conn, seed: Seed):
    rows = act(conn, seed.guardian_a1_user, "select id from public.students where id = %s", (seed.student_a1,))
    assert rows == [(seed.student_a1,)]


# ---------------------------------------------------------------------------
# 5. Within School A: Guardian 1 cannot see Student 2's records, even though
#    both children are in the same school.
# ---------------------------------------------------------------------------


def test_guardian_cannot_read_another_students_record_same_school(conn, seed: Seed):
    rows = act(conn, seed.guardian_a1_user, "select id from public.students where id = %s", (seed.student_a2,))
    assert rows == [], "Guardian 1 could read Student 2's student record"


def test_guardian_cannot_read_another_students_enrolments_same_school(conn, seed: Seed):
    rows = act(
        conn, seed.guardian_a1_user,
        "select id from public.enrolments where student_id = %s", (seed.student_a2,),
    )
    assert rows == [], "Guardian 1 could read Student 2's enrolments"


def test_guardian_cannot_read_another_students_published_ai_content_same_school(conn, seed: Seed):
    rows = act(
        conn, seed.guardian_a1_user,
        "select id from public.ai_content where id = %s", (seed.ai_content_a2_published,),
    )
    assert rows == [], "Guardian 1 could read a PUBLISHED ai_content row about Student 2"


def test_guardian_can_read_everything_about_their_own_child(conn, seed: Seed):
    student_rows = act(conn, seed.guardian_a1_user, "select id from public.students where id = %s", (seed.student_a1,))
    assert student_rows == [(seed.student_a1,)]

    enrolment_rows = act(
        conn, seed.guardian_a1_user,
        "select student_id from public.enrolments where student_id = %s", (seed.student_a1,),
    )
    assert enrolment_rows == [(seed.student_a1,)]

    content_rows = act(
        conn, seed.guardian_a1_user,
        "select id from public.ai_content where id = %s", (seed.ai_content_a1_published,),
    )
    assert content_rows == [(seed.ai_content_a1_published,)]


# ---------------------------------------------------------------------------
# 6. ai_content state machine trigger, exercised via a real impersonated
#    staff session (not a raw superuser statement).
# ---------------------------------------------------------------------------


def test_human_authored_content_cannot_be_inserted_as_published(conn, seed: Seed):
    """Guarantee #1 (migration 120500): every new row, human- or AI-authored,
    must be born a draft. A human-authored row inserted directly at
    'published' with no approver must be rejected."""
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "insert into public.ai_content (school_id, content_type, authored_by, status, body) "
            "values (%s, 'parent_message', 'human', 'published', '{}'::jsonb)",
            (seed.school_a,),
            fetch=False,
        )


def test_editing_approved_content_body_forces_redraft(conn, seed: Seed):
    """Guarantee #2 (migration 120500): editing body on an approved row must
    silently force it back to draft with approver info cleared -- not
    silently let the swapped body ride on the original approval."""
    # Build a fresh approved (not yet published) row as staff, inside THIS
    # test's savepoint, so its own teardown discards it.
    row = act(
        conn, seed.staff_a_user,
        "insert into public.ai_content (school_id, content_type, subject_student_id, body) "
        "values (%s, 'report_comment', %s, '{\"text\": \"original\"}'::jsonb) returning id",
        (seed.school_a, seed.student_a1),
    )
    content_id = row[0][0]

    act(
        conn, seed.owner_a_user,  # owner satisfies the approver-is-active-staff check
        "update public.ai_content set status = 'approved', approved_by = %s where id = %s",
        (seed.owner_a_user, content_id),
        fetch=False,
    )

    # Edit the body only -- status is left untouched in this statement.
    act(
        conn, seed.staff_a_user,
        "update public.ai_content set body = '{\"text\": \"swapped after approval\"}'::jsonb where id = %s",
        (content_id,),
        fetch=False,
    )

    rows = act(
        conn, seed.staff_a_user,
        "select status, approved_by, approved_at, body ->> 'text' from public.ai_content where id = %s",
        (content_id,),
    )
    status, approved_by, approved_at, text = rows[0]
    assert status == "draft", f"expected forced redraft, got status={status!r}"
    assert approved_by is None
    assert approved_at is None
    assert text == "swapped after approval", "the edit itself should still be saved"


def test_retargeting_approved_content_to_a_different_same_school_student_forces_redraft(conn, seed: Seed):
    """Guarantee #2's bonus case (6c): re-pointing subject_student_id on an
    approved/published row to a DIFFERENT student in the SAME school must
    also force redraft -- the composite FK allows it (same school), so only
    the trigger stands between this and a guardian seeing another child's
    approved content under 'published'."""
    row = act(
        conn, seed.staff_a_user,
        "insert into public.ai_content (school_id, content_type, subject_student_id, body) "
        "values (%s, 'report_comment', %s, '{\"text\": \"about A1 originally\"}'::jsonb) returning id",
        (seed.school_a, seed.student_a1),
    )
    content_id = row[0][0]
    act(
        conn, seed.owner_a_user,
        "update public.ai_content set status = 'approved', approved_by = %s where id = %s",
        (seed.owner_a_user, content_id),
        fetch=False,
    )
    act(
        conn, seed.owner_a_user,
        "update public.ai_content set status = 'published' where id = %s",
        (content_id,),
        fetch=False,
    )

    # Re-target to student_a2 -- SAME school, so the composite FK allows it.
    act(
        conn, seed.staff_a_user,
        "update public.ai_content set subject_student_id = %s where id = %s",
        (seed.student_a2, content_id),
        fetch=False,
    )

    rows = act(
        conn, seed.staff_a_user,
        "select status, approved_by, approved_at, published_at, subject_student_id "
        "from public.ai_content where id = %s",
        (content_id,),
    )
    status, approved_by, approved_at, published_at, subject = rows[0]
    assert status == "draft", f"expected forced redraft after retarget, got status={status!r}"
    assert approved_by is None
    assert approved_at is None
    assert published_at is None
    assert subject == seed.student_a2, "the retarget itself should still be saved"


# ---------------------------------------------------------------------------
# 7. audit_events is append-only from the app's perspective: no direct
#    INSERT, no log_event() RPC -- only this trusted connection may write.
# ---------------------------------------------------------------------------


def test_authenticated_staff_cannot_insert_directly_into_audit_events(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "insert into public.audit_events (school_id, actor_type, action, entity_table, entity_id) "
            "values (%s, 'human', 'attempted_direct_write', 'students', %s)",
            (seed.school_a, str(seed.student_a1)),
            fetch=False,
        )


def test_authenticated_staff_cannot_call_log_event_rpc(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "select public.log_event(%s, 'human', %s, 'forged', 'attempted_rpc_call', 'students', %s, null, null, null)",
            (seed.school_a, seed.staff_a_user, str(seed.student_a1)),
        )


def test_service_role_equivalent_connection_can_write_via_log_event(conn, seed: Seed):
    # No role switch -- this is the raw, trusted (service_role-equivalent,
    # BYPASSRLS) connection this whole session runs as, exactly the actor
    # the task describes as the only legitimate caller of log_event().
    with conn.cursor() as cur:
        cur.execute("savepoint log_event_probe")
        try:
            cur.execute(
                "select public.log_event(%s, 'system', %s, 'trusted_job', 'probe_event', 'students', %s, null, null, null)",
                (seed.school_a, seed.owner_a_user, str(seed.student_a1)),
            )
            new_id = cur.fetchone()[0]
            assert new_id is not None
            cur.execute("select count(*) from public.audit_events where id = %s", (new_id,))
            assert cur.fetchone()[0] == 1
        finally:
            cur.execute("rollback to savepoint log_event_probe")


# ---------------------------------------------------------------------------
# 8. import_batches / import_rows / external_id_map -- within-school
#    staff-vs-guardian denial, and DELETE-policy coverage. These three
#    tables previously only had cross-tenant SELECT/INSERT/UPDATE proven
#    (see the file header and this suite's own SCHOOL_SCOPED_TABLES /
#    UPDATABLE_TABLES loops above) -- the migration-agent import feature
#    (web/app/(app)/import/**) is the first real bulk-write surface to touch
#    these tables, so this is the natural moment to close that gap.
# ---------------------------------------------------------------------------

IMPORT_TABLES = ["import_batches", "import_rows", "external_id_map"]


def _seed_import_fixture(conn, seed: Seed) -> tuple[UUID, UUID, UUID]:
    """Creates one fresh import_batches row + one import_rows row + one
    external_id_map row, all scoped to School A, via a LEGITIMATE staff
    insert (act() as staff_a_user, the real 'staff' role -- not the owner
    used elsewhere in this file for cross-tenant probes). Everything here
    happens inside the CALLING test's own savepoint (see `_test_savepoint`),
    so teardown discards it along with anything else the test did -- this
    fixture does not persist across tests and needs no cleanup of its own.
    Returns (batch_id, row_id, map_id)."""
    batch_row = act(
        conn, seed.staff_a_user,
        "insert into public.import_batches (school_id, source_system) "
        "values (%s, 'guardian_denial_probe') returning id",
        (seed.school_a,),
    )
    batch_id = batch_row[0][0]
    row_row = act(
        conn, seed.staff_a_user,
        "insert into public.import_rows (school_id, batch_id, raw) values (%s, %s, '{}'::jsonb) returning id",
        (seed.school_a, batch_id),
    )
    row_id = row_row[0][0]
    map_row = act(
        conn, seed.staff_a_user,
        "insert into public.external_id_map (school_id, entity_table, entity_id, source_system, external_id) "
        "values (%s, 'students', %s, 'guardian_denial_probe', %s) returning id",
        (seed.school_a, seed.student_a1, f"guardian-denial-{uuid4()}"),
    )
    map_id = map_row[0][0]
    return batch_id, row_id, map_id


def _import_table_target_id(table: str, batch_id: UUID, row_id: UUID, map_id: UUID) -> UUID:
    return {"import_batches": batch_id, "import_rows": row_id, "external_id_map": map_id}[table]


def _guardian_insert_stmt(table: str, seed: Seed, batch_id: UUID):
    """A legitimate-shaped (same-school, real FK targets) INSERT attempt for
    `table`, issued as a guardian -- isolates "wrong ROLE" as the only thing
    under test, exactly like this file's existing cross-tenant probes
    isolate "wrong SCHOOL" (see `_cross_tenant_insert`'s own comment)."""
    if table == "import_batches":
        return (
            "insert into public.import_batches (school_id, source_system) values (%s, 'guardian_probe')",
            (seed.school_a,),
        )
    if table == "import_rows":
        return (
            "insert into public.import_rows (school_id, batch_id, raw) values (%s, %s, '{}'::jsonb)",
            (seed.school_a, batch_id),
        )
    if table == "external_id_map":
        return (
            "insert into public.external_id_map (school_id, entity_table, entity_id, source_system, external_id) "
            "values (%s, 'students', %s, 'guardian_probe', %s)",
            (seed.school_a, seed.student_a1, f"guardian-probe-{uuid4()}"),
        )
    raise AssertionError(f"no guardian-insert payload defined for {table}")


@pytest.mark.parametrize("table", IMPORT_TABLES)
def test_guardian_cannot_select_import_tables_same_school(conn, seed: Seed, table: str):
    batch_id, row_id, map_id = _seed_import_fixture(conn, seed)
    target_id = _import_table_target_id(table, batch_id, row_id, map_id)
    query = sql.SQL("select id from public.{} where id = %s").format(sql.Identifier(table))
    rows = act(conn, seed.guardian_a1_user, query, (target_id,))
    assert rows == [], f"Guardian could SELECT a same-school row from {table} -- its policy is staff-only"


@pytest.mark.parametrize("table", IMPORT_TABLES)
def test_guardian_cannot_insert_import_tables_same_school(conn, seed: Seed, table: str):
    batch_id, _row_id, _map_id = _seed_import_fixture(conn, seed)
    stmt, params = _guardian_insert_stmt(table, seed, batch_id)
    with pytest.raises(psycopg.Error):
        act(conn, seed.guardian_a1_user, stmt, params, fetch=False)


@pytest.mark.parametrize("table", IMPORT_TABLES)
def test_guardian_cannot_update_import_tables_same_school(conn, seed: Seed, table: str):
    batch_id, row_id, map_id = _seed_import_fixture(conn, seed)
    target_id = _import_table_target_id(table, batch_id, row_id, map_id)
    query = sql.SQL("update public.{} set id = id where id = %s").format(sql.Identifier(table))
    affected = act(conn, seed.guardian_a1_user, query, (target_id,), fetch=False)
    assert affected == 0, f"Guardian updated a same-school row in {table} -- its policy is staff-only"


@pytest.mark.parametrize("table", IMPORT_TABLES)
def test_guardian_cannot_delete_import_tables_same_school(conn, seed: Seed, table: str):
    batch_id, row_id, map_id = _seed_import_fixture(conn, seed)
    target_id = _import_table_target_id(table, batch_id, row_id, map_id)
    query = sql.SQL("delete from public.{} where id = %s").format(sql.Identifier(table))
    affected = act(conn, seed.guardian_a1_user, query, (target_id,), fetch=False)
    assert affected == 0, f"Guardian deleted a same-school row in {table} -- its policy is staff-only"


@pytest.mark.parametrize("table", IMPORT_TABLES)
def test_staff_can_delete_import_tables_same_school(conn, seed: Seed, table: str):
    """The positive control the three denial tests above need: RLS with NO
    delete policy at all denies every DELETE identically to a guardian being
    correctly rejected by a staff-only policy -- without this test, a
    silently-missing DELETE policy on these tables would read as a PASS
    above. This is the actual assertion that a delete policy exists and
    that a legitimate 'staff' role member (not just an owner/admin) can use
    it."""
    batch_id, row_id, map_id = _seed_import_fixture(conn, seed)
    target_id = _import_table_target_id(table, batch_id, row_id, map_id)
    query = sql.SQL("delete from public.{} where id = %s").format(sql.Identifier(table))
    affected = act(conn, seed.staff_a_user, query, (target_id,), fetch=False)
    assert affected == 1, f"Staff could not delete their own school's row in {table}"


# ---------------------------------------------------------------------------
# 9. onboarding_state -- per-user isolation WITHIN the same school, not just
# cross-school. Added for migration 20260726120000_onboarding_state.sql.
#
# This table's RLS is deliberately stricter than every table in
# SCHOOL_SCOPED_TABLES: two members of the SAME school must not be able to
# read or write each other's wizard progress, unlike classes/students/
# invites, which any staff member of the school can read. check_rls_coverage
# proves the structure (RLS enabled+forced, no wide-open policy, anon has no
# grant) -- it cannot prove that the per-user clause actually does anything
# beyond the tenant clause every other table already has. Only a real
# impersonated session, with a second SAME-SCHOOL user as the attacker, can
# prove that.
#
# Each test inserts its own row via act() (impersonated, so the insert
# itself already goes through the INSERT policy under test) rather than
# relying on the shared `seed` fixture -- onboarding_state did not exist when
# `seed` was written, and per-test insertion keeps each test's row fully
# contained in that test's own savepoint (see the _test_savepoint fixture),
# with no risk of the unique (school_id, user_id) index colliding across
# tests.
# ---------------------------------------------------------------------------


def test_staff_can_insert_and_read_their_own_onboarding_state(conn, seed: Seed):
    act(
        conn, seed.staff_a_user,
        "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'class')",
        (seed.school_a, seed.staff_a_user), fetch=False,
    )
    rows = act(
        conn, seed.staff_a_user,
        "select step from public.onboarding_state where school_id = %s and user_id = %s",
        (seed.school_a, seed.staff_a_user),
    )
    assert rows == [("class",)]


def test_same_school_member_cannot_select_another_users_onboarding_state(conn, seed: Seed):
    act(
        conn, seed.staff_a_user,
        "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'teacher')",
        (seed.school_a, seed.staff_a_user), fetch=False,
    )
    # owner_a_user is a DIFFERENT user in the SAME school (school_a) -- not a
    # cross-school actor. If this returned staff_a's row, the per-user clause
    # would be doing nothing beyond the tenant clause.
    rows = act(
        conn, seed.owner_a_user,
        "select step from public.onboarding_state where school_id = %s and user_id = %s",
        (seed.school_a, seed.staff_a_user),
    )
    assert rows == [], f"School A's owner could read staff_a's own onboarding_state row: {rows}"


def test_same_school_member_cannot_update_another_users_onboarding_state(conn, seed: Seed):
    act(
        conn, seed.staff_a_user,
        "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'students')",
        (seed.school_a, seed.staff_a_user), fetch=False,
    )
    affected = act(
        conn, seed.owner_a_user,
        "update public.onboarding_state set step = 'done' where school_id = %s and user_id = %s",
        (seed.school_a, seed.staff_a_user), fetch=False,
    )
    assert affected == 0, "School A's owner updated staff_a's own onboarding_state row"


def test_same_school_member_cannot_insert_onboarding_state_row_for_another_user(conn, seed: Seed):
    # owner_a_user attempting to insert a row with user_id = staff_a_user --
    # the WITH CHECK's `user_id = auth.uid()` clause must reject this even
    # though both actors are members of the same school.
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'class')",
            (seed.school_a, seed.staff_a_user), fetch=False,
        )


def test_school_a_staff_cannot_select_school_b_onboarding_state(conn, seed: Seed):
    act(
        conn, seed.staff_b_user,
        "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'fork')",
        (seed.school_b, seed.staff_b_user), fetch=False,
    )
    rows = act(
        conn, seed.staff_a_user,
        "select step from public.onboarding_state where school_id = %s",
        (seed.school_b,),
    )
    assert rows == [], f"School A's staff could read School B's onboarding_state rows: {rows}"


def test_cannot_insert_onboarding_state_for_a_school_you_are_not_a_member_of(conn, seed: Seed):
    # Own user_id, but a FOREIGN school_id -- the is_school_member() clause
    # must reject this independently of the user_id clause, so both halves
    # of the two-part WITH CHECK are proven, not just one.
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'fork')",
            (seed.school_b, seed.staff_a_user), fetch=False,
        )


def test_no_delete_policy_denies_deleting_own_onboarding_state(conn, seed: Seed):
    # DELETE was never granted to `authenticated` on this table (belt) and no
    # DELETE policy exists either (suspenders) -- even the row's OWN
    # user/school combination cannot be deleted. A permission-denied error
    # (missing GRANT) is expected here, not a silent zero-rows-affected --
    # that is the cheapest-lock pattern this migration deliberately chose.
    act(
        conn, seed.staff_a_user,
        "insert into public.onboarding_state (school_id, user_id, step) values (%s, %s, 'fork')",
        (seed.school_a, seed.staff_a_user), fetch=False,
    )
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "delete from public.onboarding_state where school_id = %s and user_id = %s",
            (seed.school_a, seed.staff_a_user), fetch=False,
        )


# ---------------------------------------------------------------------------
# 10. Gradebook (migration 20260727120000_gradebook.sql) -- terms,
# assignments, submissions. The generic cross-school SELECT/INSERT/UPDATE
# loops above (scenarios 3/4) already cover these three tables via
# SCHOOL_SCOPED_TABLES/UPDATABLE_TABLES. What's added here is what those
# generic loops CAN'T prove: composite-FK link defenses specific to
# assignments/submissions, cross-TERM query-scoping correctness (term is not
# a security boundary, so this is a correctness proof, not an isolation
# one), the terms_no_overlap_per_school exclusion constraint, and guardians
# being flatly denied all three tables (no guardian read policy exists yet
# on any of them).
# ---------------------------------------------------------------------------


def test_cannot_link_school_a_assignment_to_school_b_class(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.assignments (school_id, class_id, title) values (%s, %s, 'Bad Link')",
            (seed.school_a, seed.class_b),
            fetch=False,
        )


def test_cannot_link_school_a_assignment_to_school_b_term(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.assignments (school_id, class_id, term_id, title) values (%s, %s, %s, 'Bad Link')",
            (seed.school_a, seed.class_a, seed.term_b),
            fetch=False,
        )


def test_cannot_link_school_a_submission_to_school_b_student(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.submissions (school_id, assignment_id, student_id) values (%s, %s, %s)",
            (seed.school_a, seed.assignment_a, seed.student_b1),
            fetch=False,
        )


def test_cannot_link_school_a_submission_to_school_b_assignment(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.submissions (school_id, assignment_id, student_id) values (%s, %s, %s)",
            (seed.school_a, seed.assignment_b, seed.student_a1),
            fetch=False,
        )


def test_assignment_scoped_to_one_term_does_not_appear_when_filtering_a_different_term(conn, seed: Seed):
    """Query-scoping correctness (Decision B's rationale), not a security
    isolation proof -- term is a durable fact on the row, not a security
    boundary, so this proves the SAME school's own data resolves correctly
    per-term, the way every gradebook screen (which always filters by a
    single selected term) depends on."""
    same_term_rows = act(
        conn, seed.staff_a_user,
        "select id from public.assignments where school_id = %s and term_id = %s",
        (seed.school_a, seed.term_a),
    )
    assert (seed.assignment_a,) in same_term_rows

    other_term_rows = act(
        conn, seed.staff_a_user,
        "select id from public.assignments where school_id = %s and term_id = %s",
        (seed.school_a, seed.term_a_2),
    )
    assert (seed.assignment_a,) not in other_term_rows


def test_terms_exclusion_constraint_rejects_overlap_in_same_school(conn, seed: Seed):
    """terms_no_overlap_per_school (GiST exclusion constraint) -- an
    overlapping range in the SAME school must be rejected at the DB layer,
    not just caught by application validation."""
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.terms (school_id, name, starts_on, ends_on) "
            "values (%s, 'Overlap Attempt', '2099-01-15', '2099-02-15')",
            (seed.school_a,),
            fetch=False,
        )


def test_terms_exclusion_constraint_allows_non_overlapping_range_in_same_school(conn, seed: Seed):
    """Positive control for the exclusion constraint itself -- without this,
    a suite that is merely too STRICT (the constraint rejecting everything)
    would pass the test above for the wrong reason."""
    rows = act(
        conn, seed.owner_a_user,
        "insert into public.terms (school_id, name, starts_on, ends_on) "
        "values (%s, 'Non-overlapping', '2099-04-01', '2099-04-15') returning id",
        (seed.school_a,),
    )
    assert len(rows) == 1


def test_terms_exclusion_constraint_is_scoped_per_school(conn, seed: Seed):
    """The SAME date range that would collide in School A must be perfectly
    fine in School B -- the constraint's `school_id with =` term, not just
    the date overlap, is what's under test here."""
    rows = act(
        conn, seed.owner_b_user,
        "insert into public.terms (school_id, name, starts_on, ends_on) "
        "values (%s, 'Same Dates, Different School', '2099-01-15', '2099-02-15') returning id",
        (seed.school_b,),
    )
    assert len(rows) == 1


def test_soft_deleted_term_does_not_block_reusing_its_dates(conn, seed: Seed):
    """`where (deleted_at is null)` on the exclusion constraint -- a
    soft-deleted term's dates must be free to reuse, matching this schema's
    soft-deletes-everywhere convention."""
    inserted = act(
        conn, seed.owner_a_user,
        "insert into public.terms (school_id, name, starts_on, ends_on) "
        "values (%s, 'To Be Soft-Deleted', '2099-06-01', '2099-06-30') returning id",
        (seed.school_a,),
    )
    term_id = inserted[0][0]
    act(
        conn, seed.owner_a_user,
        "update public.terms set deleted_at = now() where id = %s",
        (term_id,), fetch=False,
    )
    # The exact same date range, as a NEW term -- must succeed now that the
    # original is soft-deleted.
    rows = act(
        conn, seed.owner_a_user,
        "insert into public.terms (school_id, name, starts_on, ends_on) "
        "values (%s, 'Reusing The Same Dates', '2099-06-01', '2099-06-30') returning id",
        (seed.school_a,),
    )
    assert len(rows) == 1


def test_staff_can_create_an_assessment_and_save_a_mark_in_their_own_school(conn, seed: Seed):
    """Positive control (design spec's happy path) -- a real 'staff' role
    member (not the owner used for the cross-tenant/exclusion probes above)
    can create an assignment and a submission scoped to their own school."""
    assignment_rows = act(
        conn, seed.staff_a_user,
        "insert into public.assignments (school_id, class_id, term_id, title, points_possible, created_by) "
        "values (%s, %s, %s, 'Positive Control Assessment', 100, %s) returning id",
        (seed.school_a, seed.class_a, seed.term_a, seed.staff_a_staff_id),
    )
    assignment_id = assignment_rows[0][0]

    submission_rows = act(
        conn, seed.staff_a_user,
        "insert into public.submissions (school_id, assignment_id, student_id, term_id, score, grade_status, graded_by) "
        "values (%s, %s, %s, %s, 88, 'final', %s) returning id",
        (seed.school_a, assignment_id, seed.student_a1, seed.term_a, seed.staff_a_staff_id),
    )
    assert len(submission_rows) == 1


@pytest.mark.parametrize("table", ["terms", "assignments", "submissions"])
def test_guardian_cannot_read_gradebook_tables_at_all(conn, seed: Seed, table: str):
    """No guardian read policy exists on any of the three gradebook tables
    (flagged, not an oversight -- the parent portal that would need one
    doesn't exist yet). A guardian must see ZERO rows even from their OWN
    school's data, unlike students/classes/enrolments where a guardian has a
    real (narrower) read policy."""
    rows = act(conn, seed.guardian_a1_user, sql.SQL("select id from public.{} where school_id = %s").format(sql.Identifier(table)), (seed.school_a,))
    assert rows == [], f"Guardian could read school-A rows from {table} -- no guardian policy should exist on this table"


# ---------------------------------------------------------------------------
# 11. Attendance (migration 20260727140000_attendance.sql) -- attendance_
# registers, attendance_marks, attendance_register_amendments. Same shape as
# AREA 10: the generic cross-school loops already cover these three tables
# via SCHOOL_SCOPED_TABLES/UPDATABLE_TABLES. What's added here is what those
# generic loops can't prove: composite-FK link defenses specific to
# attendance_marks/attendance_register_amendments, the (class_id, date) and
# (register_id, student_id) uniqueness invariants the design depends on for
# "one live register per class per day" / "one live mark per student per
# register", a happy-path positive control, and guardians being flatly
# denied all three tables (no guardian read policy exists yet on any of
# them -- the parent portal that would need one is future work).
# ---------------------------------------------------------------------------


def test_cannot_link_school_a_register_to_school_b_class(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.attendance_registers (school_id, class_id, date) values (%s, %s, '2099-04-04')",
            (seed.school_a, seed.class_b),
            fetch=False,
        )


def test_cannot_link_school_a_mark_to_school_b_register(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.attendance_marks (school_id, register_id, student_id, status) "
            "values (%s, %s, %s, 'present')",
            (seed.school_a, seed.attendance_register_b, seed.student_a1),
            fetch=False,
        )


def test_cannot_link_school_a_mark_to_school_b_student(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.attendance_marks (school_id, register_id, student_id, status) "
            "values (%s, %s, %s, 'present')",
            (seed.school_a, seed.attendance_register_a, seed.student_b1),
            fetch=False,
        )


def test_cannot_link_school_a_amendment_to_school_b_register(conn, seed: Seed):
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.owner_a_user,
            "insert into public.attendance_register_amendments (school_id, register_id, before, after) "
            "values (%s, %s, '[]'::jsonb, '[]'::jsonb)",
            (seed.school_a, seed.attendance_register_b),
            fetch=False,
        )


def test_attendance_registers_unique_index_rejects_a_second_active_register_same_class_same_day(conn, seed: Seed):
    """attendance_registers_class_date_active_uidx -- a class has at most
    ONE live register per day; a second insert for the same (class_id,
    date) must be rejected at the DB layer, not just by application logic
    (find-or-create in writeRegisterSubmit / approveMarkProposal)."""
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "insert into public.attendance_registers (school_id, class_id, date) values (%s, %s, '2099-02-02')",
            (seed.school_a, seed.class_a),
            fetch=False,
        )


def test_attendance_registers_unique_index_allows_a_different_day_same_class(conn, seed: Seed):
    """Positive control for the unique index above -- without this, a suite
    that is merely too STRICT (rejecting every insert for this class) would
    pass the test above for the wrong reason."""
    rows = act(
        conn, seed.staff_a_user,
        "insert into public.attendance_registers (school_id, class_id, date) values (%s, %s, '2099-02-03') returning id",
        (seed.school_a, seed.class_a),
    )
    assert len(rows) == 1


def test_attendance_marks_unique_index_rejects_a_second_active_mark_same_register_same_student(conn, seed: Seed):
    """attendance_marks_register_student_active_uidx -- one live mark per
    student per register; a re-save must upsert the existing row (as
    planRegisterSave/planSingleMarkSave always do), never accumulate a
    second one."""
    with pytest.raises(psycopg.Error):
        act(
            conn, seed.staff_a_user,
            "insert into public.attendance_marks (school_id, register_id, student_id, status) "
            "values (%s, %s, %s, 'absent')",
            (seed.school_a, seed.attendance_register_a, seed.student_a1),
            fetch=False,
        )


def test_soft_deleted_mark_does_not_block_a_new_active_mark_for_the_same_student(conn, seed: Seed):
    """`where (deleted_at is null)` on the marks unique index -- matches the
    soft-deletes-everywhere convention the terms exclusion constraint (AREA
    10) already exercises for its own table."""
    act(
        conn, seed.staff_a_user,
        "update public.attendance_marks set deleted_at = now() where id = %s",
        (seed.attendance_mark_a,), fetch=False,
    )
    rows = act(
        conn, seed.staff_a_user,
        "insert into public.attendance_marks (school_id, register_id, student_id, status) "
        "values (%s, %s, %s, 'absent') returning id",
        (seed.school_a, seed.attendance_register_a, seed.student_a1),
    )
    assert len(rows) == 1


def test_staff_can_take_a_register_and_log_an_amendment_in_their_own_school(conn, seed: Seed):
    """Positive control (design spec's happy path) -- a real 'staff' role
    member can create a register, mark a student, and log an amendment, all
    scoped to their own school."""
    register_rows = act(
        conn, seed.staff_a_user,
        "insert into public.attendance_registers "
        "(school_id, class_id, date, status, submitted_by, submitted_at) "
        "values (%s, %s, '2099-02-05', 'submitted', %s, now()) returning id",
        (seed.school_a, seed.class_a, seed.staff_a_staff_id),
    )
    register_id = register_rows[0][0]

    mark_rows = act(
        conn, seed.staff_a_user,
        "insert into public.attendance_marks (school_id, register_id, student_id, status) "
        "values (%s, %s, %s, 'present') returning id",
        (seed.school_a, register_id, seed.student_a1),
    )
    assert len(mark_rows) == 1

    amendment_rows = act(
        conn, seed.staff_a_user,
        "insert into public.attendance_register_amendments (school_id, register_id, amended_by, before, after) "
        "values (%s, %s, %s, '[{\"student_id\": \"x\", \"status\": \"present\"}]'::jsonb, "
        "'[{\"student_id\": \"x\", \"status\": \"absent\"}]'::jsonb) returning id",
        (seed.school_a, register_id, seed.staff_a_staff_id),
    )
    assert len(amendment_rows) == 1


@pytest.mark.parametrize("table", ["attendance_registers", "attendance_marks", "attendance_register_amendments"])
def test_guardian_cannot_read_attendance_tables_at_all(conn, seed: Seed, table: str):
    """No guardian read policy exists on any of the three attendance tables
    (flagged, not an oversight -- same reasoning, and the same future
    parent-portal trigger, as AREA 10's identical gradebook test)."""
    rows = act(conn, seed.guardian_a1_user, sql.SQL("select id from public.{} where school_id = %s").format(sql.Identifier(table)), (seed.school_a,))
    assert rows == [], f"Guardian could read school-A rows from {table} -- no guardian policy should exist on this table"
