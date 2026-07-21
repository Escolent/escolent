"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";

// INSERT into `students` (RLS policy "students: staff insert").
export async function addStudent(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can add students.");
  }

  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  if (!firstName || !lastName) {
    throw new Error("First and last name are required.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("students").insert({
    school_id: membership.schoolId,
    first_name: firstName,
    last_name: lastName,
    enrollment_status: "enrolled",
  });

  if (error) {
    throw new Error(`Could not add student: ${error.message}`);
  }

  revalidatePath("/students");
}

// INSERT into `enrolments` (RLS policy "enrolments: staff insert"). This is
// the row that binds student + class + school together with composite FKs
// (see 20260718120000_initial_schema.sql's file header) — it's what gives
// the report page a real subject to generate against.
export async function enrolStudent(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can enrol students.");
  }

  const studentId = String(formData.get("student_id") ?? "");
  const classId = String(formData.get("class_id") ?? "");
  if (!studentId || !classId) {
    throw new Error("Pick both a student and a class.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("enrolments").insert({
    school_id: membership.schoolId,
    student_id: studentId,
    class_id: classId,
  });

  if (error) {
    throw new Error(`Could not enrol student: ${error.message}`);
  }

  revalidatePath("/students");
}
