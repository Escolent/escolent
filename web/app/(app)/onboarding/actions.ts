"use server";

import { redirect } from "next/navigation";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getOnboardingState, upsertOnboardingState } from "@/lib/onboarding/state";
import { createClass } from "@/app/(app)/classes/actions";
import { addStudent, enrolStudent } from "@/app/(app)/students/actions";
import { createInvite } from "@/app/(app)/settings/invites/actions";
import { generateReport } from "@/app/(app)/students/[studentId]/report/actions";

// ---------------------------------------------------------------------------
// Step 0: the fork.
// ---------------------------------------------------------------------------

// "choice" is never trusted beyond the two real branches below — anything
// else redirects back to the fork rather than silently doing nothing.
export async function chooseFork(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const choice = String(formData.get("choice") ?? "");

  if (choice === "import") {
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
      choices: { fork: "import" },
    });
    // Hands off to the EXISTING import flow — never a new importer.
    redirect("/import");
  }

  if (choice === "fresh") {
    // Advances to the real "class" screen now that Stage 7 builds it — Stage
    // 6 deliberately kept step at 'fork' here because nothing further
    // existed yet.
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
      step: "class",
      choices: { fork: "fresh" },
    });
    redirect("/onboarding");
  }

  redirect("/onboarding");
}

// "I'll set this up later" — records that the fork was seen and deferred,
// never advances `step`, never blocks anything.
export async function skipForNow(): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    choices: { fork: "later" },
  });

  redirect("/dashboard");
}

// ---------------------------------------------------------------------------
// Step "class" — reuses createClass UNCHANGED, then records which class this
// wizard session is about and advances to "teacher".
// ---------------------------------------------------------------------------

export async function submitClassStep(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  await createClass(formData);

  const supabase = await createClient();
  // createClass doesn't return the new row's id (its signature stays exactly
  // as students/classes pages already call it) — the wizard re-reads its own
  // most recent write instead, same session, same request chain, no race.
  const { data: cls } = await supabase
    .from("classes")
    .select("id, name")
    .eq("school_id", membership.schoolId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; name: string }>();

  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    step: "teacher",
    choices: { ...(state?.choices ?? {}), classId: cls?.id, className: cls?.name },
  });
  redirect("/onboarding");
}

// ---------------------------------------------------------------------------
// Step "teacher" — "myself" is pure wizard bookkeeping (no class column
// exists today for "who teaches this" beyond the optional, currently-unused
// `classes.homeroom_staff_id`, and a founder has no `staff` row of their own
// to point it at — inventing that assignment machinery is out of scope for
// this step; the question's real job is routing to "invite a colleague" or
// not). "Invite a colleague" reuses createInvite UNCHANGED.
// ---------------------------------------------------------------------------

export async function submitTeacherSelf(): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    step: "students",
    choices: { ...(state?.choices ?? {}), teacher: "self" },
  });
  redirect("/onboarding");
}

export async function submitTeacherInvite(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);

  // A plain staff member (not owner/admin) walking through onboarding can't
  // invite — createInvite would throw. Fall back to "myself" rather than
  // dead-ending the wizard on a permissions error.
  if (isAdminRole(membership.role)) {
    const email = String(formData.get("email") ?? "").trim();
    if (email) {
      const inviteForm = new FormData();
      inviteForm.set("email", email);
      inviteForm.set("role", "staff");
      await createInvite(inviteForm);
      await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
        step: "students",
        choices: { ...(state?.choices ?? {}), teacher: "invited", teacherEmail: email },
      });
      redirect("/onboarding");
    }
  }

  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    step: "students",
    choices: { ...(state?.choices ?? {}), teacher: "self" },
  });
  redirect("/onboarding");
}

// ---------------------------------------------------------------------------
// Step "students" — add + enrol in ONE user-facing step, closing the
// two-step gap DESIGN-SYSTEM.md §7.3 flags. Under the hood this still calls
// addStudent then enrolStudent UNCHANGED, one after the other — the wizard
// only orchestrates two existing, independently-validated writes; it does
// not reimplement either.
// ---------------------------------------------------------------------------

export async function submitStudentStep(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  const classId = state?.choices?.classId as string | undefined;

  if (!classId) {
    // Shouldn't happen (the class step always sets this), but never crash
    // the wizard over missing state — send them back to create one.
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, { step: "class" });
    redirect("/onboarding");
  }

  await addStudent(formData);

  const { data: student } = await supabase
    .from("students")
    .select("id")
    .eq("school_id", membership.schoolId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string }>();

  if (student) {
    const enrolForm = new FormData();
    enrolForm.set("student_id", student.id);
    enrolForm.set("class_id", classId);
    await enrolStudent(enrolForm);
  }

  redirect("/onboarding");
}

// The "students" screen keeps you on that same step after each add (so you
// can add more than one) — this is the explicit "I'm done adding, let's
// write a report" advance. Guarded server-side (not just by the UI only
// showing this button once ≥1 student exists): the page decides whether to
// render the button, but the action re-checks for real before advancing.
export async function continueToReportStep(): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  const classId = state?.choices?.classId as string | undefined;

  const { count } = await supabase
    .from("enrolments")
    .select("id", { count: "exact", head: true })
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId ?? "")
    .is("deleted_at", null);

  if (!count) {
    // Nothing enrolled yet — stay on the students step rather than advancing
    // to a report screen with nobody to write about.
    redirect("/onboarding");
  }

  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    step: "report",
  });
  redirect("/onboarding");
}

// ---------------------------------------------------------------------------
// Import-fork continuation — closes the real gap traced in Stage 7: a school
// that picks "I already have records" at the fork lands at /import, commits
// real students, and nothing ever advances `step` past 'fork' (the import
// flow is deliberately decoupled from onboarding_state — see field-labels.ts
// and review/actions.ts, neither touches this table). The dashboard's "Get
// your school set up" card then shows forever.
//
// This is the ONLY new seam: a user-driven "continue setup" action, called
// from a signpost on the import review page and from the fork screen once
// students exist — never a side effect of committing an import row. The
// commit hot-path (map/actions.ts, review/actions.ts) stays untouched.
// ---------------------------------------------------------------------------

// Idempotent — safe to call more than once (e.g. the review-page signpost
// and the fork screen's own button could both be visible in different tabs).
// Already done -> dashboard. Already past the fork -> just resume wherever
// they are (no write). Only at 'fork' does this actually advance anything.
export async function continueFromImport(): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);

  if (state?.completedAt) {
    redirect("/dashboard");
  }

  if (!state || state.step === "fork") {
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
      step: "class",
      choices: { ...(state?.choices ?? {}), fork: "import" },
    });
  }

  redirect("/onboarding");
}

// Import counterpart of submitStudentStep — the students already exist (the
// import created them), so this step ENROLS rather than adds+enrols. Loops
// enrolStudent UNCHANGED over every checked id, same one-existing-action-at-
// a-time orchestration precedent as submitStudentStep. Not Promise.all: each
// enrolStudent call is independently staff-gated and RLS-scoped, and a
// sequential loop matches this codebase's existing per-row-independent
// pattern (see review/actions.ts's commitAllClean).
export async function enrolExistingStudents(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  const classId = state?.choices?.classId as string | undefined;

  if (!classId) {
    // Shouldn't happen (the class step always sets this), but never crash
    // the wizard over missing state — send them back to create one.
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, { step: "class" });
    redirect("/onboarding");
  }

  const studentIds = formData
    .getAll("student_id")
    .map((v) => String(v))
    .filter(Boolean);

  for (const studentId of studentIds) {
    const enrolForm = new FormData();
    enrolForm.set("student_id", studentId);
    enrolForm.set("class_id", classId);
    await enrolStudent(enrolForm);
  }

  redirect("/onboarding");
}

// ---------------------------------------------------------------------------
// Step "report" — reuses generateReport UNCHANGED. This is the deliberate
// guarantee-preservation move: generateReport persists via the same
// ai.run(..., persist) path the real report page uses, gated by the same
// untouched ai_content_state_machine DB trigger — a draft, never anything
// higher, regardless of what this wizard does. The wizard never writes
// ai_content directly and never approves anything itself.
// ---------------------------------------------------------------------------

export async function submitReportStep(formData: FormData): Promise<void> {
  await generateReport(formData);

  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  const studentId = String(formData.get("student_id") ?? "");

  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    step: "done",
    completedAt: new Date().toISOString(),
    choices: { ...(state?.choices ?? {}), studentId },
  });
  redirect("/onboarding");
}
