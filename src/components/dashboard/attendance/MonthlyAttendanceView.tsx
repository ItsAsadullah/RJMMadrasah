"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarRange, Loader2, Printer } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SEED_2027, type CalEvent } from "@/lib/academicCalendar";
import { fetchStudentsForBranchYear } from "@/lib/academicHistory";
import { filterAndResolveStudentsForClass } from "@/lib/secondaryEnrollment";
import { getBranchAddress } from "@/lib/branchUtils";
import { triggerPrint } from "@/lib/printDocument";
import {
  ATTENDANCE_LEGEND,
  BN_DIGITS,
  BN_WEEKDAY_SHORT,
  buildAttendanceLookup,
  buildMonthDays,
  countWorkingDays,
  holidayMap,
  monthLabelBn,
  parseMonthParam,
  statusMark,
  summarizeStudentMonth,
  type AttendanceLookup,
} from "@/lib/attendanceSheet";
import AttendanceMonthSheet, { type AttendanceSheetStudent } from "./AttendanceMonthSheet";

type Props = {
  branchId: string;
  classId: string;
  /** "YYYY-MM" */
  month: string;
  onMonthChange: (month: string) => void;
  /** Jump to the daily marking view for a date. */
  onSelectDate: (isoDate: string) => void;
};

const PAGE_SIZE = 1000; // PostgREST row cap; monthly attendance is paginated with .range()

export default function MonthlyAttendanceView({
  branchId,
  classId,
  month,
  onMonthChange,
  onSelectDate,
}: Props) {
  const parsed = parseMonthParam(month);
  const year = parsed?.year ?? new Date().getFullYear();
  const monthNumber = parsed?.month ?? new Date().getMonth() + 1;

  const [loading, setLoading] = useState(true);
  const [classInfo, setClassInfo] = useState<any>(null);
  const [branchInfo, setBranchInfo] = useState<any>(null);
  const [students, setStudents] = useState<AttendanceSheetStudent[]>([]);
  const [attendance, setAttendance] = useState<AttendanceLookup>({});
  const [calendarEvents, setCalendarEvents] = useState<CalEvent[]>([]);
  const [usedSeedCalendar, setUsedSeedCalendar] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);
  const [classTeacher, setClassTeacher] = useState("");

  const days = useMemo(() => buildMonthDays(year, monthNumber), [year, monthNumber]);
  const monthLabel = monthLabelBn(year, monthNumber);
  const holidays = useMemo(
    () => holidayMap(calendarEvents, days, branchInfo?.name),
    [calendarEvents, days, branchInfo?.name]
  );
  const workingDayCount = countWorkingDays(days, holidays);

  useEffect(() => {
    let cancelled = false;

    async function fetchMonthData() {
      setLoading(true);
      const monthStart = days[0].iso;
      const monthEnd = days[days.length - 1].iso;
      const branchIdNumber = parseInt(branchId, 10);

      const [{ data: cls }, { data: branch }, { data: branding }] = await Promise.all([
        supabase
          .from("academic_classes")
          .select("name, department, academic_year, branch_id")
          .eq("id", classId)
          .single(),
        supabase.from("branches").select("*").eq("id", branchIdNumber).single(),
        supabase.from("branding_settings").select("logo_url, long_logo_url").eq("id", 1).single(),
      ]);
      if (cancelled) return;
      if (cls) setClassInfo(cls);
      if (branch) setBranchInfo(branch);
      // Square logo sits beside the madrasa name on the sheet; the long logo
      // already contains the name, so it is only a fallback.
      setLogoUrl(branding?.logo_url || undefined);

      // Students: same resolution as the class page (primary + secondary
      // enrolments + promoted-history), active only like daily marking.
      let resolvedStudents: AttendanceSheetStudent[] = [];
      if (cls) {
        try {
          const allStudents = await fetchStudentsForBranchYear(
            supabase,
            branchIdNumber,
            Number(cls.academic_year),
            { activeOnly: true }
          );
          resolvedStudents = filterAndResolveStudentsForClass(allStudents, cls);
        } catch {
          resolvedStudents = [];
        }
        if (resolvedStudents.length === 0) {
          // Fallback mirroring the daily page query (plus roll_number).
          const { data: stuData } = await supabase
            .from("students")
            .select("id, student_id, name_bn, roll_no, roll_number, photo_url")
            .eq("branch_id", branchIdNumber)
            .eq("class_name", cls.name)
            .eq("academic_year", cls.academic_year)
            .eq("status", "active");
          resolvedStudents = stuData || [];
        }
        resolvedStudents = [...resolvedStudents].sort((a, b) => {
          const rollA = parseInt(String(a.roll_number ?? a.roll_no ?? ""), 10);
          const rollB = parseInt(String(b.roll_number ?? b.roll_no ?? ""), 10);
          return (Number.isNaN(rollA) ? 9999 : rollA) - (Number.isNaN(rollB) ? 9999 : rollB);
        });
      }
      if (cancelled) return;
      setStudents(resolvedStudents);

      // Monthly attendance, paginated past the 1000-row cap.
      const attendanceRows: { student_id: string; date: string; status: string }[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("attendance")
          .select("student_id, date, status")
          .eq("class_id", classId)
          .eq("branch_id", branchIdNumber)
          .gte("date", monthStart)
          .lte("date", monthEnd)
          .order("date", { ascending: true })
          .order("student_id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1);
        if (error || !data || data.length === 0) break;
        attendanceRows.push(...data);
        if (data.length < PAGE_SIZE) break;
      }
      if (cancelled) return;
      setAttendance(buildAttendanceLookup(attendanceRows));

      // Academic-calendar holidays overlapping this month. The table may be
      // empty/unmigrated; for 2027 fall back to the built-in seed list
      // (same behaviour as the public academic-calendar page).
      const { data: events, error: calendarError } = await supabase
        .from("academic_calendar_events")
        .select("*")
        .lte("start_date", monthEnd)
        .gte("end_date", monthStart)
        .order("start_date", { ascending: true });
      if (cancelled) return;
      if (!calendarError && events && events.length > 0) {
        setCalendarEvents(events as CalEvent[]);
        setUsedSeedCalendar(false);
      } else if (year === 2027) {
        setCalendarEvents(SEED_2027);
        setUsedSeedCalendar(true);
      } else {
        setCalendarEvents([]);
        setUsedSeedCalendar(false);
      }

      setLoading(false);
    }

    fetchMonthData();
    return () => {
      cancelled = true;
    };
    // days is derived from year/monthNumber
  }, [branchId, classId, year, monthNumber]);

  const branchForSheet = {
    name: branchInfo?.name,
    address: getBranchAddress(branchId, branchInfo),
  };

  return (
    <div className="space-y-4">
      {/* ── Monthly toolbar ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4 shadow-sm">
        <label className="flex flex-col gap-1 text-sm font-medium text-gray-600">
          মাস নির্বাচন করুন
          <input
            type="month"
            value={month}
            onChange={(event) => {
              if (parseMonthParam(event.target.value)) onMonthChange(event.target.value);
            }}
            className="h-10 cursor-pointer rounded-lg border bg-gray-50 px-3 font-medium outline-none focus:bg-white focus:ring-2 focus:ring-green-500"
          />
        </label>
        <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm font-medium text-gray-600 sm:max-w-xs">
          শ্রেণি শিক্ষকের নাম
          <Input
            value={classTeacher}
            onChange={(event) => setClassTeacher(event.target.value)}
            placeholder="শিটে ছাপা হবে (খালি রাখলে ফাঁকা লাইন থাকবে)"
            className="h-10"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <span className="rounded bg-green-50 px-2 py-1 text-green-700">
            মোট কর্মদিবস: {BN_DIGITS(workingDayCount)} দিন
          </span>
          <span className="rounded bg-red-50 px-2 py-1 text-red-600">
            ছুটি: {BN_DIGITS(days.length - workingDayCount)} দিন
          </span>
          <span className="rounded bg-gray-100 px-2 py-1 text-gray-600">
            শিক্ষার্থী: {BN_DIGITS(students.length)} জন
          </span>
        </div>
        <Button
          onClick={() =>
            triggerPrint(`হাজিরা খাতা - ${classInfo?.name || ""} - ${monthLabel}`)
          }
          disabled={loading}
          className="ml-auto h-10 bg-green-600 font-bold shadow-md hover:bg-green-700"
        >
          <Printer className="mr-2 h-4 w-4" /> প্রিন্ট / A4 ডাউনলোড
        </Button>
      </div>

      {usedSeedCalendar && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          একাডেমিক ক্যালেন্ডারের ডেটাবেসে এই মাসের ছুটির তথ্য পাওয়া যায়নি, তাই ২০২৭ সালের ডিফল্ট
          ছুটির তালিকা ব্যবহার করা হয়েছে। শুক্রবারের সাপ্তাহিক ছুটি সবসময় লাল দেখানো হয়।
        </div>
      )}

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
        <span className="flex items-center gap-1 font-medium text-gray-600">
          <CalendarRange className="h-4 w-4" /> {monthLabel} — তারিখের ঘরে ক্লিক করলে ঐ দিনের
          দৈনিক হাজিরায় যাওয়া যাবে।
        </span>
        {ATTENDANCE_LEGEND.map((item) => (
          <span key={item.mark}>
            <span className="font-bold">{item.mark}</span> = {item.label}
          </span>
        ))}
      </p>

      {/* ── Screen monthly grid ─────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
        {loading ? (
          <div className="p-20 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-green-600" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-sm">
              <thead>
                <tr className="bg-gray-50">
                  <th className="sticky left-0 z-10 w-12 border bg-gray-50 px-1 py-2">ক্রমিক</th>
                  <th className="sticky left-12 z-10 min-w-44 border bg-gray-50 px-2 py-2 text-left">
                    নাম
                  </th>
                  {days.map((d) => {
                    const reason = holidays.get(d.iso);
                    return (
                      <th
                        key={d.iso}
                        className={cn(
                          "min-w-9 border px-0.5 py-1",
                          reason ? "bg-red-100 text-red-700" : ""
                        )}
                      >
                        <button
                          type="button"
                          title={reason ? `${reason} — দৈনিক হাজিরা দেখুন` : "দৈনিক হাজিরা দেখুন"}
                          onClick={() => onSelectDate(d.iso)}
                          className="w-full cursor-pointer rounded px-0.5 py-0.5 leading-tight hover:bg-green-100 hover:text-green-800"
                        >
                          <span className="block font-bold">{BN_DIGITS(d.day)}</span>
                          <span className="block text-[10px] font-medium">
                            {BN_WEEKDAY_SHORT[d.weekday]}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                  <th className="min-w-16 border bg-amber-50 px-1 py-2">মোট অনুপস্থিতি</th>
                  <th className="min-w-14 border bg-green-50 px-1 py-2">উপস্থিত</th>
                  <th className="min-w-12 border bg-purple-50 px-1 py-2">ছুটি</th>
                </tr>
                {/* Holiday reasons, vertical like the printed sheet */}
                <tr>
                  <th className="sticky left-0 z-10 border bg-white" colSpan={2} />
                  {days.map((d) => {
                    const reason = holidays.get(d.iso);
                    return (
                      <th
                        key={d.iso}
                        title={reason || undefined}
                        className={cn("h-24 border px-0 py-1 align-middle", reason ? "bg-red-50" : "bg-gray-50/50")}
                      >
                        {reason && (
                          <span
                            className="inline-block max-h-24 overflow-hidden text-[11px] font-bold whitespace-nowrap text-red-600"
                            style={{ writingMode: "vertical-rl" }}
                          >
                            {reason}
                          </span>
                        )}
                      </th>
                    );
                  })}
                  <th className="border bg-white" colSpan={3} />
                </tr>
              </thead>
              <tbody>
                {students.length === 0 && (
                  <tr>
                    <td colSpan={days.length + 5} className="border px-2 py-10 text-gray-400">
                      এই শ্রেণিতে কোনো শিক্ষার্থী পাওয়া যায়নি।
                    </td>
                  </tr>
                )}
                {students.map((student, index) => {
                  const byDate = attendance[student.id] || {};
                  const summary = summarizeStudentMonth(byDate);
                  const roll = student.roll_number ?? student.roll_no;
                  return (
                    <tr key={student.id} className="hover:bg-gray-50">
                      <td className="sticky left-0 z-10 border bg-white px-1 py-1.5 font-bold text-gray-600">
                        {BN_DIGITS(index + 1)}
                      </td>
                      <td className="sticky left-12 z-10 border bg-white px-2 py-1.5 text-left font-medium whitespace-nowrap text-gray-800">
                        {student.name_bn || "—"}
                        {roll !== null && roll !== undefined && String(roll).trim() !== "" && (
                          <span className="ml-1 text-xs text-gray-400">(রোল: {BN_DIGITS(roll)})</span>
                        )}
                      </td>
                      {days.map((d) => {
                        const status = byDate[d.iso];
                        return (
                          <td
                            key={d.iso}
                            className={cn(
                              "border px-0.5 py-1.5 font-bold",
                              holidays.has(d.iso) ? "bg-red-50" : "",
                              status === "present" && "text-green-700",
                              status === "absent" && "text-red-600",
                              status === "late" && "text-orange-600",
                              status === "leave" && "text-purple-600 text-xs"
                            )}
                          >
                            {statusMark(status)}
                          </td>
                        );
                      })}
                      <td
                        className={cn(
                          "border bg-amber-50 px-1 py-1.5 font-bold",
                          summary.totalAbsent > 0 ? "text-red-700" : "text-gray-700"
                        )}
                      >
                        {BN_DIGITS(summary.totalAbsent)}
                      </td>
                      <td className="border bg-green-50 px-1 py-1.5 font-medium text-green-700">
                        {BN_DIGITS(summary.present)}
                      </td>
                      <td className="border bg-purple-50 px-1 py-1.5 font-medium text-purple-700">
                        {BN_DIGITS(summary.leave)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Printable A4 sheet (print only) ─────────────────────────── */}
      <div id="printable-attendance-area" className="hidden print:block">
        <AttendanceMonthSheet
          branch={branchForSheet}
          classInfo={classInfo}
          students={students}
          attendance={attendance}
          days={days}
          holidays={holidays}
          monthLabel={monthLabel}
          academicYear={classInfo?.academic_year}
          classTeacher={classTeacher}
          logoUrl={logoUrl}
        />
      </div>

      {/* Print CSS: same visibility-whitelist pattern as the tabulation
          sheet in exams/[id]/page.tsx (globals.css hides everything except
          #printable-area/#printable-document when printing). */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm !important;
          }
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            margin: 0;
            padding: 0;
          }
          body * {
            visibility: hidden;
          }
          #printable-attendance-area,
          #printable-attendance-area * {
            visibility: visible;
          }
          #printable-attendance-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            display: block !important;
            background: white;
          }
          aside,
          nav,
          header {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
