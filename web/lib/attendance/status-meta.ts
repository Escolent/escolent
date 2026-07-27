// Shared display metadata for the four attendance statuses — used by
// Screen 3's history grid and Screen 4's "days not present" list, so the
// letter/colour/label vocabulary is defined in exactly one place. Status is
// never colour-only anywhere it's used (design spec §5/§10): every cell
// carries the letter AND the label alongside the colour.
import type { AttendanceStatus } from "./register";

export interface AttendanceStatusMeta {
  label: string;
  letter: string;
  textClass: string;
  bgClass: string;
}

export const ATTENDANCE_STATUS_META: Record<AttendanceStatus, AttendanceStatusMeta> = {
  present: { label: "Present", letter: "P", textClass: "text-success", bgClass: "bg-success/10" },
  late: { label: "Late", letter: "L", textClass: "text-warning", bgClass: "bg-warning/10" },
  absent: { label: "Absent", letter: "A", textClass: "text-danger", bgClass: "bg-danger/10" },
  excused: { label: "Excused", letter: "E", textClass: "text-foreground", bgClass: "bg-surface-raised" },
};
