#!/usr/bin/env python3
"""Escolent synthetic school data generator.

WHAT THIS SCRIPT DOES, IN PLAIN LANGUAGE
-----------------------------------------------------------------------------
Real children's data is never allowed in a dev database (see CLAUDE.md,
non-negotiable #1). But we can't build attendance, gradebook, report cards,
or the migration agent against an empty database either. So this script
invents two schools that never existed, populates them with entirely fake
people (via Faker), and -- critically -- makes the fake history messy in the
same ways a real school's 12-year-old spreadsheet history is messy: missing
guardians, duplicate students, impossible dates, inconsistent name
formatting, broken enrolments, and residue from more than one old record
system. The exact shape of that mess is documented in docs/SYNTHETIC-DATA.md
-- this script is the implementation of that design brief, nothing more.

Two schools are built:
  - "School A" -- the well-run control school (~900 students, light mess).
  - "School B" -- twelve years of chaos (~500 students, heavy mess).

WHY THE UUIDS NEVER CHANGE (this is the most important design idea here)
-----------------------------------------------------------------------------
Every row this script creates gets its `id` from `uuid5(FIXED_NAMESPACE,
logical_key)` -- a hash of a fixed constant plus a plain-English string like
"escolent-synthetic:school-b:student:000123". uuid5 is deterministic: the
same two inputs ALWAYS produce the same UUID, on this laptop, on a different
laptop, next year. That means running this script again doesn't create new
rows -- it recomputes the exact same ids and does `ON CONFLICT (id) DO
UPDATE`, so the second (and 50th) run just overwrites the same ~1,400
students in place. There is no state file to lose track of; the identity
IS the logical key.

`--seed` changes the *flavour* of the randomness (which exact fake names get
picked, which exact rows get which exact piece of mess) but never the *set*
of logical rows that exist. The number of students/staff per school is
fixed by the school profile below, not by any random draw -- but how many
guardians a given student has, how many years they were enrolled, how many
duplicate rows exist, and how many sections a class needs are each decided
by a random draw too. Those draws use a SEPARATE generator, `count_rng()`,
seeded only by the entity's own logical key -- never by `--seed` -- so the
row COUNT they decide is identical no matter what `--seed` is. (Content
draws use the ordinary, `--seed`-seeded `rng`.) Without this split, a
different `--seed` could generate a different number of enrolment rows for
the same student across two runs; because this script only ever
INSERTs/UPDATEs and never deletes, the earlier run's now-unwanted rows
would be silently left behind as orphans. Re-running the same seed is a
no-op on row counts; a different seed reshuffles the content of the same
(fixed) set of logical rows, never the count of them.

WHAT THIS SCRIPT WILL NEVER TOUCH
-----------------------------------------------------------------------------
Exactly seven tables: schools, staff, guardians, students, student_guardians,
classes, enrolments. It never writes to audit_events, ai_content,
ai_generations, prompts, invites, import_batches, import_rows, or
external_id_map -- see README.md for why. No `auth.users` rows are created;
every guardians.user_id / staff.user_id stays NULL (no logins, on purpose).

HOW TO RUN
-----------------------------------------------------------------------------
    POOLER_DATABASE_URL=... python generate_synthetic_schools.py [--seed N] [--hard-reset]

See README.md in this same directory for the full guide.
"""

from __future__ import annotations

import argparse
import calendar
import os
import random
import string
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import NAMESPACE_DNS, UUID, uuid5

try:
    import psycopg
    from psycopg import sql
except ImportError:  # pragma: no cover - clearer than a bare traceback
    print(
        "Missing dependency 'psycopg'. Install with:\n"
        "  pip install -r supabase/seed/requirements.txt",
        file=sys.stderr,
    )
    raise

try:
    from faker import Faker
except ImportError:  # pragma: no cover
    print(
        "Missing dependency 'Faker'. Install with:\n"
        "  pip install -r supabase/seed/requirements.txt",
        file=sys.stderr,
    )
    raise


# =============================================================================
# IDENTITY -- the deterministic-UUID mechanism described in the module
# docstring above. This section never depends on --seed.
# =============================================================================

# A constant we made up once, specifically for Escolent's synthetic data --
# a plain, ordinary UUID literal (generated once with uuid.uuid4() and then
# frozen forever). Deliberately NOT uuid.NAMESPACE_DNS or any other stdlib
# namespace, so a uuid5 built from this namespace can only ever mean
# "escolent synthetic seed data" -- it can't collide with a uuid5 some other
# tool generated using a shared standard namespace. There is nothing clever
# encoded in the digits below; it is just a fixed constant.
FIXED_NAMESPACE = UUID("7d9f9c9a-9c1f-4b0e-8e0a-4b0e9c1f7d9f")
assert FIXED_NAMESPACE != NAMESPACE_DNS


def logical_uuid(*parts: str) -> UUID:
    """Same logical key, same UUID, forever. This is the entire idempotency
    mechanism: we never remember what we generated last time because the id
    IS a hash of a description of the row, not a random value."""
    key = ":".join(parts)
    return uuid5(FIXED_NAMESPACE, key)


def count_rng(*parts: str) -> random.Random:
    """A SEPARATE random-number generator, independent of --seed, for any
    decision that creates or destroys a row -- how many guardians a student
    has, how many years they were enrolled, whether a duplicate row exists.
    Never use this for what a row's data SAYS (a name, which exact mess
    category applies) -- only for how many rows, or whether a row, exists.

    Why this has to be a separate generator from the shared `rng`: `rng` is
    seeded by --seed and shared across the whole run, so changing --seed
    shifts every draw that comes after it in the stream. That's exactly
    what we want for CONTENT (a different --seed should give a different
    name) but it is a bug for COUNT -- if switching --seed changed how many
    enrolment rows a student has, the previous seed's rows would become
    orphans (this script only ever INSERTs/UPDATEs, it never deletes), and
    two different "how many rows" answers for the same student could even
    collide against a database uniqueness constraint. So every
    count-deciding draw is made with its own random.Random, seeded purely
    by the entity's stable logical key (e.g. "school-b:student:000123") --
    the same key `logical_uuid()` uses for the row's id. Same key in, same
    numbers out, on every run, regardless of --seed.
    """
    return random.Random(f"escolent-synthetic:count:{':'.join(parts)}")


SCHOOL_A_KEY = "escolent-synthetic:school-a"
SCHOOL_B_KEY = "escolent-synthetic:school-b"
SCHOOL_A_ID = logical_uuid(SCHOOL_A_KEY)
SCHOOL_B_ID = logical_uuid(SCHOOL_B_KEY)

# A default, committed seed so that running the script with no flags at all
# always produces the exact same canonical dataset -- "the" synthetic
# dataset, not "a" random one.
DEFAULT_SEED = 20260719


# =============================================================================
# CONNECTION -- mirrors supabase/tests/test_rls_isolation.py's discipline
# exactly: read the DSN from an env var, never print it, never let an
# exception's message leak it.
# =============================================================================

_DB_URL = os.environ.get("POOLER_DATABASE_URL") or os.environ.get("DATABASE_URL")


def _sanitize(exc: BaseException) -> str:
    """Never let a raised exception's str() leak the DSN into script output."""
    msg = str(exc)
    if _DB_URL and _DB_URL in msg:
        msg = msg.replace(_DB_URL, "<REDACTED-DSN>")
    return msg


def get_db_url() -> str:
    if not _DB_URL:
        print(
            "POOLER_DATABASE_URL (or DATABASE_URL) is not set. This script needs a "
            "real Postgres connection string for the target Supabase project -- see "
            "README.md. Refusing to guess.",
            file=sys.stderr,
        )
        sys.exit(1)
    return _DB_URL


# =============================================================================
# SCHOOL PROFILES -- the 900/500 split and the mess-density gradient from
# docs/SYNTHETIC-DATA.md, translated into numbers a generator can use.
# =============================================================================


@dataclass(frozen=True)
class SchoolProfile:
    key: str  # "A" or "B" -- used in logical keys and mess-rate lookups
    school_id: UUID
    logical_prefix: str
    name: str
    legal_name: str
    timezone: str
    locale: str
    region: str
    student_count: int
    staff_count: int
    # Mess rates are expressed as (rate_in_newest_year, rate_in_oldest_year)
    # -- the twelve-year quality gradient from docs/SYNTHETIC-DATA.md. Most
    # rates interpolate linearly between these two ends via age_factor()
    # below. School A's numbers are deliberately low; School B's are
    # deliberately high and rise steeply in the oldest years.
    zero_guardian_rate: tuple[float, float]
    one_guardian_rate: tuple[float, float]  # rate of "only 1 when 2 plausible"
    guardian_missing_contact_rate: tuple[float, float]
    inconsistent_formatting_rate: tuple[float, float]
    impossible_dob_rate: tuple[float, float]
    duplicate_student_rate: tuple[float, float]
    bad_enrolment_dates_rate: tuple[float, float]
    admission_after_withdrawal_rate: tuple[float, float]
    missing_subject_rate: tuple[float, float]
    duplicate_guardian_fraction: float  # flat, not era-scaled (see rationale below)
    overlapping_enrolment_rate: float  # flat -- only applies to CURRENTLY enrolled students
    ghost_class_count: int  # flat count of classes to soft-delete


SCHOOL_A = SchoolProfile(
    key="A",
    school_id=SCHOOL_A_ID,
    logical_prefix="school-a",
    name="Ashcombe Grange School",
    legal_name="Ashcombe Grange School Trust",
    timezone="Europe/London",
    locale="en-GB",
    region="United Kingdom",
    student_count=900,
    staff_count=75,
    zero_guardian_rate=(0.02, 0.08),
    one_guardian_rate=(0.15, 0.40),
    guardian_missing_contact_rate=(0.03, 0.10),
    inconsistent_formatting_rate=(0.01, 0.05),
    impossible_dob_rate=(0.004, 0.02),
    duplicate_student_rate=(0.004, 0.02),
    bad_enrolment_dates_rate=(0.004, 0.02),
    admission_after_withdrawal_rate=(0.003, 0.01),
    missing_subject_rate=(0.02, 0.08),
    duplicate_guardian_fraction=0.01,
    overlapping_enrolment_rate=0.005,
    ghost_class_count=2,
)

SCHOOL_B = SchoolProfile(
    key="B",
    school_id=SCHOOL_B_ID,
    logical_prefix="school-b",
    name="Meridian International Academy",
    legal_name="Meridian International Academy Ltd",
    timezone="Africa/Nairobi",
    locale="en-US",
    region="Kenya",
    student_count=500,
    staff_count=45,
    zero_guardian_rate=(0.08, 0.35),
    one_guardian_rate=(0.35, 0.75),
    guardian_missing_contact_rate=(0.10, 0.40),
    inconsistent_formatting_rate=(0.05, 0.28),
    impossible_dob_rate=(0.02, 0.10),
    duplicate_student_rate=(0.02, 0.08),
    bad_enrolment_dates_rate=(0.02, 0.08),
    admission_after_withdrawal_rate=(0.01, 0.05),
    missing_subject_rate=(0.05, 0.30),
    duplicate_guardian_fraction=0.05,
    overlapping_enrolment_rate=0.03,
    ghost_class_count=8,
)


# =============================================================================
# THE TWELVE-YEAR TIMELINE
# =============================================================================

_TODAY = date.today()
# A school year runs roughly September to July. If it's currently before
# August, the "current" academic year is the one that started LAST calendar
# year (e.g. in March 2026 we're partway through the 2025-2026 year).
_CURRENT_AY_START = _TODAY.year if _TODAY.month >= 8 else _TODAY.year - 1

# Index 0 = oldest year (12 years back), index 11 = the current year. This
# ordering matters: every mess-rate lookup below uses age_factor(cohort_index)
# to blend "clean" (index 11) into "messy" (index 0).
ACADEMIC_YEAR_STARTS: list[int] = [_CURRENT_AY_START - 11 + i for i in range(12)]
ACADEMIC_YEAR_LABELS: list[str] = [f"{y}-{y + 1}" for y in ACADEMIC_YEAR_STARTS]
CURRENT_COHORT_INDEX = 11


def age_factor(cohort_index: int) -> float:
    """1.0 for the oldest year, 0.0 for the current year -- the knob every
    era-scaled mess rate below is blended through."""
    return (CURRENT_COHORT_INDEX - cohort_index) / CURRENT_COHORT_INDEX


def blended_rate(rate_range: tuple[float, float], cohort_index: int) -> float:
    newest, oldest = rate_range
    return newest + (oldest - newest) * age_factor(cohort_index)


# =============================================================================
# CONTENT POOLS -- fictional legacy systems, job titles, nicknames, junk
# values. All of this is "flavour" (content), not "identity" (see docstring).
# =============================================================================

# School A: adopted a real SIS early (2016) and stuck with it. A small sliver
# of the very earliest two cohorts is still recorded under the paper system
# that predates it -- no real school's history is perfectly clean.
SYSTEM_A_MAIN = "brightpath_sis"
SYSTEM_A_LEGACY = "paper_register_pre2016"

# School B: three eras, three systems -- exactly the "changed record systems
# at least twice" story from docs/SYNTHETIC-DATA.md. legacy_sis_2014 and
# excel_import_2019 are literally the two example names the design brief
# itself suggested; meridian_sis_2023 is this generator's own addition,
# representing the school finally landing on a modern system in its last two
# years (matching "the newest one to two years should be the cleanest").
SYSTEM_B_OLD = "legacy_sis_2014"
SYSTEM_B_MID = "excel_import_2019"
SYSTEM_B_NEW = "meridian_sis_2023"


def system_for_school_b_cohort(cohort_index: int) -> str:
    if cohort_index <= 5:
        return SYSTEM_B_OLD
    if cohort_index <= 9:
        return SYSTEM_B_MID
    return SYSTEM_B_NEW


def external_id_for_system(system: str, index: int) -> str:
    if system == SYSTEM_A_MAIN:
        return f"BP{index:06d}"
    if system == SYSTEM_A_LEGACY:
        return f"PAPER-{index:04d}"
    if system == SYSTEM_B_OLD:
        return f"LEG{index:06d}"
    if system == SYSTEM_B_MID:
        # Raw spreadsheet row numbers -- no padding, no prefix scheme,
        # because that's literally what "excel_import_2019" would have been.
        return f"XL-ROW{index}"
    if system == SYSTEM_B_NEW:
        return f"MER-{index:06d}"
    return f"ID{index:06d}"


NICKNAME_MAP = {
    "Alexander": "Alex", "Alexandra": "Alex", "Elizabeth": "Liz", "Benjamin": "Ben",
    "Samuel": "Sam", "Katherine": "Kate", "Christopher": "Chris", "Nicholas": "Nick",
    "Jonathan": "Jon", "Matthew": "Matt", "Rebecca": "Becky", "Victoria": "Tori",
    "William": "Will", "Joseph": "Joe", "Daniel": "Dan", "Isabella": "Bella",
    "Michael": "Mike", "Timothy": "Tim", "Patricia": "Trish", "Margaret": "Maggie",
    "Charlotte": "Charlie", "Thomas": "Tom", "Gabriella": "Gabi", "Zachary": "Zac",
}

RELATIONSHIPS = ["Mother", "Father", "Guardian", "Grandparent", "Stepfather", "Stepmother", "Aunt", "Uncle"]

TEACHING_TITLES = ["Teacher", "Senior Teacher", "Head of Department", "Head of Year"]
LEADERSHIP_TITLES = ["Head Teacher", "Deputy Head", "Assistant Head"]
NON_TEACHING_TITLES = ["Teaching Assistant", "School Administrator", "Bursar", "Librarian", "IT Manager", "Registrar"]
DEPARTMENTS = ["Mathematics", "English", "Science", "Humanities", "Modern Languages", "Arts", "Physical Education", "Administration", "Pastoral Care"]

# Placeholders a tired data-entry person types instead of leaving a field
# blank -- see docs/SYNTHETIC-DATA.md "Missing or incomplete guardians" and
# "Junk and placeholder values".
BLANK_PLACEHOLDERS = ["N/A", "-", "unknown", "TBD"]
SPREADSHEET_JUNK = ["#REF!", "#N/A", "0000-00-00"]

CLASS_CAPACITY = 24


# =============================================================================
# SMALL RANDOM HELPERS
# =============================================================================


def weighted_choice(rng: random.Random, options: list[Any], weights: list[float]) -> Any:
    return rng.choices(options, weights=weights, k=1)[0]


def safe_date(year: int, month: int, day: int) -> date:
    """Clamp day-of-month so a Feb-29-in-a-non-leap-year style mutation
    (e.g. shifting a date back 100 years for the wrong-century mess) never
    raises -- clamping to a nearby legal date, never fabricating an illegal
    one, matches the "mess must stay legal" rule in docs/SYNTHETIC-DATA.md."""
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day, last_day))


def jitter_date(base: date, spread_days: int, rng: random.Random) -> date:
    return base + timedelta(days=rng.randint(-spread_days, spread_days))


# =============================================================================
# STATS -- the "legible receipt" the summary report is built from. Every
# mess-injection function below increments these counters at the moment it
# acts, rather than the report re-deriving them later, so the printed
# numbers are a direct trace of what this run actually did.
# =============================================================================


@dataclass
class Stats:
    counts: dict[str, int] = field(default_factory=dict)

    def bump(self, key: str, n: int = 1) -> None:
        self.counts[key] = self.counts.get(key, 0) + n


# =============================================================================
# BULK UPSERT HELPER
# =============================================================================


def vacate_stale_guardian_links(cur: "psycopg.Cursor", links: list[dict[str, Any]], batch_size: int = 500) -> None:
    """MUST run immediately before upserting `student_guardians`, and only for
    that table -- see the "why" below.

    `student_guardians` has a partial unique index on (student_id,
    guardian_id) WHERE deleted_at is null: a student can't be linked to the
    same guardian twice. That's correct and wanted. But it creates a subtle
    problem THIS SCRIPT can trigger on a re-run: WHICH sibling gets reused
    for a student's second guardian slot is content (it varies with
    --seed, on purpose -- see count_rng()'s docstring for why that's fine
    for row COUNTS). If student X had guardian A in slot 0 and guardian B
    in slot 1 last run, and this run reassigns slot 0 to guardian B (with
    slot 1 moving to guardian C), the two slots are two SEPARATE existing
    database rows, and a plain `UPDATE ... SET guardian_id = ...` on each
    one processes them one at a time -- so there's a moment, mid-statement,
    where slot 0 has already become guardian B while slot 1 still (briefly)
    says guardian B too. Postgres checks the unique index at that moment,
    not just at the end, so this "swap" fails with a uniqueness error even
    though the FINAL state (B, C) would have been perfectly valid.

    The fix: before the real upsert runs, find every EXISTING row that
    currently holds a (student_id, guardian_id) pair that a row in THIS
    batch is about to claim under a DIFFERENT id, and soft-delete it
    (`deleted_at = now()`) first. That frees the unique index slot, so the
    real upsert immediately afterward can never collide. Every
    student_guardians row this generator writes always sets
    `deleted_at = NULL` explicitly (see generate_guardians_and_links()), so
    any row legitimately still part of this run's dataset gets its
    `deleted_at` cleared right back to NULL in the very same statement that
    follows this one -- this function never permanently deletes anything,
    it only clears a temporary collision a moment before the real write.
    """
    if not links:
        return
    for start in range(0, len(links), batch_size):
        batch = links[start : start + batch_size]
        one_row = sql.SQL("(") + sql.SQL(", ").join([sql.Placeholder()] * 3) + sql.SQL(")")
        values_sql = sql.SQL(", ").join([one_row] * len(batch))
        query = sql.SQL(
            "with incoming (id, student_id, guardian_id) as (values {values}) "
            "update public.student_guardians sg set deleted_at = now() "
            "from incoming i "
            "where sg.deleted_at is null and sg.student_id = i.student_id "
            "and sg.guardian_id = i.guardian_id and sg.id <> i.id"
        ).format(values=values_sql)
        params = [v for row in batch for v in (row["id"], row["student_id"], row["guardian_id"])]
        cur.execute(query, params)


def upsert_rows(
    cur: "psycopg.Cursor",
    table: str,
    columns: list[str],
    rows: list[dict[str, Any]],
    has_updated_at: bool,
    batch_size: int = 500,
) -> None:
    """INSERT ... ON CONFLICT (id) DO UPDATE, batched into multi-row VALUES
    lists for performance. `created_at` is included in the INSERT values
    (used on first insert only) but deliberately EXCLUDED from the DO UPDATE
    SET list, so a row's original creation time is never overwritten by a
    later re-run -- `updated_at` (when the table has one) IS refreshed to
    now() on every re-run, since the row's content may have changed.
    """
    if not rows:
        return

    update_cols = [c for c in columns if c not in ("id", "created_at")]
    set_parts = [sql.SQL("{c} = excluded.{c}").format(c=sql.Identifier(c)) for c in update_cols]
    if has_updated_at:
        set_parts.append(sql.SQL("updated_at = now()"))
    set_sql = sql.SQL(", ").join(set_parts)
    col_sql = sql.SQL(", ").join(sql.Identifier(c) for c in columns)
    one_row = sql.SQL("(") + sql.SQL(", ").join([sql.Placeholder()] * len(columns)) + sql.SQL(")")

    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        values_sql = sql.SQL(", ").join([one_row] * len(batch))
        query = sql.SQL(
            "INSERT INTO public.{table} ({cols}) VALUES {values} ON CONFLICT (id) DO UPDATE SET {sets}"
        ).format(table=sql.Identifier(table), cols=col_sql, values=values_sql, sets=set_sql)
        params = [row[c] for row in batch for c in columns]
        cur.execute(query, params)


# =============================================================================
# TABLE COLUMN LISTS -- must match supabase/migrations/20260718120000_initial_schema.sql
# exactly (content columns only; deleted_at is included where this generator
# deliberately sets it -- classes, for the "ghost enrolment" mess category).
# =============================================================================

SCHOOLS_COLUMNS = ["id", "name", "legal_name", "timezone", "locale", "region", "created_at"]
STAFF_COLUMNS = ["id", "school_id", "user_id", "first_name", "last_name", "email", "job_title", "department", "external_id", "source_system", "created_at"]
GUARDIANS_COLUMNS = ["id", "school_id", "user_id", "first_name", "last_name", "email", "phone", "external_id", "source_system", "created_at"]
STUDENTS_COLUMNS = ["id", "school_id", "external_id", "source_system", "first_name", "last_name", "preferred_name", "dob", "gender", "enrollment_status", "admission_date", "created_at"]
STUDENT_GUARDIANS_COLUMNS = ["id", "school_id", "student_id", "guardian_id", "relationship", "is_primary", "has_custody", "contact_priority", "created_at", "deleted_at"]
CLASSES_COLUMNS = ["id", "school_id", "name", "subject", "academic_year", "grade_level", "homeroom_staff_id", "external_id", "source_system", "created_at", "deleted_at"]
ENROLMENTS_COLUMNS = ["id", "school_id", "student_id", "class_id", "start_date", "end_date", "created_at"]


# =============================================================================
# GENERATION -- STAFF
# =============================================================================


def generate_staff(profile: SchoolProfile, rng: random.Random, fake: Faker, stats: Stats) -> list[dict[str, Any]]:
    staff_rows: list[dict[str, Any]] = []
    now = datetime.now(timezone.utc)

    for i in range(profile.staff_count):
        is_teacher = rng.random() < 0.70
        is_leadership = (not is_teacher) and rng.random() < 0.10
        if is_teacher:
            job_title = rng.choice(TEACHING_TITLES)
        elif is_leadership:
            job_title = rng.choice(LEADERSHIP_TITLES)
        else:
            job_title = rng.choice(NON_TEACHING_TITLES)

        first = fake.first_name()
        last = fake.last_name()

        # Multi-system residue, same era logic as students/classes for
        # School B; School A stays on one system almost throughout.
        if profile.key == "A":
            system = SYSTEM_A_LEGACY if rng.random() < 0.05 else SYSTEM_A_MAIN
        else:
            system = weighted_choice(rng, [SYSTEM_B_OLD, SYSTEM_B_MID, SYSTEM_B_NEW], [0.40, 0.35, 0.25])

        missing_job_title_rate = 0.03 if profile.key == "A" else 0.12
        job_title_value: str | None = job_title
        if rng.random() < missing_job_title_rate:
            job_title_value = None
            stats.bump(f"school_{profile.key.lower()}_staff_missing_job_title")

        department = rng.choice(DEPARTMENTS) if is_teacher or rng.random() < 0.5 else None
        junk_dept_rate = 0.01 if profile.key == "A" else 0.06
        if department is not None and rng.random() < junk_dept_rate:
            department = rng.choice(SPREADSHEET_JUNK)
            stats.bump(f"school_{profile.key.lower()}_staff_junk_department")

        row = {
            "id": logical_uuid(profile.logical_prefix, "staff", f"{i:05d}"),
            "school_id": profile.school_id,
            "user_id": None,  # no logins created in this pass -- see README
            "first_name": first,
            "last_name": last,
            "email": fake.unique.email(),
            "job_title": job_title_value,
            "department": department,
            "external_id": external_id_for_system(system, i),
            "source_system": system,
            "created_at": now,
            "_is_teacher_or_leadership": is_teacher or is_leadership,
        }
        staff_rows.append(row)

    fake.unique.clear()
    return staff_rows


# =============================================================================
# GENERATION -- STUDENTS (base pass)
# =============================================================================


ADMISSION_GRADE_WEIGHTS = {1: 34, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 9, 8: 6, 9: 6, 10: 5, 11: 4, 12: 2}
COHORT_WEIGHTS = [i + 1 for i in range(12)]  # school growing over time -> more recent cohorts are bigger
EARLY_WITHDRAWAL_RATE_COMPLETED = 0.12  # of students who HAD time to graduate, how many left early instead
EARLY_WITHDRAWAL_RATE_ACTIVE = 0.06  # of students still mid-tenure, how many already left early
APPLICANT_RATE = 0.02  # flat slice of the roll that's still just an applicant, not yet admitted


def generate_students_base(profile: SchoolProfile, rng: random.Random, fake: Faker, stats: Stats) -> list[dict[str, Any]]:
    """Base generation pass: plausible people, plausible admission/grade
    trajectories, no deliberate mess yet. Mess is injected in a SEPARATE
    pass (inject_student_mess) so each category stays independently
    readable and tunable, per the implementation plan.
    """
    now = datetime.now(timezone.utc)
    students: list[dict[str, Any]] = []

    for i in range(profile.student_count):
        # Every draw in this block decides a COUNT, not a content value --
        # which cohort/grade a student lands in, and how many years they
        # were enrolled, cascade straight into how many enrolment rows (and,
        # via the guardian mess rates below, how many guardian rows) this
        # student ends up with. That must never depend on --seed (see
        # count_rng()'s docstring), so this whole block draws from a
        # per-student generator keyed only by the student's own index.
        crng = count_rng(profile.logical_prefix, "student", f"{i:06d}")

        is_applicant = crng.random() < APPLICANT_RATE

        cohort_index = weighted_choice(crng, list(range(12)), COHORT_WEIGHTS)
        if is_applicant:
            cohort_index = CURRENT_COHORT_INDEX  # applying now, for the current/upcoming year

        admission_grade = weighted_choice(crng, list(ADMISSION_GRADE_WEIGHTS.keys()), list(ADMISSION_GRADE_WEIGHTS.values()))
        admission_year_start = ACADEMIC_YEAR_STARTS[cohort_index]

        years_available_until_now = CURRENT_COHORT_INDEX - cohort_index + 1
        years_to_graduate = 12 - admission_grade + 1

        if is_applicant:
            years_enrolled = 0
            status = "applicant"
        elif years_available_until_now >= years_to_graduate:
            if crng.random() < EARLY_WITHDRAWAL_RATE_COMPLETED and years_to_graduate > 1:
                years_enrolled = crng.randint(1, years_to_graduate - 1)
                status = "withdrawn"
            else:
                years_enrolled = years_to_graduate
                status = "alumnus"
        else:
            if crng.random() < EARLY_WITHDRAWAL_RATE_ACTIVE and years_available_until_now > 1:
                years_enrolled = crng.randint(1, years_available_until_now - 1)
                status = "withdrawn"
            else:
                years_enrolled = years_available_until_now
                status = "enrolled"

        # Gender + name drawn together so they stay consistent.
        is_female = rng.random() < 0.5
        first_name = fake.first_name_female() if is_female else fake.first_name_male()
        last_name = fake.last_name()
        gender = "female" if is_female else "male"

        age_at_admission_grade = 5 + admission_grade  # Grade 1 -> age 6, Grade 12 -> age 17
        dob_anchor = safe_date(admission_year_start - age_at_admission_grade, 9, 1)
        dob = jitter_date(dob_anchor, 200, rng)

        if is_applicant:
            admission_date = jitter_date(_TODAY, 30, rng)
        else:
            admission_date = safe_date(admission_year_start, 9, rng.randint(1, 10))

        preferred_name = None
        if first_name in NICKNAME_MAP and rng.random() < 0.5:
            preferred_name = NICKNAME_MAP[first_name]

        if profile.key == "A":
            system = SYSTEM_A_LEGACY if (cohort_index <= 1 and rng.random() < 0.4) else SYSTEM_A_MAIN
        else:
            system = system_for_school_b_cohort(cohort_index)

        student = {
            "id": logical_uuid(profile.logical_prefix, "student", f"{i:06d}"),
            "school_id": profile.school_id,
            "external_id": external_id_for_system(system, i),
            "source_system": system,
            "first_name": first_name,
            "last_name": last_name,
            "preferred_name": preferred_name,
            "dob": dob,
            "gender": gender,
            "enrollment_status": status,
            "admission_date": admission_date,
            "created_at": now,
            # Bookkeeping fields, not DB columns (ignored by upsert_rows,
            # which only ever reads the STUDENTS_COLUMNS keys):
            "_index": i,
            "_cohort_index": cohort_index,
            "_admission_grade": admission_grade,
            "_years_enrolled": years_enrolled,
            "_status": status,
        }
        students.append(student)

    return students


# =============================================================================
# MESS INJECTION -- STUDENTS
# =============================================================================


def inject_student_mess(profile: SchoolProfile, students: list[dict[str, Any]], rng: random.Random, fake: Faker, stats: Stats) -> list[dict[str, Any]]:
    """Second, separate pass: mutates a MINORITY of the already-generated
    student rows to carry the mess taxonomy from docs/SYNTHETIC-DATA.md.
    Returns a list of EXTRA duplicate-student rows to also be inserted.
    Every category here is independently readable and independently
    tunable via the school profile's *_rate fields.
    """
    duplicates: list[dict[str, Any]] = []
    now = datetime.now(timezone.utc)

    for student in students:
        cohort_index = student["_cohort_index"]

        # --- Inconsistent formatting -----------------------------------
        if rng.random() < blended_rate(profile.inconsistent_formatting_rate, cohort_index):
            variant = rng.choice(["upper", "lower", "whitespace", "leaked_note"])
            if variant == "upper":
                student["first_name"] = student["first_name"].upper()
                student["last_name"] = student["last_name"].upper()
            elif variant == "lower":
                student["first_name"] = student["first_name"].lower()
                student["last_name"] = student["last_name"].lower()
            elif variant == "whitespace":
                student["first_name"] = f"  {student['first_name']} "
                student["last_name"] = f" {student['last_name']}  "
            else:  # leaked_note -- someone used the name field as a scratchpad
                notes = ["moved to Grade 8", "see file", "transferred", "check with office", "sibling of above"]
                student["last_name"] = f"{student['last_name']} ({rng.choice(notes)})"
            stats.bump(f"school_{profile.key.lower()}_inconsistent_formatting")

        # --- Impossible dates (dob) --------------------------------------
        if rng.random() < blended_rate(profile.impossible_dob_rate, cohort_index):
            kind = rng.choice(["future", "forty_year_old", "wrong_century"])
            if kind == "future":
                student["dob"] = _TODAY + timedelta(days=rng.randint(30, 730))
            elif kind == "forty_year_old":
                student["dob"] = safe_date(_TODAY.year - 40, student["dob"].month, student["dob"].day)
            else:  # wrong_century -- the single most common date typo there is
                student["dob"] = safe_date(student["dob"].year - 100, student["dob"].month, student["dob"].day)
            stats.bump(f"school_{profile.key.lower()}_impossible_dob_{kind}")

        # --- Admission date recorded after withdrawal ---------------------
        # (only makes sense for students who actually left; applied here at
        # the students level -- the corresponding enrolment end_date exists
        # once generate_classes_and_enrolments runs, so this mutates
        # admission_date to sit suspiciously late relative to how short
        # their whole tenure was.)
        if student["_status"] in ("withdrawn", "alumnus") and student["_years_enrolled"] > 0:
            if rng.random() < blended_rate(profile.admission_after_withdrawal_rate, cohort_index):
                last_year_index = min(cohort_index + student["_years_enrolled"] - 1, CURRENT_COHORT_INDEX)
                implied_end = safe_date(ACADEMIC_YEAR_STARTS[last_year_index] + 1, 6, 30)
                student["admission_date"] = implied_end + timedelta(days=rng.randint(5, 120))
                stats.bump(f"school_{profile.key.lower()}_admission_after_withdrawal")

        # --- Missing preferred_name even where plausible -------------------
        # (tracked for the report only -- the base pass already leaves this
        # null half the time on eligible names; no further mutation needed.)
        if student["first_name"].strip().title() in NICKNAME_MAP and student["preferred_name"] is None:
            stats.bump(f"school_{profile.key.lower()}_missing_plausible_nickname")

    # --- Duplicate students: same person, re-typed, no shared external_id --
    eligible = [s for s in students if s["_status"] != "applicant"]
    for student in eligible:
        rate = blended_rate(profile.duplicate_student_rate, student["_cohort_index"])
        # Whether the duplicate ROW exists is a count decision -- must not
        # depend on --seed (see count_rng()'s docstring).
        if count_rng(profile.logical_prefix, "student", f"{student['_index']:06d}", "duplicate").random() >= rate:
            continue
        variant_name = student["first_name"]
        # A believable re-typing slip, not a random new name.
        common_slips = {"John": "Jon", "Katherine": "Catherine", "Sofia": "Sophia", "Kristina": "Christina", "Aaliyah": "Aliyah"}
        variant_name = common_slips.get(variant_name, variant_name)
        dup = {
            "id": logical_uuid(profile.logical_prefix, "student", f"{student['_index']:06d}", "dup"),
            "school_id": profile.school_id,
            "external_id": None,  # the whole point: no shared external_id linking the two
            "source_system": student["source_system"],
            "first_name": variant_name,
            "last_name": student["last_name"],
            "preferred_name": None,
            "dob": student["dob"],
            "gender": student["gender"],
            "enrollment_status": student["enrollment_status"],
            "admission_date": student["admission_date"],
            "created_at": now,
        }
        duplicates.append(dup)
        stats.bump(f"school_{profile.key.lower()}_duplicate_students")

    return duplicates


# =============================================================================
# GENERATION -- GUARDIANS + STUDENT_GUARDIANS LINKS
# =============================================================================


def generate_guardians_and_links(
    profile: SchoolProfile, students: list[dict[str, Any]], rng: random.Random, fake: Faker, stats: Stats
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    guardians: list[dict[str, Any]] = []
    links: list[dict[str, Any]] = []
    now = datetime.now(timezone.utc)

    sibling_pool: list[dict[str, Any]] = []  # guardians already created, eligible for reuse
    guardian_counter = 0
    SIBLING_REUSE_RATE = 0.20

    def make_guardian(cohort_index: int) -> dict[str, Any]:
        nonlocal guardian_counter
        guardian_counter += 1
        first = fake.first_name()
        last = fake.last_name()

        email: str | None = fake.unique.email()
        phone: str | None = fake.phone_number()

        missing_rate = blended_rate(profile.guardian_missing_contact_rate, cohort_index)
        if rng.random() < missing_rate:
            if rng.random() < 0.4:
                email = rng.choice(BLANK_PLACEHOLDERS)
                stats.bump(f"school_{profile.key.lower()}_guardian_placeholder_email")
            else:
                email = None
                stats.bump(f"school_{profile.key.lower()}_guardian_missing_email")
        if rng.random() < missing_rate:
            if rng.random() < 0.4:
                phone = rng.choice(BLANK_PLACEHOLDERS)
                stats.bump(f"school_{profile.key.lower()}_guardian_placeholder_phone")
            else:
                phone = None
                stats.bump(f"school_{profile.key.lower()}_guardian_missing_phone")

        if profile.key == "A":
            system = SYSTEM_A_LEGACY if rng.random() < 0.05 else SYSTEM_A_MAIN
        else:
            system = weighted_choice(rng, [SYSTEM_B_OLD, SYSTEM_B_MID, SYSTEM_B_NEW], [0.40, 0.35, 0.25])

        row = {
            "id": logical_uuid(profile.logical_prefix, "guardian", f"{guardian_counter:06d}"),
            "school_id": profile.school_id,
            "user_id": None,
            "first_name": first,
            "last_name": last,
            "email": email,
            "phone": phone,
            "external_id": external_id_for_system(system, guardian_counter),
            "source_system": system,
            "created_at": now,
            "_student_ids": [],
        }
        return row

    for student in students:
        cohort_index = student["_cohort_index"]

        # How many guardian rows this student gets (0, 1, or 2), and
        # whether each slot reuses an existing sibling's guardian row or
        # creates a brand-new one, are count decisions -- drawn from a
        # per-student generator, independent of --seed (see count_rng()'s
        # docstring). WHICH sibling gets reused, further down, is content
        # (it doesn't change how many rows exist), so that stays on the
        # shared `rng` -- but see the eligible_siblings filter just below:
        # if the randomly-chosen sibling would be a repeat for THIS
        # student, we must fall through to creating a new guardian rather
        # than silently dropping the slot, otherwise which sibling content
        # happens to be picked (a --seed-dependent detail) could change
        # how many link rows this student ends up with.
        guardian_count_rng = count_rng(profile.logical_prefix, "student", f"{student['_index']:06d}", "guardians")

        zero_rate = blended_rate(profile.zero_guardian_rate, cohort_index)
        if guardian_count_rng.random() < zero_rate:
            stats.bump(f"school_{profile.key.lower()}_students_zero_guardians")
            continue

        one_rate = blended_rate(profile.one_guardian_rate, cohort_index)
        target_count = 1 if guardian_count_rng.random() < one_rate else 2

        used_guardian_ids: set[UUID] = set()
        for slot in range(target_count):
            reuse = sibling_pool and guardian_count_rng.random() < SIBLING_REUSE_RATE
            guardian = None
            if reuse:
                eligible_siblings = [g for g in sibling_pool if g["id"] not in used_guardian_ids]
                if eligible_siblings:
                    guardian = rng.choice(eligible_siblings)
            if guardian is None:
                guardian = make_guardian(cohort_index)
                guardians.append(guardian)
                sibling_pool.append(guardian)
            used_guardian_ids.add(guardian["id"])
            guardian["_student_ids"].append(student["id"])

            relationship = rng.choice(RELATIONSHIPS)
            links.append(
                {
                    "id": logical_uuid(profile.logical_prefix, "link", str(student["_index"]), str(slot)),
                    "school_id": profile.school_id,
                    "student_id": student["id"],
                    "guardian_id": guardian["id"],
                    "relationship": relationship,
                    "is_primary": slot == 0,
                    "has_custody": True,
                    "contact_priority": slot + 1,
                    "created_at": now,
                    # Explicitly forced to NULL on every run (this generator
                    # never soft-deletes its own student_guardians rows) --
                    # see vacate_stale_guardian_links()'s docstring for why
                    # this matters when a re-run reassigns WHICH guardian
                    # fills a slot.
                    "deleted_at": None,
                }
            )

    fake.unique.clear()

    # --- Duplicate guardians: two records for the same real person ----------
    # (two staff members independently typing "the mother's details" for the
    # same child, disagreeing slightly on contact info -- see
    # docs/SYNTHETIC-DATA.md). Cloned records are linked to the SAME
    # student(s) the original is linked to, matching that real-world story.
    original_pool = list(guardians)
    n_duplicates = int(len(original_pool) * profile.duplicate_guardian_fraction)
    for _ in range(n_duplicates):
        if not original_pool:
            break
        original = rng.choice(original_pool)
        guardian_counter += 1
        clone_email = original["email"]
        if isinstance(clone_email, str) and "@" in clone_email:
            local, domain = clone_email.split("@", 1)
            clone_email = f"{local}.{rng.randint(1, 99)}@{domain}"
        clone_phone = original["phone"]
        if isinstance(clone_phone, str) and clone_phone[-1:].isdigit():
            clone_phone = clone_phone[:-1] + str((int(clone_phone[-1]) + 1) % 10)
        clone = {
            "id": logical_uuid(profile.logical_prefix, "guardian", f"{guardian_counter:06d}", "dup"),
            "school_id": profile.school_id,
            "user_id": None,
            "first_name": original["first_name"],
            "last_name": original["last_name"],
            "email": clone_email,
            "phone": clone_phone,
            "external_id": None,
            "source_system": original["source_system"],
            "created_at": now,
            "_student_ids": list(original["_student_ids"]),
        }
        guardians.append(clone)
        stats.bump(f"school_{profile.key.lower()}_duplicate_guardians")
        for slot_offset, student_id in enumerate(clone["_student_ids"][:1]):
            links.append(
                {
                    "id": logical_uuid(profile.logical_prefix, "link", "dup", str(guardian_counter)),
                    "school_id": profile.school_id,
                    "student_id": student_id,
                    "guardian_id": clone["id"],
                    "relationship": rng.choice(RELATIONSHIPS),
                    "is_primary": False,
                    "has_custody": True,
                    "contact_priority": 3,
                    "created_at": now,
                    "deleted_at": None,
                }
            )

    return guardians, links


# =============================================================================
# GENERATION -- CLASSES + ENROLMENTS
# =============================================================================


def generate_classes_and_enrolments(
    profile: SchoolProfile, students: list[dict[str, Any]], staff: list[dict[str, Any]], rng: random.Random, stats: Stats
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    now = datetime.now(timezone.utc)
    teacher_ids = [s["id"] for s in staff if s.get("_is_teacher_or_leadership")]

    # Bucket every (academic_year_index, grade) a student passes through.
    buckets: dict[tuple[int, int], list[dict[str, Any]]] = {}
    for student in students:
        if student["_status"] == "applicant":
            continue
        for offset in range(student["_years_enrolled"]):
            year_index = student["_cohort_index"] + offset
            if year_index > CURRENT_COHORT_INDEX:
                break
            grade = min(student["_admission_grade"] + offset, 12)
            buckets.setdefault((year_index, grade), []).append(student)

    classes: list[dict[str, Any]] = []
    class_lookup: dict[tuple[int, int, int], UUID] = {}  # (year_index, grade, section_no) -> class id
    section_by_student_year: dict[tuple[str, int], UUID] = {}  # (student_id_str, year_index) -> class id

    for (year_index, grade), roster in buckets.items():
        academic_year = ACADEMIC_YEAR_LABELS[year_index]
        n_sections = max(1, (len(roster) + CLASS_CAPACITY - 1) // CLASS_CAPACITY)
        section_ids: list[UUID] = []

        if profile.key == "A":
            system = SYSTEM_A_LEGACY if (year_index <= 1 and rng.random() < 0.4) else SYSTEM_A_MAIN
        else:
            system = system_for_school_b_cohort(year_index)

        for section_no in range(n_sections):
            section_label = string.ascii_uppercase[section_no % 26]
            class_id = logical_uuid(profile.logical_prefix, "class", str(year_index), str(grade), section_label)
            missing_subject_rate = blended_rate(profile.missing_subject_rate, year_index)
            subject = None
            if rng.random() >= missing_subject_rate:
                subject = "Homeroom"
            else:
                stats.bump(f"school_{profile.key.lower()}_classes_missing_subject")
                if rng.random() < 0.3:
                    subject = rng.choice(SPREADSHEET_JUNK)

            row = {
                "id": class_id,
                "school_id": profile.school_id,
                "name": f"Grade {grade}{section_label} ({academic_year})",
                "subject": subject,
                "academic_year": academic_year,
                "grade_level": f"Grade {grade}",
                "homeroom_staff_id": rng.choice(teacher_ids) if teacher_ids and rng.random() < 0.9 else None,
                "external_id": external_id_for_system(system, len(classes) + 1),
                "source_system": system,
                "created_at": now,
                "deleted_at": None,
            }
            classes.append(row)
            class_lookup[(year_index, grade, section_no)] = class_id
            section_ids.append(class_id)

        for i, student in enumerate(roster):
            section_no = i % n_sections
            class_id = class_lookup[(year_index, grade, section_no)]
            section_by_student_year[(str(student["id"]), year_index)] = class_id

    # --- Ghost classes: soft-delete a handful, chosen from OLDER years so ---
    # their enrolments are already-closed history, not live rosters -- this
    # is what "an enrolment that still points at a class which has since
    # been soft-deleted" means: the class row still physically exists
    # (deleted_at set), the historical enrolment row was never touched.
    old_year_classes = [c for c in classes if ACADEMIC_YEAR_LABELS.index(c["academic_year"]) <= 5]
    ghost_pool = old_year_classes if old_year_classes else classes
    n_ghosts = min(profile.ghost_class_count, len(ghost_pool))
    ghost_classes = rng.sample(ghost_pool, n_ghosts) if n_ghosts else []
    for c in ghost_classes:
        c["deleted_at"] = datetime.now(timezone.utc) - timedelta(days=rng.randint(30, 1500))
        stats.bump(f"school_{profile.key.lower()}_ghost_classes")

    # --- Enrolments -----------------------------------------------------
    enrolments: list[dict[str, Any]] = []
    for student in students:
        if student["_status"] == "applicant":
            continue
        for offset in range(student["_years_enrolled"]):
            year_index = student["_cohort_index"] + offset
            if year_index > CURRENT_COHORT_INDEX:
                break
            class_id = section_by_student_year.get((str(student["id"]), year_index))
            if class_id is None:
                continue

            is_last_offset = offset == student["_years_enrolled"] - 1
            year_start = ACADEMIC_YEAR_STARTS[year_index]
            start_date = student["admission_date"] if offset == 0 else safe_date(year_start, 9, 1)

            still_current = is_last_offset and student["_status"] == "enrolled" and year_index == CURRENT_COHORT_INDEX
            if still_current:
                end_date = None
            else:
                end_date = safe_date(year_start + 1, 6, 30)

            # --- Bad enrolment dates: end before start -----------------
            if end_date is not None and rng.random() < blended_rate(profile.bad_enrolment_dates_rate, year_index):
                end_date = start_date - timedelta(days=rng.randint(10, 200))
                stats.bump(f"school_{profile.key.lower()}_enrolments_end_before_start")

            enrolments.append(
                {
                    "id": logical_uuid(profile.logical_prefix, "enrolment", f"{student['_index']:06d}", str(offset)),
                    "school_id": profile.school_id,
                    "student_id": student["id"],
                    "class_id": class_id,
                    "start_date": start_date,
                    "end_date": end_date,
                    "created_at": now,
                }
            )

    # --- Overlapping active enrolments -----------------------------------
    # A currently-'enrolled' student, ALSO placed (still-open) into a second,
    # DIFFERENT class in the same year -- legal per the schema (the unique
    # index only blocks a duplicate open enrolment in the SAME class), but a
    # semantic contradiction a migration agent needs to catch.
    currently_enrolled = [s for s in students if s["_status"] == "enrolled"]
    for student in currently_enrolled:
        # Whether this EXTRA enrolment row exists is a count decision --
        # must not depend on --seed (see count_rng()'s docstring). WHICH
        # other class it lands in, below, is content.
        if count_rng(profile.logical_prefix, "student", f"{student['_index']:06d}", "overlap").random() >= profile.overlapping_enrolment_rate:
            continue
        grade = min(student["_admission_grade"] + student["_years_enrolled"] - 1, 12)
        candidates = [
            cid
            for (yi, g, _), cid in class_lookup.items()
            if yi == CURRENT_COHORT_INDEX and cid != section_by_student_year.get((str(student["id"]), CURRENT_COHORT_INDEX))
        ]
        if not candidates:
            continue
        other_class = rng.choice(candidates)
        enrolments.append(
            {
                "id": logical_uuid(profile.logical_prefix, "enrolment", f"{student['_index']:06d}", "overlap"),
                "school_id": profile.school_id,
                "student_id": student["id"],
                "class_id": other_class,
                "start_date": safe_date(ACADEMIC_YEAR_STARTS[CURRENT_COHORT_INDEX], 9, 1),
                "end_date": None,
                "created_at": now,
            }
        )
        stats.bump(f"school_{profile.key.lower()}_overlapping_active_enrolments")

    return classes, enrolments


# =============================================================================
# SAFETY GATE + HARD RESET
# =============================================================================


def run_safety_gate(cur: "psycopg.Cursor") -> None:
    """Before writing ANYTHING: refuse to run if public.schools contains a
    row that isn't one of this generator's two fixed synthetic-school ids.
    This is what stops the generator from ever being pointed at a database
    that might already hold real (or just unexpected) data."""
    cur.execute(
        "select id, name from public.schools where id not in (%s, %s) limit 5",
        (SCHOOL_A_ID, SCHOOL_B_ID),
    )
    rows = cur.fetchall()
    if rows:
        found = ", ".join(f"{r[0]} ({r[1]!r})" for r in rows)
        raise SystemExit(
            "SAFETY GATE TRIPPED -- refusing to write anything.\n"
            "public.schools contains at least one row that is NOT one of this "
            "generator's two fixed synthetic-school ids. This database might "
            "hold real or unexpected data.\n"
            f"Offending row(s) (up to 5 shown): {found}"
        )


def run_hard_reset(cur: "psycopg.Cursor") -> None:
    try:
        cur.execute("delete from public.schools where id in (%s, %s)", (SCHOOL_A_ID, SCHOOL_B_ID))
        print(
            f"--hard-reset: deleted {cur.rowcount} school row(s) "
            "(cascades to all child rows of the two synthetic schools "
            "across the full schema, via ON DELETE CASCADE -- not just "
            "the 7 tables this generator itself writes to)."
        )
    except Exception as exc:  # noqa: BLE001 - intentionally broad, re-raised as SystemExit
        raise SystemExit(
            "--hard-reset FAILED. This is expected, by design, once real usage "
            "against these synthetic schools has written a row to audit_events "
            "-- its foreign key to schools has no ON DELETE clause, which blocks "
            "the delete. See README.md.\n"
            f"Underlying error: {_sanitize(exc)}"
        ) from None


# =============================================================================
# SPOT-CHECK QUERIES (run after the write transaction commits)
# =============================================================================


def run_spot_checks(cur: "psycopg.Cursor") -> dict[str, Any]:
    checks: dict[str, Any] = {}

    cur.execute(
        "select s.name, "
        "count(*) as total_students, "
        "count(*) filter (where sg.student_id is null) as zero_guardian_students "
        "from public.students st "
        "join public.schools s on s.id = st.school_id "
        "left join (select distinct student_id from public.student_guardians where deleted_at is null) sg "
        "  on sg.student_id = st.id "
        "group by s.name order by s.name"
    )
    checks["zero_guardian_by_school"] = cur.fetchall()

    # Threshold is 33 years, not a tighter number like 18 or 25: this
    # generator's own oldest LEGITIMATE case is an alumnus admitted at grade
    # 12 in the very first cohort year, who graduated 11 years ago aged
    # ~18 and would therefore be genuinely, correctly ~29 today -- that's
    # real alumni ageing, not mess. 33 years comfortably clears that
    # legitimate ceiling while still catching every deliberately-injected
    # "future dob" / "forty-year-old student" / "wrong century" row.
    cur.execute(
        "select s.name, count(*) from public.students st join public.schools s on s.id = st.school_id "
        "where st.dob > current_date or st.dob < (current_date - interval '33 years') "
        "group by s.name order by s.name"
    )
    checks["impossible_dob_by_school"] = cur.fetchall()

    cur.execute(
        "select s.name, count(distinct st.source_system) from public.students st join public.schools s on s.id = st.school_id "
        "group by s.name order by s.name"
    )
    checks["distinct_source_systems_by_school"] = cur.fetchall()

    cur.execute(
        "select s.name, min(st.admission_date), max(st.admission_date) from public.students st "
        "join public.schools s on s.id = st.school_id where st.admission_date is not null "
        "group by s.name order by s.name"
    )
    checks["admission_date_range_by_school"] = cur.fetchall()

    cur.execute(
        "select s.name, count(*) from public.classes c join public.schools s on s.id = c.school_id "
        "where c.deleted_at is not null group by s.name order by s.name"
    )
    checks["ghost_classes_by_school"] = cur.fetchall()

    cur.execute("select count(*) from public.schools where id in (%s, %s)", (SCHOOL_A_ID, SCHOOL_B_ID))
    checks["schools_present"] = cur.fetchone()[0]

    for table in ("staff", "guardians", "students", "student_guardians", "classes", "enrolments"):
        cur.execute(sql.SQL("select count(*) from public.{t}").format(t=sql.Identifier(table)))
        checks[f"row_count_{table}"] = cur.fetchone()[0]

    return checks


# =============================================================================
# MAIN
# =============================================================================


def build_school_dataset(profile: SchoolProfile, rng: random.Random, fake: Faker, stats: Stats) -> dict[str, list[dict[str, Any]]]:
    school_row = {
        "id": profile.school_id,
        "name": profile.name,
        "legal_name": profile.legal_name,
        "timezone": profile.timezone,
        "locale": profile.locale,
        "region": profile.region,
        "created_at": datetime.now(timezone.utc),
    }

    staff = generate_staff(profile, rng, fake, stats)
    students = generate_students_base(profile, rng, fake, stats)
    duplicate_students = inject_student_mess(profile, students, rng, fake, stats)
    guardians, links = generate_guardians_and_links(profile, students, rng, fake, stats)
    classes, enrolments = generate_classes_and_enrolments(profile, students, staff, rng, stats)

    return {
        "school": [school_row],
        "staff": staff,
        "students": students + duplicate_students,
        "guardians": guardians,
        "student_guardians": links,
        "classes": classes,
        "enrolments": enrolments,
    }


def print_summary(stats: Stats, dataset_a: dict, dataset_b: dict, spot_checks: dict) -> None:
    print("\n" + "=" * 78)
    print("ESCOLENT SYNTHETIC DATA GENERATOR -- RUN SUMMARY")
    print("=" * 78)

    print("\n-- Row counts written this run (in-memory, before DB round trip) --")
    for label, dataset in (("School A", dataset_a), ("School B", dataset_b)):
        print(f"  {label}:")
        for table in ("staff", "students", "guardians", "student_guardians", "classes", "enrolments"):
            print(f"    {table:<20} {len(dataset[table])}")

    print("\n-- Mess taxonomy breakdown (counted at injection time) --")
    for key in sorted(stats.counts):
        print(f"  {key:<55} {stats.counts[key]}")

    print("\n-- Post-commit spot checks (read directly from the database) --")
    for key, value in spot_checks.items():
        print(f"  {key}: {value}")

    print("=" * 78 + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate/refresh Escolent's two synthetic dev schools.")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED, help=f"Faker/random content seed (default: {DEFAULT_SEED}, the canonical dataset).")
    parser.add_argument("--hard-reset", action="store_true", help="Best-effort DELETE the two synthetic schools before regenerating. Fails once audit_events has rows for them -- see README.md.")
    args = parser.parse_args()

    db_url = get_db_url()
    rng = random.Random(args.seed)
    Faker.seed(args.seed)
    fake = Faker()
    stats = Stats()

    try:
        conn = psycopg.connect(db_url, autocommit=False)
    except Exception as exc:  # noqa: BLE001
        print(f"Could not connect: {_sanitize(exc)}", file=sys.stderr)
        sys.exit(1)

    try:
        with conn.cursor() as cur:
            run_safety_gate(cur)

            if args.hard_reset:
                run_hard_reset(cur)

            dataset_a = build_school_dataset(SCHOOL_A, rng, fake, stats)
            dataset_b = build_school_dataset(SCHOOL_B, rng, fake, stats)

            # Insert in FK dependency order: schools -> staff/guardians ->
            # students -> student_guardians -> classes -> enrolments.
            upsert_rows(cur, "schools", SCHOOLS_COLUMNS, dataset_a["school"] + dataset_b["school"], has_updated_at=True)
            upsert_rows(cur, "staff", STAFF_COLUMNS, dataset_a["staff"] + dataset_b["staff"], has_updated_at=True)
            upsert_rows(cur, "guardians", GUARDIANS_COLUMNS, dataset_a["guardians"] + dataset_b["guardians"], has_updated_at=True)
            upsert_rows(cur, "students", STUDENTS_COLUMNS, dataset_a["students"] + dataset_b["students"], has_updated_at=True)
            student_guardian_rows = dataset_a["student_guardians"] + dataset_b["student_guardians"]
            vacate_stale_guardian_links(cur, student_guardian_rows)
            upsert_rows(cur, "student_guardians", STUDENT_GUARDIANS_COLUMNS, student_guardian_rows, has_updated_at=False)
            upsert_rows(cur, "classes", CLASSES_COLUMNS, dataset_a["classes"] + dataset_b["classes"], has_updated_at=True)
            upsert_rows(cur, "enrolments", ENROLMENTS_COLUMNS, dataset_a["enrolments"] + dataset_b["enrolments"], has_updated_at=False)

        conn.commit()
        print("Transaction committed.")

        with conn.cursor() as cur:
            spot_checks = run_spot_checks(cur)
        conn.commit()  # read-only, but close the transaction cleanly either way

    except SystemExit:
        conn.rollback()
        raise
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    print_summary(stats, dataset_a, dataset_b, spot_checks)


if __name__ == "__main__":
    main()
