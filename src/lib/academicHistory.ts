import { getClassOrder } from "@/lib/classOrder";
import {
  attachSecondaryEnrollments,
  departmentsMatch,
  isHifzDepartment,
  normalizeAcademicText,
} from "@/lib/secondaryEnrollment";

export const ACADEMIC_HISTORY_SECTION_KEY = "system_academic_history";

export type AcademicHistoryEntry = {
  student_uuid: string;
  student_id: string;
  branch_id: number;
  academic_year: number;
  class_name: string;
  department: string | null;
  roll_no: string | null;
  roll_number: string | null;
  promoted_to_year?: number | null;
  promoted_to_class?: string | null;
  promoted_to_department?: string | null;
  promoted_to_roll?: string | null;
  promoted_at?: string | null;
};

type AcademicHistoryStore = {
  by_student_year?: Record<string, AcademicHistoryEntry>;
};

function isNooraniDept(department?: string | null): boolean {
  if (!department || isHifzDepartment(department)) return false;
  const norm = normalizeAcademicText(department).toLowerCase();
  return (
    norm.includes("নূরানী") ||
    norm.includes("নুরানী") ||
    norm.includes("মক্তব") ||
    norm.includes("noorani") ||
    norm.includes("maktab")
  );
}

/**
 * Inverse Noorani progression used ONLY as a read-time fallback for students
 * promoted before `system_academic_history` tracking was enabled.
 */
function getPreviousNooraniOrder(className: string): number | null {
  const order = getClassOrder(normalizeAcademicText(className));
  switch (order) {
    case 2: // প্রথম → শিশু
      return 0;
    case 3: // দ্বিতীয় → প্রথম
      return 2;
    case 4: // তৃতীয় → দ্বিতীয়
      return 3;
    case 5: // চতুর্থ → তৃতীয়
      return 4;
    case 6: // পঞ্চম → চতুর্থ
      return 5;
    default:
      return null;
  }
}

async function fetchLatestHistoryStore(supabaseClient: any): Promise<{
  store: AcademicHistoryStore;
  existingIds: number[];
}> {
  try {
    const { data, error } = await supabaseClient
      .from("home_sections")
      .select("id, section_key, additional_data")
      .like("section_key", `${ACADEMIC_HISTORY_SECTION_KEY}%`)
      .order("id", { ascending: false });

    if (error || !Array.isArray(data) || data.length === 0) {
      return { store: { by_student_year: {} }, existingIds: [] };
    }

    const latest = data[0];
    const store: AcademicHistoryStore =
      latest?.additional_data && typeof latest.additional_data === "object"
        ? latest.additional_data
        : { by_student_year: {} };

    return {
      store: { by_student_year: { ...(store.by_student_year || {}) } },
      existingIds: data.map((r: any) => r.id).filter(Boolean),
    };
  } catch {
    return { store: { by_student_year: {} }, existingIds: [] };
  }
}

/**
 * Persists year-wise academic enrollment snapshots into `home_sections`
 * using the zero-loss insert-first pattern (never calls `.update()` on `home_sections`).
 */
export async function recordAcademicHistorySnapshots(
  supabaseClient: any,
  entries: AcademicHistoryEntry[]
): Promise<void> {
  if (!entries.length) return;

  try {
    const { store, existingIds } = await fetchLatestHistoryStore(supabaseClient);
    const nextMap: Record<string, AcademicHistoryEntry> = {
      ...(store.by_student_year || {}),
    };

    for (const entry of entries) {
      if (!entry.student_uuid || !entry.academic_year) continue;
      const key = `${entry.student_uuid}::${entry.academic_year}`;
      nextMap[key] = entry;
    }

    const uniqueKey = `${ACADEMIC_HISTORY_SECTION_KEY}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const { error: insertErr } = await supabaseClient.from("home_sections").insert([
      {
        section_key: uniqueKey,
        title: "System Academic History",
        subtitle: "",
        content: "",
        image_url: "",
        additional_data: { by_student_year: nextMap },
        is_active: false,
      },
    ]);

    if (insertErr) {
      console.error("Failed to record academic history snapshot:", insertErr);
      return;
    }

    // Best-effort cleanup of older snapshot rows
    if (existingIds.length > 0) {
      try {
        await supabaseClient.from("home_sections").delete().in("id", existingIds);
      } catch {
        // Non-fatal: readers always pick highest `id`
      }
    }
  } catch (err) {
    console.error("Error recording academic history:", err);
  }
}

/**
 * Fetches all students who belong to a specific `(branchId, year)`:
 *  1) Students currently in `academic_year === year`
 *  2) Students promoted to a later year who have a historical record in `system_academic_history`
 *  3) Students referenced in `promotion_logs` with `from_class_id` in `(branchId, year)`
 *  4) Legacy pre-tracking fallback for students already promoted directly before snapshots existed
 *     (strictly gated by admission-year prefix on `student_id`, e.g. `26*` for `2026`).
 *
 * Historical students keep their `year` class/department/roll for display, and include
 * `is_historical_record: true` plus `promoted_to_*` metadata for UI badges.
 */
export async function fetchStudentsForBranchYear(
  supabaseClient: any,
  branchId: number,
  year: number,
  options?: { activeOnly?: boolean }
): Promise<any[]> {
  const activeOnly = options?.activeOnly ?? false;

  let studentsQuery = supabaseClient
    .from("students")
    .select("*")
    .eq("branch_id", branchId)
    .gte("academic_year", year);

  if (activeOnly) {
    studentsQuery = studentsQuery.eq("status", "active");
  }

  const [studentsRes, classesRes, historyRes] = await Promise.all([
    studentsQuery.order("name_bn", { ascending: true }),
    supabaseClient
      .from("academic_classes")
      .select("id, name, department, academic_year, branch_id")
      .eq("branch_id", branchId)
      .eq("academic_year", year),
    fetchLatestHistoryStore(supabaseClient),
  ]);

  const rawStudents: any[] = studentsRes.data || [];
  const yearClasses: any[] = classesRes.data || [];
  const historyMap = historyRes.store.by_student_year || {};
  const yearClassById = new Map<string, any>(yearClasses.map((c) => [c.id, c]));
  const yearClassIds = yearClasses.map((c) => c.id);

  // Best-effort lookup of promotion_logs pointing from this year's classes
  const logByStudentId = new Map<
    string,
    {
      fromClass: any;
      old_roll: string | null;
      new_roll: string | null;
      academic_year: number | null;
      to_class_name?: string | null;
    }
  >();

  if (yearClassIds.length > 0 && rawStudents.some((s) => Number(s.academic_year) > year)) {
    try {
      const { data: logs } = await supabaseClient
        .from("promotion_logs")
        .select(
          "academic_year, from_class_id, to_class_id, data, to_class:academic_classes!to_class_id(name)"
        )
        .in("from_class_id", yearClassIds)
        .order("created_at", { ascending: false });

      if (Array.isArray(logs)) {
        for (const log of logs) {
          const fromClass = yearClassById.get(log.from_class_id);
          if (!fromClass) continue;
          const entries =
            typeof log.data === "string"
              ? (() => {
                  try {
                    return JSON.parse(log.data);
                  } catch {
                    return [];
                  }
                })()
              : Array.isArray(log.data)
              ? log.data
              : [];

          for (const item of entries) {
            const sid = String(item?.id || "");
            if (sid && !logByStudentId.has(sid)) {
              logByStudentId.set(sid, {
                fromClass,
                old_roll: item?.old_roll ?? null,
                new_roll: item?.new_roll !== undefined ? String(item.new_roll) : null,
                academic_year: log.academic_year ?? year + 1,
                to_class_name: log.to_class?.name ?? null,
              });
            }
          }
        }
      }
    } catch {
      // Ignore if promotion_logs read is unavailable
    }
  }

  const yearPrefix = String(year).slice(-2);
  const resolved: any[] = [];
  const includedIds = new Set<string>();

  for (const s of rawStudents) {
    const currentYear = Number(s.academic_year);

    if (currentYear === year) {
      includedIds.add(s.id);
      resolved.push({
        ...s,
        is_historical_record: false,
      });
      continue;
    }

    if (currentYear <= year) continue;

    // 1) Explicit snapshot in system_academic_history
    const histKey = `${s.id}::${year}`;
    const hist = historyMap[histKey];
    if (hist) {
      includedIds.add(s.id);
      resolved.push({
        ...s,
        academic_year: year,
        class_name: hist.class_name,
        department: hist.department ?? s.department,
        roll_no: hist.roll_no,
        roll_number: hist.roll_number ?? hist.roll_no,
        is_historical_record: true,
        promoted_to_year: hist.promoted_to_year ?? currentYear,
        promoted_to_class: hist.promoted_to_class ?? s.class_name,
        promoted_to_department: hist.promoted_to_department ?? s.department,
        promoted_to_roll: hist.promoted_to_roll ?? (s.roll_number || s.roll_no || null),
      });
      continue;
    }

    // 2) Match from promotion_logs
    const logMatch = logByStudentId.get(String(s.student_id || ""));
    if (logMatch) {
      includedIds.add(s.id);
      resolved.push({
        ...s,
        academic_year: year,
        class_name: logMatch.fromClass.name,
        department: logMatch.fromClass.department ?? s.department,
        roll_no: logMatch.old_roll,
        roll_number: logMatch.old_roll,
        is_historical_record: true,
        promoted_to_year: logMatch.academic_year ?? currentYear,
        promoted_to_class: logMatch.to_class_name ?? s.class_name,
        promoted_to_department: s.department,
        promoted_to_roll: logMatch.new_roll ?? (s.roll_number || s.roll_no || null),
      });
      continue;
    }

    // 3) Legacy pre-tracking fallback for students promoted before history snapshots existed
    const admittedThisYear = String(s.student_id || "").startsWith(yearPrefix);
    if (admittedThisYear && currentYear === year + 1) {
      if (isHifzDepartment(s.department)) {
        const matchedHifz = yearClasses.find(
          (c) =>
            isHifzDepartment(c.department) &&
            normalizeAcademicText(c.name) === normalizeAcademicText(s.class_name)
        );
        if (matchedHifz) {
          includedIds.add(s.id);
          resolved.push({
            ...s,
            academic_year: year,
            class_name: matchedHifz.name,
            department: matchedHifz.department ?? s.department,
            is_historical_record: true,
            promoted_to_year: currentYear,
            promoted_to_class: s.class_name,
            promoted_to_department: s.department,
            promoted_to_roll: s.roll_number || s.roll_no || null,
          });
        }
      } else if (isNooraniDept(s.department)) {
        const prevOrder = getPreviousNooraniOrder(s.class_name);
        if (prevOrder !== null) {
          const matchedPrev = yearClasses.find(
            (c) =>
              isNooraniDept(c.department) &&
              getClassOrder(normalizeAcademicText(c.name)) === prevOrder
          );
          if (matchedPrev) {
            includedIds.add(s.id);
            resolved.push({
              ...s,
              academic_year: year,
              class_name: matchedPrev.name,
              department: matchedPrev.department ?? s.department,
              roll_no: null,
              roll_number: null,
              is_historical_record: true,
              promoted_to_year: currentYear,
              promoted_to_class: s.class_name,
              promoted_to_department: s.department,
              promoted_to_roll: s.roll_number || s.roll_no || null,
            });
          }
        }
      }
    }
  }

  return attachSecondaryEnrollments(supabaseClient, resolved);
}

/**
 * Lightweight count helper for branch academic year overview cards.
 */
export async function fetchBranchYearStudentCounts(
  supabaseClient: any,
  branchId: number,
  years: number[]
): Promise<Record<number, number>> {
  const counts: Record<number, number> = {};
  await Promise.all(
    years.map(async (year) => {
      const list = await fetchStudentsForBranchYear(supabaseClient, branchId, year, {
        activeOnly: true,
      });
      counts[year] = list.length;
    })
  );
  return counts;
}
