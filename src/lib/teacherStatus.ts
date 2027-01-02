export const TEACHER_STATUSES = [
  { value: "active", label: "সক্রিয়", className: "bg-green-100 text-green-700" },
  { value: "inactive", label: "নিষ্ক্রিয়", className: "bg-slate-100 text-slate-700" },
] as const;

export type TeacherStatus = (typeof TEACHER_STATUSES)[number]["value"];

// Reasons offered in the deactivate dialog dropdown.
export const TEACHER_INACTIVE_REASONS = [
  "পদত্যাগ করেছেন",
  "অবসর গ্রহণ",
  "বরখাস্ত",
  "দীর্ঘমেয়াদি ছুটি",
  "ব্যক্তিগত কারণ",
  "অন্যান্য",
] as const;

export type TeacherInactiveReason = (typeof TEACHER_INACTIVE_REASONS)[number];

/**
 * Resolve a teacher's status, falling back to "active".
 * Before supabase/migrations/20270103_teacher_status.sql is run the
 * status column does not exist, so rows arrive with status undefined —
 * those teachers must keep showing (and logging in) as active.
 * Only the explicit value "inactive" counts as inactive.
 */
export function getTeacherStatus(status?: string | null) {
  return status === "inactive" ? TEACHER_STATUSES[1] : TEACHER_STATUSES[0];
}

export function isInactiveTeacher(teacher: { status?: string | null }): boolean {
  return teacher.status === "inactive";
}
