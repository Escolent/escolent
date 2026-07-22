#!/usr/bin/env python3
"""
Exports a school's `students` rows to a CSV file, shaped like a real legacy
SIS export a school might actually hand over — this is what turns Meridian
International Academy's already-seeded mess (docs/SYNTHETIC-DATA.md, School
B: "twelve years of chaos... exactly the kind of school our Migration Agent
exists to rescue") into a realistic demo input file for the import flow,
rather than a contrived fixture built by hand.

No CSV export tooling existed anywhere in the repo before this script
(confirmed by grep across supabase/ and web/ before writing it) — this is
new, but reuses the exact `POOLER_DATABASE_URL`-into-env-var, never-logged
discipline already established by generate_synthetic_schools.py and
seed_demo_ai_content.py.

## How to run it

    POOLER_DATABASE_URL=... .venv-synthetic-data/bin/python supabase/seed/export_students_csv.py
    POOLER_DATABASE_URL=... .venv-synthetic-data/bin/python supabase/seed/export_students_csv.py --school "Ashcombe Grange School" --out /tmp/ashcombe.csv

Defaults to Meridian International Academy (School B, the messy one) and
writes to `students_export.csv` in the current directory.

Read-only: this script never writes to the database. Column set matches
what a real legacy export plausibly contains — external_id, source_system,
first_name, last_name, preferred_name, dob, gender, enrollment_status,
admission_date — deliberately excluding internal columns (`id`, `school_id`,
`created_at`, `updated_at`, `deleted_at`) a real school's own export would
never have, since those are Escolent's, not theirs.
"""
import argparse
import csv
import os
import sys

import psycopg

COLUMNS = [
    "external_id", "source_system", "first_name", "last_name",
    "preferred_name", "dob", "gender", "enrollment_status", "admission_date",
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--school", default="Meridian International Academy")
    parser.add_argument("--out", default="students_export.csv")
    args = parser.parse_args()

    dsn = os.environ.get("POOLER_DATABASE_URL")
    if not dsn:
        sys.exit("POOLER_DATABASE_URL must be set (read from landing/.env.local into an env var).")

    conn = psycopg.connect(dsn)
    cur = conn.cursor()

    cur.execute("select id from public.schools where name = %s and deleted_at is null", (args.school,))
    row = cur.fetchone()
    if not row:
        conn.close()
        sys.exit(f"No school named '{args.school}' found (or it's soft-deleted). Nothing exported.")
    school_id = row[0]

    cur.execute(
        f"""
        select {", ".join(COLUMNS)}
        from public.students
        where school_id = %s and deleted_at is null
        order by external_id nulls last
        """,
        (school_id,),
    )
    rows = cur.fetchall()
    conn.close()

    with open(args.out, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(COLUMNS)
        for row in rows:
            writer.writerow(["" if v is None else v for v in row])

    print(f"Exported {len(rows)} students from '{args.school}' to {args.out}")


if __name__ == "__main__":
    main()
