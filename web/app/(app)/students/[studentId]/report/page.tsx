import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_DESTRUCTIVE, BUTTON_PRIMARY, BUTTON_SECONDARY, BUTTON_SUCCESS, CARD_STATIC } from "@/lib/styles";
import { approveDraft, editDraftBody, generateReport, rejectDraft } from "./actions";

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface ClassOption {
  id: string;
  name: string;
  subject: string | null;
}

interface EnrolmentRow {
  id: string;
  class_id: string;
  end_date: string | null;
  classes: ClassOption | null;
}

interface AiContentRow {
  id: string;
  body: { text: string } | null;
  edited_body: { text: string } | null;
  status: "draft" | "approved" | "published" | "rejected";
  approved_by: string | null;
  approved_at: string | null;
  ai_generation_id: string | null;
}

interface AiGenerationRow {
  cost_usd: number | null;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number | null;
}

function statusBadgeClass(status: AiContentRow["status"]): string {
  const base = "rounded-full px-3 py-1 text-xs font-medium capitalize";
  switch (status) {
    case "draft":
      return `${base} bg-surface-raised text-muted`;
    case "approved":
      return `${base} bg-success/10 text-success`;
    case "published":
      return `${base} bg-primary/10 text-primary`;
    case "rejected":
      return `${base} bg-danger/10 text-danger`;
  }
}

// design/DESIGN-SYSTEM.md §2.3/§6.4 — a left-edge accent strip, encoding
// state by colour AND pattern, so state reads without the text badge. The
// CSS classes already exist in globals.css (added with the shell pass, never
// used until now).
function stateAccentClass(status: AiContentRow["status"]): string {
  return `state-accent-${status}`;
}

// ApprovalMark reuses the dashboard's StepBadge "done" treatment on purpose —
// the same small filled circle-check means the same thing everywhere in the
// product: a human signed off on this.
function ApprovalMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success text-xs font-medium text-white"
    >
      ✓
    </span>
  );
}

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ classId?: string; flash?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { studentId } = await params;
  const { classId: requestedClassId, flash } = await searchParams;

  const supabase = await createClient();

  const { data: student } = await supabase
    .from("students")
    .select("id, first_name, last_name")
    .eq("id", studentId)
    .maybeSingle<StudentRow>();

  if (!student) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">
          That student wasn&apos;t found (or isn&apos;t in your school).{" "}
          <Link href="/students" className="text-accent underline">
            Back to students
          </Link>
        </p>
      </div>
    );
  }

  const { data: enrolments } = await supabase
    .from("enrolments")
    .select("id, class_id, end_date, classes(id, name, subject)")
    .eq("student_id", studentId)
    .is("deleted_at", null)
    .is("end_date", null)
    .returns<EnrolmentRow[]>();

  const activeEnrolments = enrolments ?? [];
  const studentName = `${student.first_name} ${student.last_name}`;

  if (activeEnrolments.length === 0) {
    return (
      <div className="max-w-2xl">
        <Link href="/students" className="text-sm text-accent underline">
          &larr; Back to students
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{studentName}</h1>
        <p className="mt-3 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning">
          {studentName} isn&apos;t enrolled in a class yet — a report comment needs a real
          subject to be written against.{" "}
          <Link href="/students" className="underline">
            Enrol them in a class
          </Link>{" "}
          first.
        </p>
      </div>
    );
  }

  const selectedClassId = activeEnrolments.some((e) => e.class_id === requestedClassId)
    ? (requestedClassId as string)
    : activeEnrolments[0].class_id;
  const selectedEnrolment = activeEnrolments.find((e) => e.class_id === selectedClassId)!;
  const subject = selectedEnrolment.classes?.subject || selectedEnrolment.classes?.name || "General";

  const { data: draft } = await supabase
    .from("ai_content")
    .select("id, body, edited_body, status, approved_by, approved_at, ai_generation_id")
    .eq("school_id", membership.schoolId)
    .eq("content_type", "report_card.comment")
    .eq("subject_student_id", studentId)
    .eq("class_id", selectedClassId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<AiContentRow>();

  let generation: AiGenerationRow | null = null;
  if (draft?.ai_generation_id) {
    const { data } = await supabase
      .from("ai_generations")
      .select("cost_usd, model, input_tokens, output_tokens, latency_ms")
      .eq("id", draft.ai_generation_id)
      .maybeSingle<AiGenerationRow>();
    generation = data;
  }

  // Real approval attribution (design/DESIGN-SYSTEM.md §7.2) — "by you" is
  // free; anyone else is looked up by name via the staff roster (RLS: any
  // staff member can read the whole roster), never left as "another staff
  // member" when a real name is available.
  let approverName: string | null = null;
  if (draft?.approved_by) {
    if (draft.approved_by === membership.userId) {
      approverName = "you";
    } else {
      const { data: approverStaff } = await supabase
        .from("staff")
        .select("first_name, last_name")
        .eq("school_id", membership.schoolId)
        .eq("user_id", draft.approved_by)
        .maybeSingle<{ first_name: string; last_name: string }>();
      approverName = approverStaff ? `${approverStaff.first_name} ${approverStaff.last_name}` : "a colleague";
    }
  }

  const canWrite = isStaffRole(membership.role);
  const displayBody = draft?.edited_body?.text ?? draft?.body?.text ?? "";
  const isEdited = Boolean(draft?.edited_body?.text) && draft?.edited_body?.text !== draft?.body?.text;

  // A human decision (approve/reject/publish) gets a one-time colour pulse
  // (§5.3) — only right after the specific action that caused it, driven by
  // a query param the actions set on redirect, never on an ordinary reload.
  const flashColorVar =
    flash === draft?.status
      ? flash === "rejected"
        ? "var(--danger)"
        : flash === "published"
          ? "var(--primary)"
          : "var(--success)"
      : null;

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <Link href="/students" className="text-sm text-accent underline">
          &larr; Back to students
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">
          {studentName} — report comment
        </h1>
      </div>

      <div className="flex flex-wrap gap-2">
        {activeEnrolments.map((e) => {
          const label = e.classes?.subject || e.classes?.name || "Untitled class";
          const active = e.class_id === selectedClassId;
          return (
            <Link
              key={e.id}
              href={`/students/${studentId}/report?classId=${e.class_id}`}
              className={
                active
                  ? "rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
                  : "rounded-full border border-border px-3 py-1 text-xs text-muted hover:bg-surface-raised"
              }
            >
              {label}
            </Link>
          );
        })}
      </div>

      {canWrite ? (
        <form action={generateReport} className={cn(CARD_STATIC, "flex flex-col gap-3")}>
          <input type="hidden" name="student_id" value={studentId} />
          <input type="hidden" name="class_id" value={selectedClassId} />
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Teacher notes for {subject}
            <textarea
              name="teacher_notes"
              rows={4}
              required
              placeholder="What actually happened this term — strengths, effort, one area to work on…"
              className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
            />
          </label>
          <p className="text-xs text-subtle">
            The AI writes only from these notes — it does not invent grades, incidents, or
            achievements. Nothing reaches a parent until a human approves the exact text below.
          </p>
          <button type="submit" className={cn(BUTTON_PRIMARY, "self-start")}>
            Generate comment
          </button>
        </form>
      ) : (
        <p className="text-sm text-muted">Only staff can generate report comments.</p>
      )}

      {draft && (
        <div
          className={cn(CARD_STATIC, "relative flex flex-col gap-4 animate-fade-in", {
            "animate-state-flash": Boolean(flashColorVar),
          })}
          style={flashColorVar ? ({ "--flash": flashColorVar } as React.CSSProperties) : undefined}
        >
          <div
            className={cn("absolute inset-y-0 left-0 w-1 rounded-l-2xl", stateAccentClass(draft.status))}
            aria-hidden="true"
          />

          <div className="flex items-center justify-between gap-3">
            <span className={statusBadgeClass(draft.status)}>{draft.status}</span>
            {generation && (
              <span className="text-right font-mono text-xs text-subtle">
                {generation.model} · {generation.input_tokens ?? 0}+{generation.output_tokens ?? 0}{" "}
                tokens · {generation.latency_ms ?? 0}ms ·{" "}
                <strong className="text-foreground">${(generation.cost_usd ?? 0).toFixed(6)}</strong>
              </span>
            )}
          </div>

          {approverName && (
            <div className="flex items-center gap-2 text-sm text-foreground">
              <ApprovalMark />
              <span>
                Approved by {approverName}
                {draft.approved_at ? ` on ${new Date(draft.approved_at).toLocaleString()}` : ""}.
              </span>
            </div>
          )}

          <p className="whitespace-pre-wrap rounded-md bg-surface-raised p-3 text-sm text-foreground">
            {displayBody}
          </p>

          {isEdited && (
            <p className="text-xs text-subtle">✏️ Edited — this is not the AI&apos;s original wording.</p>
          )}

          {canWrite && (draft.status === "draft" || draft.status === "approved") && (
            <>
              <p className="text-xs text-subtle">
                This is the exact text a human is approving.{" "}
                {draft.status === "approved"
                  ? "Editing it now will move it back to draft — it needs approving again, on this new text, before it can ever reach a parent."
                  : "Editing it keeps it as a draft."}
              </p>
              <form action={editDraftBody} className="flex flex-col gap-2">
                <input type="hidden" name="student_id" value={studentId} />
                <input type="hidden" name="content_id" value={draft.id} />
                <textarea
                  name="edited_body"
                  rows={4}
                  defaultValue={displayBody}
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-ring"
                />
                <button type="submit" className={cn(BUTTON_SECONDARY, "self-start")}>
                  Save edit
                </button>
              </form>

              <div className="flex gap-2">
                {draft.status === "draft" && (
                  <form action={approveDraft}>
                    <input type="hidden" name="student_id" value={studentId} />
                    <input type="hidden" name="class_id" value={selectedClassId} />
                    <input type="hidden" name="content_id" value={draft.id} />
                    <input type="hidden" name="expected_body" value={displayBody} />
                    <button type="submit" className={BUTTON_SUCCESS}>
                      Approve
                    </button>
                  </form>
                )}
                <form action={rejectDraft}>
                  <input type="hidden" name="student_id" value={studentId} />
                  <input type="hidden" name="class_id" value={selectedClassId} />
                  <input type="hidden" name="content_id" value={draft.id} />
                  <button type="submit" className={BUTTON_DESTRUCTIVE}>
                    Reject
                  </button>
                </form>
              </div>
            </>
          )}

          {draft.status === "rejected" && (
            <p className="text-xs text-subtle">
              Rejected — generate a new comment above if you&apos;d like to try again.
            </p>
          )}
        </div>
      )}

      <p className="text-xs text-subtle">
        Approving here is the terminal step for this MVP — sending an approved comment on to a
        parent (the parent portal) is a later phase, not built yet.
      </p>
    </div>
  );
}
