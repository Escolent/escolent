import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/session";
import { getOnboardingState, type OnboardingState } from "@/lib/onboarding/state";
import { CARD_STATIC, BUTTON_PRIMARY } from "@/lib/styles";

interface OnboardingCard {
  heading: string;
  body: string;
  href: string;
  cta: string;
}

// The five real steps a fresh-path wizard session moves through, in order —
// used only to render "step N of 5"; `step` itself stays the source of
// truth (see web/lib/onboarding/state.ts), this is purely display.
const STEP_ORDER = ["fork", "class", "teacher", "students", "report"] as const;

// Replaces the old static, count-derived 3-step checklist (create a class →
// add a student → enrol) with the real onboarding_state machine (migration
// 20260726120000) — a school that later drops to 0 students no longer
// "un-onboards," and this card disappears PERMANENTLY once `completed_at` is
// set, rather than being re-derived from live counts on every load.
function resolveOnboardingCard(
  onboarding: OnboardingState | null,
  isEstablished: boolean,
  hasStudents: boolean,
): OnboardingCard | null {
  if (onboarding?.completedAt) return null;

  // No row exists AND the school already clearly has classes+students: this
  // predates the onboarding_state migration entirely, not a school that
  // genuinely needs onboarding with no way to ever mark itself "done". This
  // is a one-time bootstrap fallback, not ongoing count-derived progress
  // tracking (the whole bug this feature fixes) -- it only ever fires for a
  // membership that has NEVER had a row, and it only ever suppresses the
  // card; it never fabricates a completed_at or blocks anything else.
  if (!onboarding && isEstablished) return null;

  const step = onboarding?.step ?? "fork";
  const fork = onboarding?.choices?.fork;

  // Still at the fork (never visited, saw it and chose "later") — the "never
  // started" framing. Once "fresh" is chosen, `step` immediately advances
  // past 'fork' (see chooseFork), so this branch naturally stops applying to
  // that path. "import" ALSO stays at 'fork' by design (the import flow is
  // deliberately decoupled from onboarding_state), so it needs its own
  // framing once real students exist — this used to read as "never
  // started" forever even after a real import, which is the Stage-7 gap
  // this fixes. See onboarding/actions.ts's continueFromImport.
  if (step === "fork") {
    if (fork === "import" && hasStudents) {
      return {
        heading: "Finish setting up your school",
        body: "You've imported your students — create a class and enrol them to finish setup.",
        href: "/onboarding",
        cta: "Continue setup",
      };
    }
    return {
      heading: "Get your school set up",
      body: "A few quick questions to get your first class, students, and report card ready.",
      href: "/onboarding",
      cta: "Get started",
    };
  }

  const stepNumber = STEP_ORDER.indexOf(step as (typeof STEP_ORDER)[number]) + 1;
  return {
    heading: "Pick up where you left off",
    body: `Step ${stepNumber} of ${STEP_ORDER.length} — get your first class, students, and report card ready.`,
    href: "/onboarding",
    cta: "Continue setup",
  };
}

export default async function DashboardPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  // These counts are read through the caller's own RLS-scoped client — the
  // `.eq('school_id', ...)` filter below is a query-shape convenience
  // (indexed column, fewer rows to filter client-side), NOT what makes this
  // safe. RLS's `is_school_staff`/`is_school_member` policies are what
  // actually stop this from ever returning another school's rows, even if
  // this filter were removed or wrong.
  const [{ count: classCount }, { count: studentCount }, onboarding] = await Promise.all([
    supabase
      .from("classes")
      .select("id", { count: "exact", head: true })
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null),
    getOnboardingState(supabase, membership.schoolId, membership.userId),
  ]);

  const isEstablished = (classCount ?? 0) > 0 && (studentCount ?? 0) > 0;
  const hasStudents = (studentCount ?? 0) > 0;
  const card = resolveOnboardingCard(onboarding, isEstablished, hasStudents);

  return (
    <div className="flex max-w-2xl flex-col gap-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {membership.schoolName}
        </h1>
        <p className="mt-1 text-sm text-muted">
          Signed in as {membership.email} · <span className="capitalize">{membership.role}</span>
        </p>
      </div>

      {card && (
        <div className={CARD_STATIC}>
          <h2 className="text-sm font-medium text-foreground">{card.heading}</h2>
          <p className="mt-1 text-sm text-muted">{card.body}</p>
          <Link href={card.href} className={`${BUTTON_PRIMARY} mt-4 inline-flex`}>
            {card.cta}
          </Link>
        </div>
      )}
    </div>
  );
}
