import Link from "next/link";
import { getCurrentMembership, type CurrentMembership } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getOnboardingState, type OnboardingState } from "@/lib/onboarding/state";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { GenerationProgressBar } from "@/components/ui/generation-progress-bar";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SELECT_BASE, TEXTAREA_BASE } from "@/lib/styles";
import { cn } from "@/lib/utils";
import {
  chooseFork,
  skipForNow,
  submitClassStep,
  submitTeacherSelf,
  submitTeacherInvite,
  submitStudentStep,
  continueToReportStep,
  submitReportStep,
} from "./actions";

interface EnrolledStudent {
  student_id: string;
  students: { first_name: string; last_name: string } | null;
}

export default async function OnboardingPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  const step = state?.step ?? "fork";

  switch (step) {
    case "class":
      return <ClassStep />;
    case "teacher":
      return <TeacherStep className={state?.choices?.className as string | undefined} />;
    case "students":
      return await StudentsStep(membership, state);
    case "report":
      return await ReportStep(membership, state);
    case "done":
      return <DoneStep studentId={state?.choices?.studentId as string | undefined} />;
    case "fork":
    default:
      return <ForkStep membership={membership} forkChoice={state?.choices?.fork as string | undefined} />;
  }
}

function ForkStep({
  membership,
  forkChoice,
}: {
  membership: CurrentMembership;
  forkChoice?: string;
}) {
  // "import" already chosen — the import flow is the real next step, never
  // re-ask the fork question.
  if (forkChoice === "import") {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Continue your import
          </h1>
          <p className="mt-2 text-sm text-muted">
            You told us you already have records — pick up where you left off.
          </p>
        </div>
        <Link href="/import" className={BUTTON_PRIMARY}>
          Go to import
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Welcome to Escolent, {membership.schoolName}.
        </h1>
        <p className="mt-2 text-sm text-muted">
          Does your school already have its records somewhere?
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <form action={chooseFork}>
          <input type="hidden" name="choice" value="import" />
          <button type="submit" className={`${BUTTON_PRIMARY} w-full justify-start`}>
            Yes — I have a spreadsheet or another system
          </button>
        </form>
        <form action={chooseFork}>
          <input type="hidden" name="choice" value="fresh" />
          <button type="submit" className={`${BUTTON_SECONDARY} w-full justify-start`}>
            No — let&apos;s start fresh
          </button>
        </form>
        <form action={skipForNow}>
          <button type="submit" className="text-left text-sm text-muted underline">
            I&apos;ll set this up later
          </button>
        </form>
      </div>
    </div>
  );
}

function ClassStep() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          What&apos;s the first class you want to set up?
        </h1>
        <p className="mt-2 text-sm text-muted">
          e.g. &ldquo;8A Mathematics&rdquo; — you can add more later.
        </p>
      </div>
      <form action={submitClassStep} className="flex flex-col gap-4">
        <Field label="Class name" name="name" placeholder="e.g. 8A Mathematics" required />
        <Field label="Subject" name="subject" placeholder="e.g. Mathematics" />
        <SubmitButton className={`${BUTTON_PRIMARY} mt-2`} pendingLabel="Creating…">
          Create class
        </SubmitButton>
      </form>
    </div>
  );
}

function TeacherStep({ className }: { className?: string }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Who teaches {className ?? "this class"}?
        </h1>
        <p className="mt-2 text-sm text-muted">You can always change this later.</p>
      </div>
      <div className="flex flex-col gap-4">
        <form action={submitTeacherSelf}>
          <button type="submit" className={`${BUTTON_PRIMARY} w-full justify-start`}>
            I&apos;ll teach it myself
          </button>
        </form>
        <form action={submitTeacherInvite} className="flex flex-col gap-2">
          <Field label="Or invite a colleague" name="email" type="email" placeholder="colleague@school.com" />
          <SubmitButton className={`${BUTTON_SECONDARY} w-full justify-start`} pendingLabel="Inviting…">
            Invite them to teach it
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

async function StudentsStep(membership: CurrentMembership, state: OnboardingState | null) {
  const classId = state?.choices?.classId as string | undefined;
  const className = state?.choices?.className as string | undefined;
  const supabase = await createClient();

  const { data: enrolled } = await supabase
    .from("enrolments")
    .select("student_id, students(first_name, last_name)")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId ?? "")
    .is("deleted_at", null)
    .returns<EnrolledStudent[]>();

  const hasAny = (enrolled?.length ?? 0) > 0;

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Add a few students to {className ?? "your class"}.
        </h1>
        <p className="mt-2 text-sm text-muted">
          Each one is added and enrolled in one step — add as many as you like.
        </p>
      </div>

      {hasAny && (
        <ul className="flex flex-col gap-1 text-sm text-foreground">
          {enrolled?.map((e) => (
            <li key={e.student_id} className="flex items-center gap-2">
              <span aria-hidden="true" className="text-success">
                ✓
              </span>
              {e.students?.first_name} {e.students?.last_name}
            </li>
          ))}
        </ul>
      )}

      <form action={submitStudentStep} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="First name" name="first_name" required className="flex-1" />
        <Field label="Last name" name="last_name" required className="flex-1" />
        <SubmitButton className={BUTTON_PRIMARY} pendingLabel="Adding…">
          Add student
        </SubmitButton>
      </form>

      {hasAny && (
        <form action={continueToReportStep}>
          <button type="submit" className={BUTTON_SECONDARY}>
            Continue to your first report →
          </button>
        </form>
      )}
    </div>
  );
}

async function ReportStep(membership: CurrentMembership, state: OnboardingState | null) {
  const classId = state?.choices?.classId as string | undefined;
  const supabase = await createClient();

  const { data: enrolled } = await supabase
    .from("enrolments")
    .select("student_id, students(first_name, last_name)")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId ?? "")
    .is("deleted_at", null)
    .returns<EnrolledStudent[]>();

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Let&apos;s write your first report comment.
        </h1>
        <p className="mt-2 text-sm text-muted">
          The AI writes only from your notes below — it never invents grades or achievements.
          Nothing reaches a parent until a human approves the exact text.
        </p>
      </div>

      <form action={submitReportStep} className="flex flex-col gap-3">
        <input type="hidden" name="class_id" value={classId ?? ""} />
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Student
          <select name="student_id" required defaultValue="" className={SELECT_BASE}>
            <option value="" disabled>
              Choose a student
            </option>
            {enrolled?.map((e) => (
              <option key={e.student_id} value={e.student_id}>
                {e.students?.first_name} {e.students?.last_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Teacher notes
          <textarea
            name="teacher_notes"
            rows={4}
            required
            placeholder="What actually happened this term — strengths, effort, one area to work on…"
            className={cn(TEXTAREA_BASE)}
          />
        </label>
        <SubmitButton className={`${BUTTON_PRIMARY} mt-2 self-start`} pendingLabel="Generating…">
          Generate comment
        </SubmitButton>
        <GenerationProgressBar />
      </form>
    </div>
  );
}

function DoneStep({ studentId }: { studentId?: string }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          You&apos;re set up.
        </h1>
        <p className="mt-2 text-sm text-muted">
          You&apos;ve created a class, added a student, and written your first report draft.
          Nothing has been sent to a parent yet — a human still needs to review and approve the
          exact text.
        </p>
      </div>
      <div className="flex gap-3">
        {studentId && (
          <Link href={`/students/${studentId}/report`} className={BUTTON_PRIMARY}>
            Review your draft
          </Link>
        )}
        <Link href="/dashboard" className={BUTTON_SECONDARY}>
          Go to my school
        </Link>
      </div>
    </div>
  );
}
