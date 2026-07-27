// Gradebook Screen 5 — Terms (Settings). Admin-only, occasional (naming
// terms is a once-a-year action, not a daily one — design spec §1, which is
// why this lives under Settings rather than getting its own nav item).
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/lib/styles";
import { groupTermsByAcademicYear, toDateOnly, type Term } from "@/lib/gradebook/terms";
import { addTerm, editTerm } from "./actions";

export default async function TermsSettingsPage() {
  const membership = await getCurrentMembership();

  if (!isAdminRole(membership.role)) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">Only school admins can manage terms.</p>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: terms } = await supabase
    .from("terms")
    .select("id, name, starts_on, ends_on, sort_order")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .returns<Term[]>();

  const allTerms = terms ?? [];
  // "Current" is a same-day CONTAINMENT match only — resolveCurrentTerm's own
  // holiday-gap fallback (nearest term when today is in a gap) is meant for
  // screens that need to default to SOME term to render, not for labelling
  // a term "current" here when today genuinely isn't inside any of them.
  const today = toDateOnly(new Date());
  const todayContainingId = allTerms.find((t) => t.starts_on <= today && today <= t.ends_on)?.id;
  const groups = groupTermsByAcademicYear(allTerms);

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Terms</h1>
        <p className="mt-1 text-sm text-muted">
          Name and date your school&apos;s terms — marks and reports use these to know which period they belong to.
          The seeded dates below are editable placeholders, not official dates for any specific year.
        </p>
      </div>

      <Card className="flex flex-col gap-3">
        <form action={addTerm} className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-foreground">Add a term</h2>
          <Field label="Name" name="name" required placeholder="Term 1" />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Field label="Starts" name="starts_on" type="date" required className="flex-1" />
            <Field label="Ends" name="ends_on" type="date" required className="flex-1" />
          </div>
          <SubmitButton className={`${BUTTON_PRIMARY} self-start`} pendingLabel="Adding…">
            Add term
          </SubmitButton>
        </form>
      </Card>

      {groups.length === 0 && (
        <List>
          <ListRowEmpty>No terms set up yet. Add your school&apos;s terms above.</ListRowEmpty>
        </List>
      )}

      {groups.map((group) => (
        <div key={group.year} className="flex flex-col gap-3">
          <h2 className="text-xs font-medium uppercase tracking-wide text-subtle">{group.year}</h2>
          <List>
            {group.terms.map((t) => (
              <ListRow key={t.id} className="sm:flex-col sm:items-start sm:gap-2">
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    {t.name}
                    {t.id === todayContainingId && <Badge variant="success">Current</Badge>}
                  </span>
                  <span className="font-mono text-xs text-subtle">
                    {t.starts_on} &ndash; {t.ends_on}
                  </span>
                </div>
                <details className="w-full text-sm">
                  <summary className="cursor-pointer text-accent underline">Edit</summary>
                  <form action={editTerm} className="mt-2 flex flex-col gap-3">
                    <input type="hidden" name="term_id" value={t.id} />
                    <Field label="Name" name="name" required defaultValue={t.name} />
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Field label="Starts" name="starts_on" type="date" required defaultValue={t.starts_on} className="flex-1" />
                      <Field label="Ends" name="ends_on" type="date" required defaultValue={t.ends_on} className="flex-1" />
                    </div>
                    <SubmitButton className={`${BUTTON_SECONDARY} self-start`} pendingLabel="Saving…">
                      Save changes
                    </SubmitButton>
                  </form>
                </details>
              </ListRow>
            ))}
          </List>
        </div>
      ))}
    </div>
  );
}
