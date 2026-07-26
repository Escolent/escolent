import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY } from "@/lib/styles";
import { createClass } from "./actions";

interface ClassRow {
  id: string;
  name: string;
  subject: string | null;
}

export default async function ClassesPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  const { data: classes } = await supabase
    .from("classes")
    .select("id, name, subject")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .returns<ClassRow[]>();

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Classes</h1>
        <p className="mt-1 text-sm text-muted">
          A class is what a report card is written against — e.g. &ldquo;8A Mathematics&rdquo;.
        </p>
      </div>

      {isStaffRole(membership.role) && (
        <Card className="flex flex-col gap-3">
          <form action={createClass} className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-foreground">Add a class</h2>
            <Field label="Class name" name="name" required placeholder="8A Mathematics" />
            <Field label="Subject" name="subject" placeholder="Mathematics" />
            <SubmitButton className={`${BUTTON_PRIMARY} self-start`} pendingLabel="Adding…">
              Add class
            </SubmitButton>
          </form>
        </Card>
      )}

      <List>
        {(classes ?? []).map((c) => (
          <ListRow key={c.id}>
            <span className="text-sm font-medium text-foreground">{c.name}</span>
            {c.subject && <span className="text-sm text-muted">{c.subject}</span>}
          </ListRow>
        ))}
        {(classes ?? []).length === 0 && <ListRowEmpty>No classes yet.</ListRowEmpty>}
      </List>
    </div>
  );
}
