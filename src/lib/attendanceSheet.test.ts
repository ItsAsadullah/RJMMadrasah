import { SEED_2027, type CalEvent } from "./academicCalendar";
import {
  buildAttendanceLookup,
  buildMonthDays,
  chunkStudents,
  countWorkingDays,
  formatMonthParam,
  holidayMap,
  monthLabelBn,
  parseMonthParam,
  statusMark,
  summarizeStudentMonth,
} from "./attendanceSheet";

describe("buildMonthDays", () => {
  it("builds 31 days for January 2027 starting on a Friday", () => {
    const days = buildMonthDays(2027, 1);
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ iso: "2027-01-01", day: 1, weekday: 5, isFriday: true });
    expect(days[30].iso).toBe("2027-01-31");
  });

  it("builds 28 days for February 2027 and 29 for leap February 2028", () => {
    expect(buildMonthDays(2027, 2)).toHaveLength(28);
    const leap = buildMonthDays(2028, 2);
    expect(leap).toHaveLength(29);
    expect(leap[28].iso).toBe("2028-02-29");
  });

  it("builds 30 days for April", () => {
    expect(buildMonthDays(2027, 4)).toHaveLength(30);
  });
});

describe("month param + label helpers", () => {
  it("parses and formats YYYY-MM", () => {
    expect(parseMonthParam("2027-01")).toEqual({ year: 2027, month: 1 });
    expect(parseMonthParam("2027-13")).toBeNull();
    expect(parseMonthParam("january")).toBeNull();
    expect(parseMonthParam(null)).toBeNull();
    expect(formatMonthParam(2027, 1)).toBe("2027-01");
  });

  it("labels months in Bangla with Bangla digits", () => {
    expect(monthLabelBn(2027, 1)).toBe("জানুয়ারি ২০২৭");
    expect(monthLabelBn(2027, 12)).toBe("ডিসেম্বর ২০২৭");
  });
});

describe("holidayMap", () => {
  it("marks every Friday of January 2027 as সাপ্তাহিক ছুটি", () => {
    const days = buildMonthDays(2027, 1);
    const holidays = holidayMap([], days);
    expect([...holidays.keys()]).toEqual([
      "2027-01-01",
      "2027-01-08",
      "2027-01-15",
      "2027-01-22",
      "2027-01-29",
    ]);
    expect(holidays.get("2027-01-08")).toBe("সাপ্তাহিক ছুটি");
    expect(countWorkingDays(days, holidays)).toBe(26);
  });

  it("applies SEED_2027 calendar holidays and skips year-long pseudo-rows", () => {
    const days = buildMonthDays(2027, 1);
    const holidays = holidayMap(SEED_2027, days);
    // শবে বরাত + মাসিক ছুটি range, on top of the 5 Fridays.
    expect(holidays.get("2027-01-24")).toBe("শবে বরাত (সম্ভাব্য)");
    expect(holidays.get("2027-01-28")).toBe("মাসিক ছুটি");
    // 2027-01-29 is both Friday and মাসিক ছুটি: calendar title first.
    expect(holidays.get("2027-01-29")).toBe("মাসিক ছুটি (সাপ্তাহিক ছুটি)");
    // The year-long Friday pseudo-row must not paint ordinary days red,
    // and the Saturday weekly-exam row is not a holiday at all.
    expect(holidays.has("2027-01-02")).toBe(false);
    expect(holidays.has("2027-01-04")).toBe(false);
    expect(countWorkingDays(days, holidays)).toBe(24);
  });

  it("expands a multi-day holiday range only inside the month", () => {
    const days = buildMonthDays(2027, 3);
    const holidays = holidayMap(SEED_2027, days);
    // ঈদুল ফিতরের ছুটি 2027-03-07 .. 2027-03-17
    expect(holidays.get("2027-03-07")).toBeTruthy();
    expect(holidays.get("2027-03-17")).toBeTruthy();
    expect(holidays.has("2027-03-18")).toBe(false);
    expect(holidays.get("2027-03-26")).toBe("স্বাধীনতা ও জাতীয় দিবস (সাপ্তাহিক ছুটি)"); // 26 Mar 2027 is a Friday
  });

  it("ignores exam/activity categories and other branches' holidays", () => {
    const events: CalEvent[] = [
      { year: 2027, title: "সাময়িক পরীক্ষা", category: "পরীক্ষা", start_date: "2027-01-04", end_date: "2027-01-06" },
      { year: 2027, title: "শুধু অন্য শাখা", category: "ছুটি", start_date: "2027-01-05", end_date: "2027-01-05", branch: "চাঁন্দুয়ালী বাজার শাখা" },
      { year: 2027, title: "সবার ছুটি", category: "সরকারি ছুটি", start_date: "2027-01-06", end_date: "2027-01-06", branch: "" },
    ];
    const holidays = holidayMap(events, buildMonthDays(2027, 1), "হলিধানী বাজার শাখা");
    expect(holidays.has("2027-01-04")).toBe(false);
    expect(holidays.has("2027-01-05")).toBe(false);
    expect(holidays.get("2027-01-06")).toBe("সবার ছুটি");
  });

  it("combines two calendar holidays on the same day", () => {
    const events: CalEvent[] = [
      { year: 2027, title: "ছুটি ক", category: "ছুটি", start_date: "2027-01-04", end_date: "2027-01-04" },
      { year: 2027, title: "ছুটি খ", category: "মাসিক ছুটি", start_date: "2027-01-04", end_date: "2027-01-04" },
    ];
    const holidays = holidayMap(events, buildMonthDays(2027, 1));
    expect(holidays.get("2027-01-04")).toBe("ছুটি ক + ছুটি খ");
  });
});

describe("summarizeStudentMonth", () => {
  it("counts each status; totalAbsent excludes leave", () => {
    const summary = summarizeStudentMonth({
      "2027-01-02": "present",
      "2027-01-03": "present",
      "2027-01-04": "absent",
      "2027-01-05": "absent",
      "2027-01-06": "late",
      "2027-01-07": "leave",
    });
    expect(summary).toEqual({ present: 2, absent: 2, late: 1, leave: 1, totalAbsent: 2 });
  });

  it("handles empty/undefined input", () => {
    expect(summarizeStudentMonth(undefined).totalAbsent).toBe(0);
    expect(summarizeStudentMonth({}).present).toBe(0);
  });
});

describe("lookup, marks and chunking", () => {
  it("builds a student/date lookup from rows", () => {
    const lookup = buildAttendanceLookup([
      { student_id: "s1", date: "2027-01-02", status: "present" },
      { student_id: "s1", date: "2027-01-03", status: "absent" },
      { student_id: "s2", date: "2027-01-02", status: "leave" },
    ]);
    expect(lookup.s1["2027-01-03"]).toBe("absent");
    expect(lookup.s2["2027-01-02"]).toBe("leave");
  });

  it("maps statuses to sheet symbols", () => {
    expect(statusMark("present")).toBe("✓");
    expect(statusMark("absent")).toBe("✕");
    expect(statusMark("late")).toBe("L");
    expect(statusMark("leave")).toBe("ছু");
    expect(statusMark(undefined)).toBe("");
  });

  it("chunks students per print page", () => {
    const students = Array.from({ length: 60 }, (_, i) => i);
    const chunks = chunkStudents(students, 28);
    expect(chunks.map((c) => c.length)).toEqual([28, 28, 4]);
    expect(chunkStudents([], 28)).toEqual([[]]);
  });
});
