import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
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
        <form
          action={createClass}
          className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
        >
          <h2 className="text-sm font-medium text-foreground">Add a class</h2>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Class name
            <input
              name="name"
              required
              placeholder="8A Mathematics"
              className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Subject
            <input
              name="subject"
              placeholder="Mathematics"
              className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
            />
          </label>
          <button
            type="submit"
            className="self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            Add class
          </button>
        </form>
      )}

      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {(classes ?? []).map((c) => (
          <li key={c.id} className="px-4 py-3 text-sm">
            <span className="font-medium text-foreground">{c.name}</span>
            {c.subject && <span className="ml-2 text-muted">{c.subject}</span>}
          </li>
        ))}
        {(classes ?? []).length === 0 && (
          <li className="px-4 py-3 text-sm text-muted">No classes yet.</li>
        )}
      </ul>
    </div>
  );
}
