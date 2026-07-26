import type { StudentTargetField } from "./confidence";
import type { GuardianTargetField } from "./guardian-fields";

/** Plain-English labels for the `students` target fields — shared by the
 * mapping screen (column dropdowns) and the review screen (per-row edit
 * form), so the same field is never named two different ways. */
export const FIELD_LABELS: Record<StudentTargetField, string> = {
  external_id: "External ID",
  source_system: "Source system",
  first_name: "First name",
  last_name: "Last name",
  preferred_name: "Preferred name",
  dob: "Date of birth",
  gender: "Gender",
  enrollment_status: "Enrollment status",
  admission_date: "Admission date",
};

/** Guardian counterpart of FIELD_LABELS. */
export const GUARDIAN_FIELD_LABELS: Record<GuardianTargetField, string> = {
  external_id: "External ID",
  source_system: "Source system",
  first_name: "First name",
  last_name: "Last name",
  email: "Email",
  phone: "Phone",
  student_external_id: "Student's external ID",
  relationship: "Relationship",
  is_primary: "Primary contact",
};

export const FLAG_CATEGORY_LABELS: Record<string, string> = {
  missing_required: "Missing required field",
  whitespace: "Extra whitespace (auto-fixed)",
  name_casing: "Unusual name casing",
  leaked_note: "Note leaked into the name field",
  impossible_dob: "Implausible date of birth",
  admission_date_issue: "Admission date doesn't line up",
  possible_duplicate: "Possible duplicate student",
  placeholder_value: "Placeholder instead of a real value (auto-fixed)",
  missing_contact: "No email or phone on file",
  possible_duplicate_guardian: "Possible duplicate guardian",
  unresolved_student: "Student not found",
  ambiguous_student: "Student ID matches more than one student",
};
