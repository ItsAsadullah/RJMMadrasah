"use client";

import {
  ATTENDANCE_LEGEND,
  BN_DIGITS,
  BN_WEEKDAY_SHORT,
  chunkStudents,
  countWorkingDays,
  statusMark,
  summarizeStudentMonth,
  type AttendanceLookup,
  type AttendanceStatus,
  type MonthDay,
} from "@/lib/attendanceSheet";

export type AttendanceSheetStudent = {
  id: string;
  name_bn?: string | null;
  roll_number?: string | number | null;
  roll_no?: string | number | null;
};

export type AttendanceMonthSheetProps = {
  /** Branch display info; address is printed under the madrasa name. */
  branch?: { name?: string | null; address?: string | null } | null;
  classInfo?: { name?: string | null; department?: string | null } | null;
  students: AttendanceSheetStudent[];
  /** studentId -> ISO date -> status */
  attendance: AttendanceLookup;
  days: MonthDay[];
  /** ISO date -> holiday reason (red columns) */
  holidays: Map<string, string>;
  /** e.g. "জানুয়ারি ২০২৭" */
  monthLabel: string;
  academicYear?: string | number | null;
  classTeacher?: string;
  /** Square madrasa logo shown beside the name. */
  logoUrl?: string;
  madrasaName?: string;
};

const STUDENTS_PER_PAGE = 24;

const cellBorder = "0.4pt solid #374151";

function markColor(status: AttendanceStatus | undefined): string {
  switch (status) {
    case "present":
      return "#166534";
    case "absent":
      return "#dc2626";
    case "late":
      return "#ea580c";
    case "leave":
      return "#7c3aed";
    default:
      return "#111827";
  }
}

/**
 * Printable A4-landscape monthly attendance sheet (হাজিরা খাতা).
 * Rendered inside a `hidden print:block` wrapper by the caller; print CSS
 * (page size / visibility whitelist) lives on the attendance page, following
 * the tabulation-sheet pattern in exams/[id]/page.tsx.
 */
export default function AttendanceMonthSheet({
  branch,
  classInfo,
  students,
  attendance,
  days,
  holidays,
  monthLabel,
  academicYear,
  classTeacher,
  logoUrl,
  madrasaName = "রহিমা জান্নাত মহিলা মাদ্রাসা",
}: AttendanceMonthSheetProps) {
  const chunks = chunkStudents(students, STUDENTS_PER_PAGE);
  const workingDayCount = countWorkingDays(days, holidays);

  // Column widths (% of printable width): serial + name + dates + total.
  const serialWidth = 3.4;
  const nameWidth = 14;
  const totalWidth = 5.6;
  const dateWidth = days.length ? (100 - serialWidth - nameWidth - totalWidth) / days.length : 0;

  // Holiday-reason row: tall enough for the longest reason written vertically.
  const longestReason = Math.max(0, ...[...holidays.values()].map((r) => r.length));
  const reasonRowHeightMm = Math.min(30, Math.max(15, longestReason * 1.05));

  const classLabel = [classInfo?.name, classInfo?.department].filter(Boolean).join(" — ");

  return (
    <div
      className="font-[Kalpurush]"
      style={{
        fontFamily: "'Kalpurush', sans-serif",
        color: "#111827",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    >
      {chunks.map((chunk, pageIndex) => {
        const isLastPage = pageIndex === chunks.length - 1;
        const serialOffset = pageIndex * STUDENTS_PER_PAGE;
        return (
          <div
            key={pageIndex}
            style={{ pageBreakAfter: isLastPage ? "auto" : "always", breakAfter: isLastPage ? "auto" : "page" }}
          >
            {/* ── Header ─────────────────────────────────────────────── */}
            <div style={{ textAlign: "center" }}>
              <img
                src="/images/bismillah.svg"
                alt="বিসমিল্লাহির রাহমানির রাহিম"
                style={{ height: "6mm", margin: "0 auto", objectFit: "contain" }}
              />
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "3mm",
                  marginTop: "1mm",
                }}
              >
                  <img
                  src={logoUrl || "/images/logo.png"}
                  alt="মাদ্রাসার লোগো"
                  style={{ height: "13mm", width: "13mm", objectFit: "contain" }}
                />
                <div style={{ textAlign: "left" }}>
                  <div style={{ fontSize: "20pt", fontWeight: 800, lineHeight: 1.15 }}>{madrasaName}</div>
                  <div style={{ fontSize: "10.5pt", fontWeight: 600, color: "#374151", lineHeight: 1.2 }}>
                    {branch?.address || branch?.name || ""}
                  </div>
                </div>
              </div>
              <div
                style={{
                  display: "inline-block",
                  marginTop: "1.5mm",
                  padding: "0.4mm 8mm",
                  border: "1.2pt solid #166534",
                  borderRadius: "2mm",
                  background: "#f0fdf4",
                  fontSize: "14pt",
                  fontWeight: 800,
                  color: "#14532d",
                  lineHeight: 1.25,
                }}
              >
                হাজিরা খাতা
              </div>
            </div>

            {/* ── শ্রেণি / শ্রেণি শিক্ষক / শিক্ষাবর্ষ ─────────────────────── */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "4mm",
                margin: "2mm 0 1.5mm",
                fontSize: "10.5pt",
                fontWeight: 700,
              }}
            >
              <span>শ্রেণি: {classLabel || "—"}</span>
              <span>মাস: {monthLabel}</span>
              <span>
                শ্রেণি শিক্ষক:{" "}
                {classTeacher?.trim() ? (
                  classTeacher.trim()
                ) : (
                  <span style={{ display: "inline-block", width: "38mm", borderBottom: "0.6pt dotted #374151" }}>
                    &nbsp;
                  </span>
                )}
              </span>
              <span>শিক্ষাবর্ষ: {academicYear ? BN_DIGITS(academicYear) : "—"}</span>
              {chunks.length > 1 && (
                <span style={{ fontWeight: 600, color: "#4b5563" }}>
                  পৃষ্ঠা: {BN_DIGITS(pageIndex + 1)}/{BN_DIGITS(chunks.length)}
                </span>
              )}
            </div>

            {/* ── Table ──────────────────────────────────────────────── */}
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                tableLayout: "fixed",
                border: "0.8pt solid #111827",
                textAlign: "center",
              }}
            >
              <colgroup>
                <col style={{ width: `${serialWidth}%` }} />
                <col style={{ width: `${nameWidth}%` }} />
                {days.map((d) => (
                  <col key={d.iso} style={{ width: `${dateWidth}%` }} />
                ))}
                <col style={{ width: `${totalWidth}%` }} />
              </colgroup>
              <thead>
                <tr style={{ background: "#dcfce7" }}>
                  <th rowSpan={2} style={{ border: cellBorder, fontSize: "8.5pt", padding: "0.6mm 0" }}>
                    ক্রমিক নং
                  </th>
                  <th rowSpan={2} style={{ border: cellBorder, fontSize: "9.5pt", padding: "0.6mm 0" }}>
                    নাম
                  </th>
                  {days.map((d) => {
                    const holiday = holidays.has(d.iso);
                    return (
                      <th
                        key={d.iso}
                        title={holidays.get(d.iso) || undefined}
                        style={{
                          border: cellBorder,
                          padding: "0.5mm 0",
                          lineHeight: 1.1,
                          background: holiday ? "#fee2e2" : undefined,
                          color: holiday ? "#b91c1c" : undefined,
                        }}
                      >
                        <div style={{ fontSize: "9pt", fontWeight: 800 }}>{BN_DIGITS(d.day)}</div>
                        <div style={{ fontSize: "6.5pt", fontWeight: 600 }}>{BN_WEEKDAY_SHORT[d.weekday]}</div>
                      </th>
                    );
                  })}
                  <th rowSpan={2} style={{ border: cellBorder, fontSize: "8.5pt", padding: "0.6mm 0.5mm", lineHeight: 1.15 }}>
                    মোট অনুপস্থিতি
                  </th>
                </tr>
                {/* Holiday reason, written vertically inside its date column */}
                <tr>
                  {days.map((d) => {
                    const reason = holidays.get(d.iso);
                    return (
                      <th
                        key={d.iso}
                        style={{
                          border: cellBorder,
                          height: `${reasonRowHeightMm}mm`,
                          padding: 0,
                          verticalAlign: "middle",
                          background: reason ? "#fee2e2" : "#f9fafb",
                        }}
                      >
                        {reason ? (
                          <span
                            style={{
                              writingMode: "vertical-rl",
                              display: "inline-block",
                              maxHeight: `${reasonRowHeightMm - 1}mm`,
                              overflow: "hidden",
                              whiteSpace: "nowrap",
                              fontSize: "7.5pt",
                              fontWeight: 700,
                              lineHeight: 1,
                              color: "#b91c1c",
                            }}
                          >
                            {reason}
                          </span>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {chunk.length === 0 && (
                  <tr>
                    <td
                      colSpan={days.length + 3}
                      style={{ border: cellBorder, padding: "4mm 0", fontSize: "10pt", color: "#6b7280" }}
                    >
                      এই শ্রেণিতে কোনো শিক্ষার্থী পাওয়া যায়নি।
                    </td>
                  </tr>
                )}
                {chunk.map((student, index) => {
                  const byDate = attendance[student.id] || {};
                  const summary = summarizeStudentMonth(byDate);
                  const roll = student.roll_number ?? student.roll_no;
                  return (
                    <tr key={student.id} style={{ height: "4.6mm" }}>
                      <td style={{ border: cellBorder, fontSize: "8.5pt", fontWeight: 700, padding: 0 }}>
                        {BN_DIGITS(serialOffset + index + 1)}
                      </td>
                      <td
                        style={{
                          border: cellBorder,
                          fontSize: "9pt",
                          fontWeight: 600,
                          textAlign: "left",
                          padding: "0 1mm",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {student.name_bn || "—"}
                        {roll !== null && roll !== undefined && String(roll).trim() !== "" && (
                          <span style={{ fontSize: "7pt", color: "#6b7280", fontWeight: 500 }}>
                            {" "}
                            (রোল: {BN_DIGITS(roll)})
                          </span>
                        )}
                      </td>
                      {days.map((d) => {
                        const status = byDate[d.iso];
                        const holiday = holidays.has(d.iso);
                        return (
                          <td
                            key={d.iso}
                            style={{
                              border: cellBorder,
                              padding: 0,
                              fontSize: status === "leave" ? "7pt" : "8.5pt",
                              fontWeight: 800,
                              lineHeight: 1,
                              color: markColor(status),
                              background: holiday ? "#fef2f2" : undefined,
                            }}
                          >
                            {statusMark(status)}
                          </td>
                        );
                      })}
                      <td
                        style={{
                          border: cellBorder,
                          fontSize: "9.5pt",
                          fontWeight: 800,
                          padding: 0,
                          color: summary.totalAbsent > 0 ? "#b91c1c" : "#111827",
                          background: "#fffbeb",
                        }}
                      >
                        {BN_DIGITS(summary.totalAbsent)}
                      </td>
                    </tr>
                  );
                })}
                {/* প্রতিদিন শিক্ষিকার স্বাক্ষর */}
                <tr style={{ height: "11mm" }}>
                  <td
                    colSpan={2}
                    style={{
                      border: cellBorder,
                      fontSize: "8.5pt",
                      fontWeight: 700,
                      padding: "0 1mm",
                      background: "#f0fdf4",
                      lineHeight: 1.2,
                    }}
                  >
                    প্রতিদিন শিক্ষিকার স্বাক্ষর
                  </td>
                  {days.map((d) => (
                    <td
                      key={d.iso}
                      title={holidays.get(d.iso) || undefined}
                      style={{
                        border: cellBorder,
                        padding: 0,
                        background: holidays.has(d.iso) ? "#fee2e2" : undefined,
                      }}
                    />
                  ))}
                  <td style={{ border: cellBorder, background: "#f0fdf4" }} />
                </tr>
              </tbody>
            </table>

            {/* ── Footer ─────────────────────────────────────────────── */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-end",
                gap: "6mm",
                marginTop: "2mm",
                fontSize: "9.5pt",
              }}
            >
              <div style={{ lineHeight: 1.5 }}>
                <div style={{ fontWeight: 800 }}>
                  মোট কর্মদিবস: {BN_DIGITS(workingDayCount)} দিন
                  <span style={{ fontWeight: 600, color: "#4b5563" }}>
                    {" "}
                    (মোট {BN_DIGITS(days.length)} দিনের মধ্যে ছুটি {BN_DIGITS(days.length - workingDayCount)} দিন)
                  </span>
                </div>
                <div style={{ fontSize: "8.5pt", color: "#374151" }}>
                  {ATTENDANCE_LEGEND.map((item) => `${item.mark} = ${item.label}`).join("   ·   ")}
                </div>
              </div>
              {isLastPage && (
                <div style={{ display: "flex", gap: "14mm", textAlign: "center", fontWeight: 700 }}>
                  <div>
                    <div style={{ width: "42mm", borderTop: "0.6pt solid #111827", marginBottom: "1mm" }} />
                    শ্রেণি শিক্ষকের স্বাক্ষর
                  </div>
                  <div>
                    <div style={{ width: "42mm", borderTop: "0.6pt solid #111827", marginBottom: "1mm" }} />
                    মুহতামিমের স্বাক্ষর
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
