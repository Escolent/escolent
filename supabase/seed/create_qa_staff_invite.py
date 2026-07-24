#!/usr/bin/env python3
"""
One-off QA bootstrap: creates a single `invites` row attaching a real staff
login to Meridian International Academy (the messy synthetic school), so a
human (or an HTTP-driven walkthrough) can exercise the product's REAL
invite-redemption path (`handle_new_user`, migration
20260718120100_auth_membership_bootstrap.sql) instead of hand-crafting a
`memberships` row directly.

WHY THIS EXISTS: `generate_synthetic_schools.py` deliberately creates no
logins for either synthetic school (`staff.user_id` / `guardians.user_id` are
always NULL, confirmed live) -- and an UNINVITED sign-up always creates a
brand-new school as its own owner, never attaches to an existing one. The
only legitimate path onto an EXISTING school is a valid `invites` row (see
that migration's file header). This script creates exactly one such row,
the same way `createInvite` in
web/app/(app)/settings/invites/actions.ts does from the product UI --
just from a script, since no admin login exists yet to click the button.

Mirrors seed_demo_ai_content.py's conventions: safety-gate-before-write,
POOLER_DATABASE_URL read into an env var (never pasted into a command,
never logged), same psycopg dependency already pinned in
supabase/seed/requirements.txt -- no new dependency.

IDENTIFIABILITY: the invited email is qa-meridian-staff@escolent.com --
clearly tagged, not a real person's address. This is QA/dev fixture data,
not synthetic-generator output, so it is NOT covered by
generate_synthetic_schools.py's own cleanup story; see this script's
--cleanup output for the exact statement to remove it (and the
memberships/auth.users rows the subsequent sign-up creates, which this
script does not itself write and therefore cannot delete).

## How to run it

    POOLER_DATABASE_URL=... .venv-rls-test/bin/python supabase/seed/create_qa_staff_invite.py

Prints the exact `/signup?invite_token=...` URL to complete the sign-up
with, against whichever host the dev server / preview happens to be running
on (the URL printed uses a placeholder host -- swap in the real one).

    POOLER_DATABASE_URL=... .venv-rls-test/bin/python supabase/seed/create_qa_staff_invite.py --cleanup

prints the cleanup SQL without writing anything.
"""
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import psycopg

# Confirmed live against escolent-dev before this script was first written
# (see generate_synthetic_schools.py's own SCHOOL_B / Meridian profile) --
# the safety gate below re-verifies this resolves to the expected name on
# every run, rather than trusting a hardcoded id blindly.
SCHOOL_ID = uuid.UUID("3226a95c-cf8c-5117-a923-333be57ebab8")
SCHOOL_NAME = "Meridian International Academy"

INVITE_EMAIL = "qa-meridian-staff@escolent.com"
INVITE_ROLE = "staff"


def cleanup_sql(invite_id: uuid.UUID) -> str:
    return (
        f"-- Removes only the invite row itself. If the sign-up was completed,\n"
        f"-- ALSO remove the resulting membership + auth user (find the user id\n"
        f"-- via: select user_id from public.memberships where school_id = "
        f"'{SCHOOL_ID}' and role = 'staff';  then delete from auth.users where "
        f"id = '<that id>' -- cascades to memberships).\n"
        f"DELETE FROM public.invites WHERE id = '{invite_id}';"
    )


def main() -> None:
    conn = psycopg.connect(os.environ["POOLER_DATABASE_URL"])
    conn.autocommit = False
    cur = conn.cursor()

    if "--cleanup" in sys.argv:
        cur.execute(
            "select id from public.invites where school_id = %s and email = %s "
            "order by created_at desc limit 1",
            (SCHOOL_ID, INVITE_EMAIL),
        )
        row = cur.fetchone()
        conn.close()
        if not row:
            print("No matching invite found -- nothing to clean up.")
            return
        print(cleanup_sql(row[0]))
        return

    # Safety gate (mirrors seed_demo_ai_content.py's own): verify the
    # hardcoded school id actually resolves to the expected school before
    # writing anything.
    cur.execute("select name from public.schools where id = %s and deleted_at is null", (SCHOOL_ID,))
    school_row = cur.fetchone()
    if not school_row or school_row[0] != SCHOOL_NAME:
        conn.close()
        sys.exit(
            f"Safety gate failed: expected school {SCHOOL_ID} to be '{SCHOOL_NAME}', got "
            f"{school_row}. Refusing to write anything -- this script's id is specific to "
            "escolent-dev's synthetic data; if that data changed, update the constant above "
            "deliberately rather than letting this run silently against the wrong target."
        )

    # Don't create a second live invite if an unexpired, unaccepted one
    # already exists for this exact email -- reuse it instead (idempotent,
    # same spirit as seed_demo_ai_content.py's ON CONFLICT DO NOTHING).
    cur.execute(
        "select id, token, expires_at from public.invites "
        "where school_id = %s and email = %s and accepted_at is null and expires_at > now() "
        "order by created_at desc limit 1",
        (SCHOOL_ID, INVITE_EMAIL),
    )
    existing = cur.fetchone()
    if existing:
        invite_id, token, expires_at = existing
        conn.close()
        print(f"Reusing existing, still-valid invite {invite_id} (expires {expires_at}).")
        print(f"\nSign-up URL:\n  http://127.0.0.1:3000/signup?invite_token={token}\n")
        return

    invite_id = uuid.uuid4()
    token = str(uuid.uuid4())
    expires_at = datetime.now(timezone.utc) + timedelta(days=1)

    cur.execute(
        """
        insert into public.invites (id, school_id, email, role, token, expires_at)
        values (%s, %s, %s, %s, %s, %s)
        """,
        (invite_id, SCHOOL_ID, INVITE_EMAIL, INVITE_ROLE, token, expires_at),
    )
    conn.commit()
    cur.close()
    conn.close()

    print(f"Created invite {invite_id} for {INVITE_EMAIL} ({INVITE_ROLE}) at {SCHOOL_NAME}.")
    print(f"Expires: {expires_at.isoformat()}")
    print(f"\nSign-up URL:\n  http://127.0.0.1:3000/signup?invite_token={token}\n")
    print("Cleanup (run --cleanup for the exact statement once no longer needed):")
    print(f"  {cleanup_sql(invite_id)}")


if __name__ == "__main__":
    main()
