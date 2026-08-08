import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/session";
import { requireUnderstandingEngineAccess } from "@/lib/billing/tier";
import { UnderstandingEngineUpgradeWall } from "@/components/billing/understanding-engine-upgrade-wall";
import { CARD_STATIC } from "@/lib/styles";

// T-23/T-24 — the tier gate wired end to end. This route exists specifically
// to prove requireUnderstandingEngineAccess() + UE-09 work together for a
// real request, not as a general Understanding Engine landing page: R6 has
// no other routes yet (TASKS.md Slice 0 hasn't started — no
// submission_text/work_kind columns, no ai.run('understanding_engine', ...)
// task). When UE-01 (the grading-view suggestion panel) is eventually built,
// its own route should call the SAME requireUnderstandingEngineAccess() this
// page calls, rather than duplicating the check — this page is the reference
// implementation of that call, not a screen meant to stay in this exact shape
// forever.
//
// Deliberately not linked from the sidebar nav yet (sidebar-nav.tsx) — a nav
// entry pointing at a feature that has no suggestions to show would be a
// false affordance for every real school using this app today, regardless of
// tier. The route existing and being directly reachable is what T-24 asked
// for; advertising it to every signed-in user is a separate, later decision
// that belongs with the rest of Understanding Engine's actual launch.
export default async function UnderstandingEnginePage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  const access = await requireUnderstandingEngineAccess(supabase, membership.schoolId);

  if (!access.allowed) {
    return <UnderstandingEngineUpgradeWall />;
  }

  // Entitled, but R6 itself isn't built yet — an honest "not built yet"
  // state (NFR-REL-01's four-states discipline applied to a feature with no
  // real content at all), never a route that pretends to be functional.
  return (
    <div className="mx-auto max-w-2xl py-8">
      <div className={CARD_STATIC}>
        <h1 className="text-sm font-medium text-foreground">Understanding Engine</h1>
        <p className="mt-1 text-sm text-muted">
          Your school&apos;s subscription includes Understanding Engine, but it hasn&apos;t been built yet — check
          back once it ships.
        </p>
      </div>
    </div>
  );
}
