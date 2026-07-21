#!/usr/bin/env python3
"""
Seeds demo `ai_content` rows covering all four states of the report-card
state machine (draft / approved / published / rejected), plus a draft with
an edited body -- so the design system's state-machine visual language
(design/DESIGN-SYSTEM.md §7.2) has something real to render against without
spending any Anthropic API credit. Re-run any time that UI changes and needs
re-checking -- this is a reusable fixture, not a one-off script.

Target: escolent-dev (rpmrnyyzxxnsmpzwaonw), confirmed via `supabase projects
list` the first time this was written -- not assumed. This script does not
choose or discover a target; it targets whatever POOLER_DATABASE_URL points
at, exactly like generate_synthetic_schools.py.

Targets the Architect's REAL school/class (Riverside Primary / 8A
Mathematics) by hardcoded id, but creates entirely NEW, clearly-tagged
students rather than touching any real, existing student -- see the safety
gate below.

IDENTIFIABILITY / CLEANUP (this is the whole point of the exercise -- demo
data must never be mistaken for real data before a real school sees this):
  - Every seeded student gets source_system='design_system_demo_seed' (an
    existing real column, reused, not invented) AND a "(seed)" suffix on
    their last name -- two independent, redundant signals.
  - Every row's id is a deterministic uuid5 derived from SEED_NAMESPACE (a
    frozen constant, distinct from generate_synthetic_schools.py's own
    namespace on purpose -- these are a different kind of seed data with a
    different cleanup lifecycle) + a stable string key. Re-running this
    script is idempotent -- verified by actually re-running it three times
    in a row, not assumed (the state-machine trigger rejects most "just
    reset and redo everything" approaches; see the current-status-gated
    transition logic below for why) -- and cleanup never depends on a
    fragile query, since the exact ids are always re-derivable from the
    same fixed keys below.
  - ai_generations rows are NOT cascade-deleted by deleting the seeded
    students (verified against the actual FK:
    ai_content_ai_generation_school_fk is `on delete set null`, not
    cascade) -- run cleanup_sql() (or pass --cleanup) to print the exact
    two-statement DELETE block, in the right order, before any real school
    demo.

## How to run it

    POOLER_DATABASE_URL=... .venv-rls-test/bin/python supabase/seed/seed_demo_ai_content.py

Uses the same psycopg dependency already pinned in
supabase/seed/requirements.txt -- no new dependency. `POOLER_DATABASE_URL`
lives in `landing/.env.local`; read it into an environment variable, never
paste it into a command you might commit, and never let it appear in log
output (same discipline as generate_synthetic_schools.py and
test_rls_isolation.py).

    POOLER_DATABASE_URL=... .venv-rls-test/bin/python supabase/seed/seed_demo_ai_content.py --cleanup

prints the cleanup SQL without seeding anything.
"""
import os
import sys
from uuid import UUID, uuid5

import psycopg
from psycopg.types.json import Json

# Frozen forever, distinct from generate_synthetic_schools.py's own
# FIXED_NAMESPACE on purpose -- this is "escolent design-system demo
# content" specifically, not bulk synthetic school data.
SEED_NAMESPACE = UUID("f3a1c9e2-4b7d-4a1e-9c3f-2d8b6a5e7c10")


def sid(key: str) -> UUID:
    return uuid5(SEED_NAMESPACE, key)


# This script's target school/class/prompt/approver, by id -- confirmed live
# against escolent-dev before this script was first written. The safety gate
# in main() re-verifies these resolve to the expected names on every run,
# rather than trusting a hardcoded id blindly against whatever database
# POOLER_DATABASE_URL happens to point at.
SCHOOL_ID = UUID("c1002e51-3028-446c-8102-1151aee85567")
SCHOOL_NAME = "Riverside Primary"
CLASS_ID = UUID("4868b8df-100d-4b95-94cf-cc2d97cf103c")
CLASS_NAME = "8A Mathematics"
APPROVER_USER_ID = UUID("f4d0052e-2d01-4d87-a569-5f2724eaec6c")
PROMPT_ID = UUID("1667b696-0861-4c6b-be18-168a5d3f0fbb")

AI_BODY_TEXT = (
    "Ben has shown steady effort in class this term, particularly in group problem-solving. "
    "He asks thoughtful questions and is beginning to show more confidence explaining his "
    "reasoning out loud. One area to keep working on: double-checking arithmetic before "
    "moving to the next step."
)
EDITED_BODY_TEXT = (
    "Ben has shown steady effort in class this term, particularly in group problem-solving. "
    "He asks thoughtful questions and is beginning to show more confidence explaining his "
    "reasoning out loud. One area to keep working on: double-checking arithmetic before "
    "moving to the next step -- I've noticed real improvement here just in the last two weeks."
)

# Five demo rows -- the four states in design/DESIGN-SYSTEM.md's provenance
# mapping (draft / approved / published / rejected), plus a plain-draft vs
# edited-draft pair so the "Edited" indicator (§7.2) has something to render
# against too.
DEMOS = [
    {"key": "draft-plain", "first": "Ada", "last": "Draft (seed)", "final_status": "draft", "edited": False},
    {"key": "draft-edited", "first": "Ben", "last": "Edited (seed)", "final_status": "draft", "edited": True},
    {"key": "approved", "first": "Cleo", "last": "Approved (seed)", "final_status": "approved", "edited": False},
    {"key": "rejected", "first": "Dax", "last": "Rejected (seed)", "final_status": "rejected", "edited": False},
    {"key": "published", "first": "Eve", "last": "Published (seed)", "final_status": "published", "edited": False},
]


def generation_id_for(key: str) -> UUID:
    return sid(f"design-system-demo-seed:{key}:generation")


def cleanup_sql() -> str:
    ids = ", ".join(f"'{generation_id_for(d['key'])}'" for d in DEMOS)
    return (
        "-- ai_generations is NOT cascade-deleted by deleting students -- delete it explicitly first.\n"
        f"DELETE FROM ai_generations WHERE id IN ({ids});\n"
        "DELETE FROM students WHERE source_system = 'design_system_demo_seed';"
    )


def main() -> None:
    if "--cleanup" in sys.argv:
        print(cleanup_sql())
        return

    conn = psycopg.connect(os.environ["POOLER_DATABASE_URL"])
    conn.autocommit = False
    cur = conn.cursor()

    # Safety gate (mirrors generate_synthetic_schools.py's own): verify the
    # hardcoded ids actually resolve to the expected school/class before
    # writing anything, so a misconfigured POOLER_DATABASE_URL fails loudly
    # with a clear message instead of a raw FK-violation trace (or, worse,
    # silently succeeding against the wrong project's coincidentally-valid ids).
    cur.execute("select name from public.schools where id = %s and deleted_at is null", (SCHOOL_ID,))
    school_row = cur.fetchone()
    cur.execute("select name from public.classes where id = %s and school_id = %s", (CLASS_ID, SCHOOL_ID))
    class_row = cur.fetchone()
    if not school_row or school_row[0] != SCHOOL_NAME or not class_row or class_row[0] != CLASS_NAME:
        conn.close()
        sys.exit(
            f"Safety gate failed: expected school {SCHOOL_ID} to be '{SCHOOL_NAME}' and class "
            f"{CLASS_ID} to be '{CLASS_NAME}' in '{SCHOOL_NAME}' -- got school={school_row}, "
            f"class={class_row}. Refusing to write anything. This script's ids are specific to "
            "escolent-dev's real demo data; if that data changed, update the constants above "
            "deliberately rather than letting this run silently against the wrong target."
        )

    created = []
    for demo in DEMOS:
        key = demo["key"]
        student_id = sid(f"design-system-demo-seed:{key}:student")
        enrolment_id = sid(f"design-system-demo-seed:{key}:enrolment")
        generation_id = generation_id_for(key)
        content_id = sid(f"design-system-demo-seed:{key}:content")

        cur.execute(
            """
            insert into public.students
                (id, school_id, first_name, last_name, enrollment_status, source_system)
            values (%s, %s, %s, %s, 'enrolled', 'design_system_demo_seed')
            on conflict (id) do update set
                first_name = excluded.first_name, last_name = excluded.last_name,
                deleted_at = null
            """,
            (student_id, SCHOOL_ID, demo["first"], demo["last"]),
        )

        cur.execute(
            """
            insert into public.enrolments (id, school_id, student_id, class_id, start_date)
            values (%s, %s, %s, %s, current_date)
            on conflict (id) do update set deleted_at = null
            """,
            (enrolment_id, SCHOOL_ID, student_id, CLASS_ID),
        )

        cur.execute(
            """
            insert into public.ai_generations
                (id, school_id, prompt_id, prompt_version, task, model, input, output,
                 input_tokens, output_tokens, cost_usd, latency_ms, status)
            values (%s, %s, %s, 1, 'report_card.comment', 'claude-haiku-4-5',
                    %s::jsonb, %s::jsonb, 412, 96, 0.000138, 842, 'ok')
            on conflict (id) do update set output = excluded.output
            """,
            (
                generation_id,
                SCHOOL_ID,
                PROMPT_ID,
                Json(
                    {"student_name": f"{demo['first']} {demo['last']}", "subject": "Mathematics",
                     "teacher_notes": "Steady effort, good group work, needs to slow down on arithmetic."}
                ),
                Json({"text": AI_BODY_TEXT}),
            ),
        )

        # INSERT must always be 'draft' -- the trigger rejects anything else.
        # On conflict (a re-run), do nothing: the row already exists in
        # whatever state a PRIOR run's transitions left it in, and the
        # trigger correctly rejects forcing an approved/published row back
        # to 'draft' (verified live -- that was this script's own first-draft
        # bug, caught by actually re-running it, not assumed safe). The
        # per-demo transitions below reassert the target state either way --
        # a legal no-op if already there (the trigger's own comments confirm
        # approved -> approved is a handled, legal path), or the real
        # transition on a genuinely fresh row.
        cur.execute(
            """
            insert into public.ai_content
                (id, school_id, content_type, subject_student_id, class_id, body,
                 status, authored_by, ai_generation_id, prompt_id, model)
            values (%s, %s, 'report_card.comment', %s, %s, %s::jsonb,
                    'draft', 'ai', %s, %s, 'claude-haiku-4-5')
            on conflict (id) do nothing
            """,
            (content_id, SCHOOL_ID, student_id, CLASS_ID,
             Json({"text": AI_BODY_TEXT}), generation_id, PROMPT_ID),
        )

        if demo["edited"]:
            # Always safe: this demo's target status is always 'draft', so
            # old.status is never in ('approved', 'published') -- the
            # redraft guard never fires, on a fresh row or a re-run alike.
            cur.execute(
                "update public.ai_content set edited_body = %s::jsonb where id = %s",
                (Json({"text": EDITED_BODY_TEXT}), content_id),
            )

        # Idempotency, take two: applying the FULL transition sequence
        # unconditionally on every run is exactly as illegal as the
        # ON CONFLICT reset above was -- e.g. a re-run of the 'published'
        # demo would try published -> approved first (to "re-approve" it),
        # which the trigger correctly rejects just as hard as approved ->
        # draft. Caught live, the same way: by actually re-running this
        # script twice, not by assuming the first fix was sufficient.
        # The real fix is to check the CURRENT status and only walk the
        # remaining legal edges from there -- a fresh 'draft' row walks the
        # full path to its target; a row already at its target walks zero
        # edges.
        cur.execute("select status from public.ai_content where id = %s", (content_id,))
        current_status = cur.fetchone()[0]

        if current_status == "draft" and demo["final_status"] in ("approved", "published"):
            cur.execute(
                "update public.ai_content set status = 'approved', approved_by = %s where id = %s",
                (APPROVER_USER_ID, content_id),
            )
            current_status = "approved"
        if current_status == "approved" and demo["final_status"] == "published":
            cur.execute("update public.ai_content set status = 'published' where id = %s", (content_id,))
        if current_status == "draft" and demo["final_status"] == "rejected":
            cur.execute("update public.ai_content set status = 'rejected' where id = %s", (content_id,))

        created.append((key, student_id, demo["final_status"]))

    conn.commit()
    cur.close()
    conn.close()

    print(f"Seeded 5 demo students in {SCHOOL_NAME} / {CLASS_NAME}:\n")
    for key, student_id, status in created:
        print(f"  {key:14s} status={status:10s} student_id={student_id}")

    print("\nCleanup (run before any real school demo):\n")
    print(cleanup_sql())


if __name__ == "__main__":
    main()
