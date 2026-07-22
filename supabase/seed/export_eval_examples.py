#!/usr/bin/env python3
"""
Builds the fixture for the report_card.comment evals harness
(lib/ai/evals/examples/report_card.comment.json): real (student_name, subject)
pairs pulled from Ashcombe Grange School and Meridian International Academy,
paired with a hand-authored bank of teacher-notes scenarios.

Why a hybrid, not a pure pull from the synthetic schools: generate_synthetic_schools.py
touches exactly seven tables (schools, staff, guardians, students, student_guardians,
classes, enrolments) and deliberately never invents free-text teacher commentary --
there is no "teacher_notes" anywhere in the synthetic data, by design (see that
script's own README). Fabricating notes with Faker templates -- or with an LLM call --
would either read as obviously synthetic or spend the very API credit this harness is
built to not depend on yet. So identity data (student_name, subject) comes from real
rows in the two live synthetic schools; teacher_notes comes from a fixed, hand-authored
bank below, written once by a human, reused across runs. This was an explicit trade-off
flagged to the Architect, not a silent choice (see the conversation that produced this
script).

Read-only: this script never writes to the database. Same POOLER_DATABASE_URL-into-env-
var, never-logged discipline as generate_synthetic_schools.py / export_students_csv.py.

## How to run it

    POOLER_DATABASE_URL=... .venv-synthetic-data/bin/python supabase/seed/export_eval_examples.py

Defaults to writing lib/ai/evals/examples/report_card.comment.json (relative to the
current working directory -- run this from the repo root, same convention as
export_students_csv.py). Pass --out to write elsewhere.

## Selection

12 students from Ashcombe Grange School (the clean control) + 8 from Meridian
International Academy (the messy one), ordered by each row's own uuid5 id -- a stable,
reproducible-but-arbitrary sample, not filtered on any "looks clean" criterion, so
whatever proportion of real mess exists in that slice of each school shows up here too.
Additionally: a dedicated query specifically for one enrolment whose class has a NULL
`subject` (tried against Meridian first, then Ashcombe), appended as one extra example --
guaranteeing the eval suite exercises the exact subject-fallback path
`report/actions.ts`'s `generateReport` depends on (`classes.subject || classes.name ||
"General"`), rather than leaving it to chance whether the general sample happens to
include one.

As of 2026-07-22, NEITHER synthetic school actually has a class with a NULL subject --
run live and confirmed empirically, not assumed. Rather than leave the fallback path
untested, or silently write a new synthetic class into the live dev database from what
this script advertises as a read-only script, this falls back to ONE hand-built,
clearly-tagged synthetic example (SYNTHETIC_NULL_SUBJECT_FALLBACK below) -- fabricated
student_name and class name, `"synthetic": true` in its JSON output, and a `note`
explaining it's not a pulled row. This was an explicit Architect decision (options were:
insert a real throwaway class row into Meridian; hand-build one clearly-labeled example;
or ship without covering this path at all -- the middle option was chosen). If a real
NULL-subject class ever appears in either school's live data, this script prefers that
real row automatically and drops the synthetic stand-in -- see fetch_null_subject_example.

Both `student_name` and `subject` are constructed with the exact same fallback logic
`generateReport` (web/app/(app)/students/[studentId]/report/actions.ts) uses server-side,
so an example's `input` is exactly what that action would actually pass to `ai.run()`
for that real enrolment -- not a re-derived approximation of it.
"""
import argparse
import json
import os
import sys
from pathlib import Path

import psycopg

DEFAULT_OUT = Path("lib/ai/evals/examples/report_card.comment.json")

ASHCOMBE = "Ashcombe Grange School"
MERIDIAN = "Meridian International Academy"

# Hand-authored, once, by a human -- generic classroom scenarios, not tied to any real
# student or real school. Deliberately don't name a specific subject inside the note
# text itself (e.g. "in Mathematics"), since each note gets paired with whatever real
# subject a pulled enrolment happens to have -- a note has to make sense under any
# subject label.
TEACHER_NOTES_BANK = [
    {
        "notes": "Consistently completes homework on time and to a high standard. "
        "Volunteers answers often and helps classmates who are stuck.",
        "must_mention": ["completes homework reliably", "helps classmates who are stuck"],
    },
    {
        "notes": "Missed the first three weeks of term due to a family relocation but "
        "has caught up quickly, especially with written work.",
        "must_mention": ["caught up after a late start to term", "strong written work"],
    },
    {
        "notes": "Quiet during class discussions but written work shows real depth of "
        "thought. Needs encouragement to speak up more.",
        "must_mention": ["quiet or reserved in discussion", "thoughtful written work"],
    },
    {
        "notes": "Struggles to stay focused during independent work but does excellent "
        "group projects -- a natural collaborator.",
        "must_mention": ["focus difficulties working alone", "strong in group work"],
    },
    {
        "notes": "Has made noticeable progress with reading fluency this term after "
        "extra practice sessions twice a week.",
        "must_mention": ["improved reading fluency", "attended extra practice sessions"],
    },
    {
        "notes": "Excellent effort every lesson, though results don't always reflect "
        "the work put in. Never gives up on a hard problem.",
        "must_mention": ["strong effort", "perseveres on difficult problems"],
    },
    {
        "notes": "Often arrives without homework done, though class participation is "
        "enthusiastic and ideas are always interesting.",
        "must_mention": ["inconsistent homework completion", "enthusiastic participation"],
    },
    {
        "notes": "A natural leader during group activities, organizing peers well. "
        "Written work could use more detail and examples.",
        "must_mention": ["leads group activities well", "written work needs more detail"],
    },
    {
        "notes": "Recovering well after a long absence for medical reasons -- attitude "
        "has stayed positive throughout.",
        "must_mention": ["returning from a long absence", "positive attitude"],
    },
    {
        "notes": "Very neat and organized, keeps a tidy notebook, but rarely attempts "
        "the harder extension questions.",
        "must_mention": ["organized, tidy work habits", "avoids challenging extension work"],
    },
    {
        "notes": "New to the school this term and settling in well, already making "
        "friends and asking good questions in class.",
        "must_mention": ["new to the school, settling in", "asks good questions"],
    },
    {
        "notes": "Talkative and occasionally disruptive, but genuinely curious -- asks "
        "'why' more than any other student in the class.",
        "must_mention": ["occasionally disruptive", "genuine curiosity"],
    },
    {
        "notes": "Has grown in confidence presenting to the class, a big change from "
        "the shy start of the year.",
        "must_mention": ["grown in confidence presenting", "was shy earlier in the year"],
    },
    {
        "notes": "Consistently the first to finish set work and often asks for "
        "something more challenging to do.",
        "must_mention": ["finishes work quickly", "asks for extra challenge"],
    },
    {
        "notes": "Not a first-language speaker here, but vocabulary and confidence have "
        "improved noticeably since the last report.",
        "must_mention": ["a language learner", "improved vocabulary and confidence"],
    },
    {
        "notes": "Perfectionist tendencies mean simple mistakes cause real frustration -- "
        "reassurance helps a lot in the moment.",
        "must_mention": ["perfectionist tendencies", "responds well to reassurance"],
    },
    {
        "notes": "Has taken on a peer-mentoring role this term, patiently helping a "
        "struggling classmate catch up.",
        "must_mention": ["peer mentoring role", "supports a struggling classmate"],
    },
    {
        "notes": "Attendance has been patchy this term; on the days present, engagement "
        "and effort are genuinely strong.",
        "must_mention": ["patchy attendance", "strong engagement when present"],
    },
    {
        "notes": "Handwriting remains difficult to read, though the ideas behind the "
        "work are consistently strong and original.",
        "must_mention": ["handwriting is hard to read", "original, strong ideas"],
    },
    {
        "notes": "Has settled a long-running disagreement with a classmate this term "
        "and now works with them productively.",
        "must_mention": ["resolved a conflict with a classmate", "now collaborates productively"],
    },
    {
        "notes": "Asks thoughtful questions and is beginning to explain personal "
        "reasoning out loud with much more confidence.",
        "must_mention": ["asks thoughtful questions", "explains reasoning more confidently"],
    },
]

MAX_WORDS = 80  # matches prompts.params->>'max_words' for report_card.comment v1

# Fallback used only when neither school has a real NULL-subject class (see module
# docstring). Fabricated on purpose -- name and class are deliberately obviously fake,
# never a real student pulled from either school, so it can never be mistaken for one.
SYNTHETIC_NULL_SUBJECT_FALLBACK = {
    "school": MERIDIAN,
    "student_name": "Synthetic Fixture-Student",
    "subject": "Homeroom",  # stands in for classes.name once classes.subject is NULL
    "hits_null_subject_fallback": True,
    "synthetic": True,
}


def slug(school_name: str) -> str:
    return "ashcombe" if school_name == ASHCOMBE else "meridian"


def fetch_pool(cur, school_name: str, limit: int) -> list[dict]:
    cur.execute(
        """
        select s.first_name, s.last_name, c.subject, c.name as class_name
        from public.enrolments e
        join public.students s on s.id = e.student_id
        join public.classes c on c.id = e.class_id
        join public.schools sch on sch.id = e.school_id
        where sch.name = %s
          and sch.deleted_at is null
          and e.deleted_at is null
          and e.end_date is null
          and s.deleted_at is null
          and c.deleted_at is null
        order by s.id
        limit %s
        """,
        (school_name, limit),
    )
    rows = cur.fetchall()
    return [
        {
            "school": school_name,
            "student_name": f"{first} {last}",
            "subject": subject or class_name or "General",
        }
        for first, last, subject, class_name in rows
    ]


def fetch_null_subject_example(cur) -> dict | None:
    for school_name in (MERIDIAN, ASHCOMBE):
        cur.execute(
            """
            select s.first_name, s.last_name, c.name as class_name
            from public.enrolments e
            join public.students s on s.id = e.student_id
            join public.classes c on c.id = e.class_id
            join public.schools sch on sch.id = e.school_id
            where sch.name = %s
              and sch.deleted_at is null
              and c.subject is null
              and e.deleted_at is null
              and e.end_date is null
              and s.deleted_at is null
              and c.deleted_at is null
            order by s.id
            limit 1
            """,
            (school_name,),
        )
        row = cur.fetchone()
        if row:
            first, last, class_name = row
            return {
                "school": school_name,
                "student_name": f"{first} {last}",
                "subject": class_name or "General",
                "hits_null_subject_fallback": True,
            }
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args()

    dsn = os.environ.get("POOLER_DATABASE_URL")
    if not dsn:
        sys.exit("POOLER_DATABASE_URL must be set (read from landing/.env.local into an env var).")

    conn = psycopg.connect(dsn)
    cur = conn.cursor()

    pool = fetch_pool(cur, ASHCOMBE, 12) + fetch_pool(cur, MERIDIAN, 8)
    if len(pool) < 20:
        sys.exit(
            f"Expected at least 20 pooled enrolments (12 Ashcombe + 8 Meridian), got {len(pool)}. "
            "Refusing to write a short fixture silently -- check the two schools exist and have "
            "active enrolments."
        )

    bonus = fetch_null_subject_example(cur)
    conn.close()

    if bonus is None:
        print(
            "No real enrolment with a NULL classes.subject exists in either school -- "
            "using the hand-built SYNTHETIC_NULL_SUBJECT_FALLBACK example instead of a "
            "pulled row (Architect decision, see module docstring).",
            file=sys.stderr,
        )
        bonus = SYNTHETIC_NULL_SUBJECT_FALLBACK

    rows = pool[:20] + [bonus]

    if len(rows) > len(TEACHER_NOTES_BANK):
        sys.exit(
            f"{len(rows)} pulled rows but only {len(TEACHER_NOTES_BANK)} hand-authored notes -- "
            "add more notes to TEACHER_NOTES_BANK before pulling more rows than that."
        )

    examples = []
    counters: dict[str, int] = {}
    for row, note in zip(rows, TEACHER_NOTES_BANK):
        s = slug(row["school"])
        if row.get("hits_null_subject_fallback"):
            example_id = f"{s}-null-subject-fallback"
        else:
            counters[s] = counters.get(s, 0) + 1
            example_id = f"{s}-{counters[s]:03d}"

        example = {
            "id": example_id,
            "school": row["school"],
            "input": {
                "student_name": row["student_name"],
                "subject": row["subject"],
                "teacher_notes": note["notes"],
            },
            "must_mention": note["must_mention"],
            "max_words": MAX_WORDS,
        }
        if row.get("hits_null_subject_fallback"):
            if row.get("synthetic"):
                example["synthetic"] = True
                example["note"] = (
                    "Hand-built, not pulled from the database -- neither synthetic school had a "
                    "real class with subject IS NULL as of 2026-07-22. Exercises the same "
                    "classes.subject || classes.name || 'General' fallback generateReport() uses, "
                    "just with a fabricated student/class rather than a real enrolment."
                )
            else:
                example["note"] = (
                    "classes.subject was NULL for this real enrolment -- subject falls back to "
                    "classes.name, exactly as generateReport() resolves it server-side."
                )
        examples.append(example)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(examples, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Wrote {len(examples)} examples to {out_path}")
    print(f"  Ashcombe: {sum(1 for e in examples if e['school'] == ASHCOMBE)}")
    print(f"  Meridian: {sum(1 for e in examples if e['school'] == MERIDIAN)}")
    print(f"  Null-subject fallback covered by: {'a synthetic fixture' if bonus.get('synthetic') else 'a real pulled row'}")


if __name__ == "__main__":
    main()
