#!/usr/bin/env python3
"""
Exports a school's guardian CONTACTS to a CSV file, shaped like a real
legacy SIS "contacts" export — the guardian-slice counterpart to
export_students_csv.py, extending it rather than reinventing its
conventions (same POOLER_DATABASE_URL-into-env-var discipline, same
argparse shape, same read-only guarantee).

## Row granularity (approved plan's CSV-shape decision)

ONE ROW PER GUARDIAN-STUDENT LINK, not one row per guardian. A household
guardian linked to two children (`student_guardians` rows sharing the same
`guardian_id` — see generate_synthetic_schools.py's SIBLING_REUSE_RATE)
appears TWICE, once per child, with the SAME `external_id` both times. That
repetition is deliberate: it is what exercises the import flow's guardian
self-dedup (create the guardian once, add N links) on real seeded data,
rather than needing a hand-built fixture to prove that path works.

The near-clone DUPLICATE guardians the synthetic generator already seeds for
School B (same name, contact info off by a digit or a ".NN" suffix,
`external_id = NULL` on the clone — see `duplicate_guardian_fraction` in
generate_synthetic_schools.py) come through this export for free: this
script performs no messiness injection of its own, exactly like
export_students_csv.py doesn't. If a household guardian's clone happens to
also be linked to that household's children, the clone's own row(s) show up
with a blank guardian external_id, same as it exists in the seeded database.

## How to run it

    POOLER_DATABASE_URL=... .venv-synthetic-data/bin/python supabase/seed/export_guardians_csv.py
    POOLER_DATABASE_URL=... .venv-synthetic-data/bin/python supabase/seed/export_guardians_csv.py --school "Ashcombe Grange School" --out /tmp/ashcombe_guardians.csv

Defaults to Meridian International Academy (School B, the messy one) and
writes to `guardians_export.csv` in the current directory.

Read-only: this script never writes to the database.
"""
import argparse
import csv
import os
import sys

import psycopg

# Matches web/lib/import/guardian-fields.ts's GUARDIAN_TARGET_FIELDS exactly
# (order doesn't matter for import — the mapping step re-reads headers by
# name — but matching it here means this file's own headers exact-match on
# Tier 1 with zero column mapping required, the same "free win" property
# export_students_csv.py's output already has for the student import).
COLUMNS = [
    "external_id", "source_system", "first_name", "last_name", "email", "phone",
    "student_external_id", "relationship", "is_primary",
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--school", default="Meridian International Academy")
    parser.add_argument("--out", default="guardians_export.csv")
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

    # One row per active student_guardians link, joined out to the guardian
    # and the linked student's own external_id (the resolution key a real
    # guardian import needs — see guardian-resolution.ts). `sg.is_primary`
    # is cast to text ("true"/"false") to match every other column's plain
    # string shape in the CSV — the import's own confidence engine parses
    # it back as a string, same as everything else in this file.
    cur.execute(
        """
        select
            g.external_id,
            g.source_system,
            g.first_name,
            g.last_name,
            g.email,
            g.phone,
            s.external_id as student_external_id,
            sg.relationship,
            sg.is_primary::text
        from public.student_guardians sg
        join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
        join public.students s on s.id = sg.student_id and s.school_id = sg.school_id
        where sg.school_id = %s
          and sg.deleted_at is null
          and g.deleted_at is null
          and s.deleted_at is null
        order by g.external_id nulls last, s.external_id nulls last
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

    print(f"Exported {len(rows)} guardian-student links from '{args.school}' to {args.out}")


if __name__ == "__main__":
    main()
