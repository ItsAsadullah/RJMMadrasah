import { BN_DIGITS, type CalEvent } from "./academicCalendar";

export { BN_DIGITS };

export type AttendanceStatus = "present" | "absent" | "late" | "leave";

/** studentId -> ISO date (YYYY-MM-DD) -> status */
export type AttendanceLookup = Record<string, Record<string, AttendanceStatus>>;

export type MonthDay = {
  /** YYYY-MM-DD */
  iso: string;
  /** Day of month, 1-31 */
  day: number;
  /** JS weekday: 0 = Sunday ... 5 = Friday, 6 = Saturday */
  weekday: number;
  isFriday: boolean;
};

export type StudentMonthSummary = {
  present: number;
  absent: number;
  late: number;
  leave: number;
  /**
   * মোট অনুপস্থিতি — absent marks only.
   * Approved leave (ছুটি) is counted separately in `leave` and is NOT
   * included here; the sheet legend states this explicitly.
   */
  totalAbsent: number;
};

export const BN_MONTH_NAMES = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
] as const;

/** Indexed by JS weekday (0 = Sunday). */
export const BN_WEEKDAY_NAMES = [
  "রবিবার",
  "সোমবার",
  "মঙ্গলবার",
  "বুধবার",
  "বৃহস্পতিবার",
  "শুক্রবার",
  "শনিবার",
] as const;

/** Short weekday labels that fit a narrow date column (0 = Sunday). */
export const BN_WEEKDAY_SHORT = ["রবি", "সোম", "মঙ্গ", "বুধ", "বৃহ", "শুক্র", "শনি"] as const;

export const FRIDAY_HOLIDAY_TITLE = "সাপ্তাহিক ছুটি";

const pad2 = (n: number) => String(n).padStart(2, "0");

export function monthNameBn(month: number): string {
  return BN_MONTH_NAMES[month - 1] ?? "";
}

/** e.g. monthLabelBn(2027, 1) === "জানুয়ারি ২০২৭" */
export function monthLabelBn(year: number, month: number): string {
  return `${monthNameBn(month)} ${BN_DIGITS(year)}`;
}

/** Parse a "YYYY-MM" month-picker value. Returns null when invalid. */
export function parseMonthParam(
  value: string | null | undefined
): { year: number; month: number } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

export function formatMonthParam(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

/**
 * Every day of a Gregorian month (month is 1-12), computed in UTC so the
 * result never depends on the viewer's timezone.
 */
export function buildMonthDays(year: number, month: number): MonthDay[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days: MonthDay[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    days.push({
      iso: `${year}-${pad2(month)}-${pad2(day)}`,
      day,
      weekday,
      isFriday: weekday === 5,
    });
  }
  return days;
}

export function isHolidayCategory(category: string | null | undefined): boolean {
  return !!category && category.includes("ছুটি");
}

function branchMatches(eventBranch: string | undefined, branchName?: string): boolean {
  const wanted = (branchName || "").trim();
  const actual = (eventBranch || "").trim();
  if (!actual) return true; // empty branch on the event = all branches
  if (!wanted) return true; // caller did not scope to a branch
  return actual === wanted || actual.includes(wanted) || wanted.includes(actual);
}

/**
 * Map of ISO date -> holiday reason for the given month days.
 *
 * - Every Friday is সাপ্তাহিক ছুটি.
 * - Academic-calendar events whose category contains ছুটি
 *   (ছুটি / সরকারি ছুটি / মাসিক ছুটি) are expanded over their date range.
 * - Ranges longer than 60 days are skipped: the calendar stores year-long
 *   pseudo-rows (e.g. "অনাবাসিক সাপ্তাহিক ছুটি" 2027-01-01..2027-12-31 for
 *   Fridays, weekly exams on Saturdays) which must not paint every day red.
 * - A calendar holiday falling on a Friday keeps the calendar title first
 *   and appends the Friday reason; multiple calendar holidays on one day
 *   are joined with " + ".
 * - Events with a non-empty `branch` only apply to that branch.
 */
export function holidayMap(
  events: CalEvent[] | null | undefined,
  days: MonthDay[],
  branchName?: string
): Map<string, string> {
  const holidays = new Map<string, string>();
  const inMonth = new Set(days.map((d) => d.iso));

  for (const day of days) {
    if (day.isFriday) holidays.set(day.iso, FRIDAY_HOLIDAY_TITLE);
  }

  for (const event of events || []) {
    if (!isHolidayCategory(event.category)) continue;
    if (!branchMatches(event.branch, branchName)) continue;
    if (!event.start_date || !event.end_date) continue;

    const start = new Date(`${event.start_date}T00:00:00Z`);
    const end = new Date(`${event.end_date}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) continue;
    const spanDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    if (spanDays > 60) continue; // year-long pseudo-row, see docstring

    const title = (event.title || "").trim();
    if (!title) continue;

    for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
      const iso = new Date(t).toISOString().slice(0, 10);
      if (!inMonth.has(iso)) continue;
      const existing = holidays.get(iso);
      if (!existing) {
        holidays.set(iso, title);
      } else if (existing === FRIDAY_HOLIDAY_TITLE) {
        holidays.set(iso, title === FRIDAY_HOLIDAY_TITLE ? title : `${title} (${FRIDAY_HOLIDAY_TITLE})`);
      } else if (!existing.split(" + ").includes(title)) {
        holidays.set(iso, `${existing} + ${title}`);
      }
    }
  }

  return holidays;
}

/** মোট কর্মদিবস: month days that are not holidays. */
export function countWorkingDays(days: MonthDay[], holidays: Map<string, string>): number {
  return days.filter((d) => !holidays.has(d.iso)).length;
}

export const workingDays = countWorkingDays;

/** Build studentId -> date -> status lookup from attendance table rows. */
export function buildAttendanceLookup(
  rows: { student_id: string; date: string; status: string }[] | null | undefined
): AttendanceLookup {
  const lookup: AttendanceLookup = {};
  for (const row of rows || []) {
    if (!row?.student_id || !row?.date || !row?.status) continue;
    if (!lookup[row.student_id]) lookup[row.student_id] = {};
    lookup[row.student_id][row.date] = row.status as AttendanceStatus;
  }
  return lookup;
}

/**
 * Count one student's marks for the month. Every recorded mark counts,
 * including any (unusual) mark recorded on a holiday.
 * totalAbsent = absent only; leave stays separate.
 */
export function summarizeStudentMonth(
  byDate: Record<string, AttendanceStatus> | null | undefined
): StudentMonthSummary {
  const summary: StudentMonthSummary = {
    present: 0,
    absent: 0,
    late: 0,
    leave: 0,
    totalAbsent: 0,
  };
  for (const status of Object.values(byDate || {})) {
    if (status === "present") summary.present++;
    else if (status === "absent") summary.absent++;
    else if (status === "late") summary.late++;
    else if (status === "leave") summary.leave++;
  }
  summary.totalAbsent = summary.absent;
  return summary;
}

export const summarizeAttendance = summarizeStudentMonth;

/** Symbol printed in a sheet cell for a status (legend explains each). */
export function statusMark(status: AttendanceStatus | undefined): string {
  switch (status) {
    case "present":
      return "✓";
    case "absent":
      return "✕";
    case "late":
      return "L";
    case "leave":
      return "ছু";
    default:
      return "";
  }
}

export const ATTENDANCE_LEGEND: { mark: string; label: string }[] = [
  { mark: "✓", label: "উপস্থিত" },
  { mark: "✕", label: "অনুপস্থিত" },
  { mark: "L", label: "দেরি" },
  { mark: "ছু", label: "ছুটি (মোট অনুপস্থিতিতে ধরা হয়নি)" },
];

/** Split students into print pages, repeating the sheet header per page. */
export function chunkStudents<T>(students: T[], perPage = 28): T[][] {
  if (!students.length) return [[]];
  const chunks: T[][] = [];
  for (let i = 0; i < students.length; i += perPage) {
    chunks.push(students.slice(i, i + perPage));
  }
  return chunks;
}
