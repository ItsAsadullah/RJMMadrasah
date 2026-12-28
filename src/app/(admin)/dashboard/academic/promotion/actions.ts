'use server';

import { createAdminClient as createClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { getClassOrder } from "@/lib/classOrder";
import {
  departmentsMatch,
  isHifzDepartment,
  normalizeAcademicText,
  parseRollNumber,
} from "@/lib/secondaryEnrollment";
import {
  recordAcademicHistorySnapshots,
  type AcademicHistoryEntry,
} from "@/lib/academicHistory";
import {
  calculatePromotionLogic,
  findMatchingHifzTargetClass,
  findMatchingNooraniTargetClass,
  getNextNooraniClassName,
  isNooraniDepartment,
  NOORANI_TARGET_DEPARTMENT_DEFAULT,
  PromotionStudent,
  sortAcademicClassesByOrder,
} from "./utils";

function isMissingPromoteRpcError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "42883" ||
    (msg.includes("promote_students_atomic") &&
      (msg.includes("could not find") || msg.includes("does not exist")))
  );
}

export async function getBranches() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branches")
    .select("*")
    .eq("is_active", true)
    .order("name");
  if (error) throw error;
  return data;
}

export async function getClasses(branchId?: string, academicYear?: number) {
  const supabase = await createClient();
  let query = supabase.from("academic_classes").select("*").eq("is_active", true);
  if (branchId) {
    query = query.eq("branch_id", branchId);
  }
  if (academicYear) {
    query = query.eq("academic_year", academicYear);
  }
  const { data, error } = await query.order("name");
  if (error) throw error;
  return sortAcademicClassesByOrder(data || []);
}

export async function getExams(academicYear: number, branchId?: string) {
  const supabase = await createClient();
  let query = supabase.from("exams").select("*").eq("academic_year", academicYear);

  if (branchId) {
    query = query.eq("branch_id", branchId);
  }

  const { data, error } = await query.order("created_at", { ascending: false });

  if (error) throw error;
  return data;
}

export async function getPromotionList(
  classId: string,
  examId: string,
  passMarksPerSubject: number = 33,
  minGpa: number = 1.0
) {
  const supabase = await createClient();

  const { data: source, error: sourceError } = await supabase
    .from("academic_classes")
    .select("id, name, branch_id, department, academic_year")
    .eq("id", classId)
    .single();
  if (sourceError || !source) throw new Error("সোর্স শ্রেণি খুঁজে পাওয়া যায়নি");

  const sourceIsHifz = isHifzDepartment(source.department);

  const { data: exam, error: examError } = await supabase
    .from("exams")
    .select("id")
    .eq("id", examId)
    .eq("branch_id", source.branch_id)
    .eq("academic_year", source.academic_year)
    .single();
  if (examError || !exam) {
    throw new Error("নির্বাচিত পরীক্ষাটি এই শাখা ও শিক্ষাবর্ষের নয়");
  }

  const { data: allStudents, error: studentError } = await supabase
    .from("students")
    .select("id, student_id, name_en, name_bn, roll_no, roll_number, class_name, department")
    .eq("branch_id", source.branch_id)
    .eq("academic_year", source.academic_year)
    .eq("status", "active");
  if (studentError) throw studentError;

  const sourceNormName = normalizeAcademicText(source.name);
  const students = (allStudents || [])
    .filter(
      (s: any) =>
        (sourceIsHifz || !isHifzDepartment(s.department)) &&
        normalizeAcademicText(s.class_name) === sourceNormName &&
        departmentsMatch(s.department, source.department)
    )
    .map((s: any) => ({
      ...s,
      roll_no: s.roll_no || s.roll_number || "",
    }));

  if (!students.length) return [];

  const { data: subjects, error: subjectError } = await supabase
    .from("academic_subjects")
    .select("name")
    .eq("class_id", classId)
    .eq("is_active", true);
  if (subjectError) throw subjectError;
  if (!subjects?.length) {
    if (sourceIsHifz) {
      // Hifz classes often have no exam subjects; return students for year-only rollover
      return students.map((s: any) => ({
        id: s.id,
        student_id: s.student_id,
        name_en: s.name_en || s.name_bn || "Unknown",
        name_bn: s.name_bn || "",
        roll_no: s.roll_no || "",
        total_marks: 0,
        gpa: 0,
        status: "manual_passed" as const,
        failed_subjects: [],
        subject_marks: {},
        prev_class_name: source.name,
        is_manual: true,
        manual_reason: "হিফজ শিক্ষাবর্ষ প্রমোশন (একই শ্রেণি)",
        new_roll: parseRollNumber(s.roll_no) || undefined,
      }));
    }
    throw new Error("এই শ্রেণির কোনো সক্রিয় বিষয় পাওয়া যায়নি।");
  }

  const { data: marksData, error: marksError } = await supabase
    .from("exam_marks")
    .select(
      `
      student_id,
      marks_obtained,
      subject_id,
      academic_subjects!inner (name, full_marks, pass_marks, class_id)
    `
    )
    .eq("exam_id", examId)
    .eq("academic_subjects.class_id", classId);

  if (marksError) throw marksError;

  const marks =
    marksData?.map((m: any) => ({
      student_id: m.student_id,
      marks_obtained: m.marks_obtained,
      academic_subjects: Array.isArray(m.academic_subjects)
        ? m.academic_subjects[0]
        : m.academic_subjects,
    })) || [];

  void minGpa;
  return calculatePromotionLogic(
    students,
    marks,
    passMarksPerSubject,
    subjects.map((subject: any) => subject.name)
  );
}

/**
 * Direct server-side promotion fallback with snapshot rollback
 * when `public.promote_students_atomic` RPC is not yet installed in live DB.
 */
async function executePromotionDirect(
  supabase: any,
  params: {
    fromClassId: string;
    toClassId: string;
    examId: string | null;
    academicYear: number;
    totalStudents: number;
    students: PromotionStudent[];
    yearOnly?: boolean;
  }
): Promise<{ promotedCount: number; warning?: string }> {
  const {
    fromClassId,
    toClassId,
    examId,
    academicYear,
    totalStudents,
    students,
    yearOnly = false,
  } = params;

  const [{ data: fromClass, error: fromErr }, { data: toClass, error: toErr }] =
    await Promise.all([
      supabase
        .from("academic_classes")
        .select("id, name, branch_id, department, academic_year")
        .eq("id", fromClassId)
        .single(),
      supabase
        .from("academic_classes")
        .select("id, name, branch_id, department, academic_year")
        .eq("id", toClassId)
        .single(),
    ]);

  if (fromErr || !fromClass) throw new Error("সোর্স শ্রেণি খুঁজে পাওয়া যায়নি");
  if (toErr || !toClass) throw new Error("টার্গেট শ্রেণি খুঁজে পাওয়া যায়নি");
  if (fromClass.branch_id !== toClass.branch_id) {
    throw new Error("ভিন্ন শাখার শ্রেণিতে প্রমোশন করা যাবে না।");
  }

  const isHifzYearOnly = yearOnly || isHifzDepartment(fromClass.department);

  const candidateIds = students.map((s) => s.id).filter(Boolean);
  if (!candidateIds.length) {
    throw new Error("প্রমোশনের জন্য কোনো শিক্ষার্থী নির্বাচন করা হয়নি।");
  }

  // Snapshot existing student rows for rollback safety
  const { data: snapshots, error: snapErr } = await supabase
    .from("students")
    .select("id, student_id, class_name, department, academic_year, roll_no, roll_number, status")
    .in("id", candidateIds);
  if (snapErr) throw snapErr;

  const snapshotMap = new Map<string, any>();
  for (const row of snapshots || []) {
    snapshotMap.set(row.id, row);
  }

  const eligibleStudents = students.filter((s) => {
    const snap = snapshotMap.get(s.id);
    if (!snap || snap.status !== "active") return false;
    return isHifzYearOnly ? true : !isHifzDepartment(snap.department);
  });

  if (!eligibleStudents.length) {
    throw new Error("প্রমোশনযোগ্য কোনো সক্রিয় শিক্ষার্থী পাওয়া যায়নি।");
  }

  // Record source-year academic history snapshot BEFORE updating students
  // so entering the old year (e.g. 2026) always preserves their original class, dept & roll.
  const nowIso = new Date().toISOString();
  const historyEntries: AcademicHistoryEntry[] = eligibleStudents.map((s, idx) => {
    const prev = snapshotMap.get(s.id);
    const nextRoll = isHifzYearOnly
      ? prev.roll_number || prev.roll_no || null
      : String(s.new_roll || idx + 1);
    return {
      student_uuid: s.id,
      student_id: prev.student_id || s.student_id,
      branch_id: fromClass.branch_id,
      academic_year: Number(prev.academic_year || fromClass.academic_year),
      class_name: prev.class_name || fromClass.name,
      department: prev.department ?? fromClass.department ?? null,
      roll_no: prev.roll_no ?? null,
      roll_number: prev.roll_number ?? prev.roll_no ?? null,
      promoted_to_year: academicYear,
      promoted_to_class: isHifzYearOnly ? prev.class_name : toClass.name,
      promoted_to_department: isHifzYearOnly
        ? prev.department ?? fromClass.department ?? null
        : toClass.department || prev.department || null,
      promoted_to_roll: nextRoll,
      promoted_at: nowIso,
    };
  });
  await recordAcademicHistorySnapshots(supabase, historyEntries);

  if (isHifzYearOnly) {
    // Single atomic bulk UPDATE for Hifz year-only rollover (super fast, no timeout)
    const eligibleIds = eligibleStudents.map((s) => s.id);
    const { error: bulkErr } = await supabase
      .from("students")
      .update({ academic_year: academicYear })
      .in("id", eligibleIds);

    if (bulkErr) {
      throw new Error(`হিফজ শিক্ষার্থীদের শিক্ষাবর্ষ আপডেট ব্যর্থ: ${bulkErr.message}`);
    }
  } else {
    // Parallel chunked updates for Noorani/standard classes (fast & safe rollback)
    const CHUNK_SIZE = 12;
    const updatedSnapshots: any[] = [];
    try {
      for (let start = 0; start < eligibleStudents.length; start += CHUNK_SIZE) {
        const slice = eligibleStudents.slice(start, start + CHUNK_SIZE);
        const chunkResults = await Promise.all(
          slice.map(async (s, offset) => {
            const idx = start + offset;
            const prev = snapshotMap.get(s.id);
            const nextRoll = String(s.new_roll || idx + 1);

            const { error: updErr } = await supabase
              .from("students")
              .update({
                class_name: toClass.name,
                department: toClass.department || prev.department,
                academic_year: academicYear,
                roll_no: nextRoll,
                roll_number: nextRoll,
              })
              .eq("id", s.id);

            return { prev, s, error: updErr };
          })
        );

        for (const res of chunkResults) {
          if (!res.error) updatedSnapshots.push(res.prev);
        }
        const firstErr = chunkResults.find((res) => res.error);
        if (firstErr?.error) {
          throw new Error(
            `শিক্ষার্থী ${firstErr.s.student_id || firstErr.s.name_bn || firstErr.s.name_en} আপডেট ব্যর্থ: ${firstErr.error.message}`
          );
        }
      }
    } catch (err) {
      // Rollback every student already updated in this batch
      if (updatedSnapshots.length > 0) {
        await Promise.all(
          updatedSnapshots.map((prev) =>
            supabase
              .from("students")
              .update({
                class_name: prev.class_name,
                department: prev.department,
                academic_year: prev.academic_year,
                roll_no: prev.roll_no,
                roll_number: prev.roll_number,
              })
              .eq("id", prev.id)
          )
        );
      }
      throw err;
    }
  }

  // Record promotion log (non-destructive if `exam_id` has a NOT NULL constraint in live DB)
  let warning: string | undefined;
  const logPayload: Record<string, any> = {
    academic_year: academicYear,
    from_class_id: fromClassId,
    to_class_id: toClassId,
    exam_id: examId,
    total_students: Math.max(totalStudents, eligibleStudents.length),
    promoted_count: eligibleStudents.length,
    failed_count: Math.max(totalStudents - eligibleStudents.length, 0),
    data: JSON.stringify(
      eligibleStudents.map((s, idx) => ({
        id: s.student_id,
        name_bn: s.name_bn || s.name_en,
        old_roll: s.roll_no,
        new_roll: isHifzYearOnly ? s.roll_no : s.new_roll || idx + 1,
        marks: s.total_marks || 0,
        is_manual: Boolean(s.is_manual),
        manual_reason:
          s.manual_reason || (isHifzYearOnly ? "হিফজ শিক্ষাবর্ষ প্রমোশন (একই শ্রেণি)" : undefined),
      }))
    ),
  };

  const { error: logError } = await supabase
    .from("promotion_logs")
    .insert(logPayload);

  if (logError) {
    console.error("Promotion log warning:", logError);
    warning = `শিক্ষার্থীরা সফলভাবে আপডেট হয়েছে, তবে হিস্টোরি লগ সংরক্ষণ হয়নি: ${logError.message}`;
  }

  return { promotedCount: eligibleStudents.length, warning };
}

export async function promoteStudents(
  students: PromotionStudent[],
  toClassId: string,
  academicYear: number,
  fromClassId: string,
  examId: string
) {
  const supabase = await createClient();

  const { data: sourceClass } = await supabase
    .from("academic_classes")
    .select("id, department")
    .eq("id", fromClassId)
    .single();
  const isHifzYearOnly = Boolean(sourceClass && isHifzDepartment(sourceClass.department));

  const fresh = await getPromotionList(fromClassId, examId);
  const passedStudents = students.filter(
    (student) => student.status === "passed" || student.status === "manual_passed"
  );
  if (!passedStudents.length) {
    return { success: false, message: "প্রমোশনের জন্য কোনো শিক্ষার্থী নির্বাচিত নেই" };
  }

  const normalizedStudents = passedStudents.map((student, idx) => {
    const actual = fresh.find((item) => item.id === student.id);
    if (!actual) {
      throw new Error("শিক্ষার্থীর তথ্য পরিবর্তিত হয়েছে; অনুগ্রহ করে আবার লোড করুন।");
    }
    if (isHifzYearOnly) {
      return {
        ...student,
        new_roll: parseRollNumber(actual.roll_no) || undefined,
        is_manual: true,
        manual_reason: "হিফজ শিক্ষাবর্ষ প্রমোশন (একই শ্রেণি)",
      };
    }
    if (student.status === "manual_passed" && !student.manual_reason?.trim()) {
      return {
        ...student,
        new_roll: student.new_roll || idx + 1,
        manual_reason: "পূর্ণ শ্রেণি প্রমোশন",
      };
    }
    return {
      ...student,
      new_roll: student.new_roll || idx + 1,
    };
  });

  const { error } = await supabase.rpc("promote_students_atomic", {
    payload: {
      from_class_id: fromClassId,
      to_class_id: toClassId,
      exam_id: examId,
      academic_year: academicYear,
      year_only: isHifzYearOnly,
      total_students: fresh.length,
      students: normalizedStudents,
    },
  });

  let warning: string | undefined;
  let promotedCount = normalizedStudents.length;

  if (error) {
    if (!isMissingPromoteRpcError(error)) {
      throw new Error(error.message || "Promotion failed");
    }
    const directRes = await executePromotionDirect(supabase, {
      fromClassId,
      toClassId,
      examId,
      academicYear,
      totalStudents: fresh.length,
      students: normalizedStudents,
      yearOnly: isHifzYearOnly,
    });
    promotedCount = directRes.promotedCount;
    warning = directRes.warning;
  }

  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/academic/branches");
  revalidatePath("/dashboard/academic/promotion");
  revalidatePath("/dashboard/academic/promotion/history");

  const actionLabel = isHifzYearOnly
    ? `সফলভাবে ${promotedCount} জন হিফজ শিক্ষার্থীর শিক্ষাবর্ষ ${academicYear} সালে আপডেট করা হয়েছে (শ্রেণি অপরিবর্তিত)!`
    : `সফলভাবে ${promotedCount} জন শিক্ষার্থীকে প্রমোশন করা হয়েছে!`;

  return {
    success: true,
    message: warning ? `${actionLabel} (${warning})` : actionLabel,
  };
}

export type AutoPromotionPreviewRow = {
  fromClassId: string;
  fromClassName: string;
  fromDepartment: string;
  studentCount: number;
  targetClassName: string | null;
  targetClassId: string | null;
  targetClassExists: boolean;
  targetDepartment: string;
  category: "noorani" | "hifz" | "other";
  yearOnly: boolean;
  canPromote: boolean;
  skipReason?: string;
};

export async function getAutoPromotionPreview(
  branchId: string,
  fromYear: number,
  targetYear: number
): Promise<AutoPromotionPreviewRow[]> {
  const supabase = await createClient();

  const [fromClassesRes, targetClassesRes, studentsRes] = await Promise.all([
    supabase
      .from("academic_classes")
      .select("id, name, department, academic_year, branch_id")
      .eq("branch_id", branchId)
      .eq("academic_year", fromYear)
      .eq("is_active", true),
    supabase
      .from("academic_classes")
      .select("id, name, department, academic_year, branch_id")
      .eq("branch_id", branchId)
      .eq("academic_year", targetYear)
      .eq("is_active", true),
    supabase
      .from("students")
      .select("id, student_id, class_name, department, academic_year, branch_id, status")
      .eq("branch_id", branchId)
      .eq("academic_year", fromYear)
      .eq("status", "active"),
  ]);

  if (fromClassesRes.error) throw fromClassesRes.error;
  if (targetClassesRes.error) throw targetClassesRes.error;
  if (studentsRes.error) throw studentsRes.error;

  const fromClasses = sortAcademicClassesByOrder(fromClassesRes.data || []);
  const targetClasses = targetClassesRes.data || [];
  const activeStudents = studentsRes.data || [];

  const existingNooraniTargetDept =
    targetClasses.find((c: any) => isNooraniDepartment(c.department))?.department ||
    NOORANI_TARGET_DEPARTMENT_DEFAULT;

  return fromClasses.map((cls: any) => {
    const clsNormName = normalizeAcademicText(cls.name);
    const matchingStudents = activeStudents.filter(
      (s: any) =>
        normalizeAcademicText(s.class_name) === clsNormName &&
        departmentsMatch(s.department, cls.department)
    );
    const studentCount = matchingStudents.length;

    if (isHifzDepartment(cls.department)) {
      const targetMatch = findMatchingHifzTargetClass(targetClasses, cls.name);
      return {
        fromClassId: cls.id,
        fromClassName: cls.name,
        fromDepartment: cls.department || "হিফজুল কুরআন",
        studentCount,
        targetClassName: targetMatch?.name || cls.name,
        targetClassId: targetMatch?.id || null,
        targetClassExists: Boolean(targetMatch),
        targetDepartment: targetMatch?.department || cls.department || "হিফজুল কুরআন",
        category: "hifz" as const,
        yearOnly: true,
        canPromote: studentCount > 0,
        skipReason: studentCount === 0 ? "কোনো শিক্ষার্থী নেই" : undefined,
      };
    }

    if (isNooraniDepartment(cls.department)) {
      const nextName = getNextNooraniClassName(cls.name);
      if (!nextName) {
        return {
          fromClassId: cls.id,
          fromClassName: cls.name,
          fromDepartment: cls.department || "নূরানী",
          studentCount,
          targetClassName: null,
          targetClassId: null,
          targetClassExists: false,
          targetDepartment: existingNooraniTargetDept,
          category: "noorani" as const,
          yearOnly: false,
          canPromote: false,
          skipReason: "নূরানী বিভাগের শেষ শ্রেণি (একক প্রমোশন ট্যাব ব্যবহার করুন)",
        };
      }

      const targetMatch = findMatchingNooraniTargetClass(
        targetClasses,
        nextName,
        existingNooraniTargetDept
      );

      return {
        fromClassId: cls.id,
        fromClassName: cls.name,
        fromDepartment: cls.department || "নূরানী",
        studentCount,
        targetClassName: targetMatch?.name || nextName,
        targetClassId: targetMatch?.id || null,
        targetClassExists: Boolean(targetMatch),
        targetDepartment: targetMatch?.department || existingNooraniTargetDept,
        category: "noorani" as const,
        yearOnly: false,
        canPromote: studentCount > 0,
        skipReason: studentCount === 0 ? "কোনো শিক্ষার্থী নেই" : undefined,
      };
    }

    return {
      fromClassId: cls.id,
      fromClassName: cls.name,
      fromDepartment: cls.department || "",
      studentCount,
      targetClassName: null,
      targetClassId: null,
      targetClassExists: false,
      targetDepartment: cls.department || "",
      category: "other" as const,
      yearOnly: false,
      canPromote: false,
      skipReason: "অন্যান্য বিভাগ (একক প্রমোশন ট্যাব ব্যবহার করুন)",
    };
  });
}

export type AutoPromotionResultItem = {
  fromClassName: string;
  toClassName: string;
  promotedCount: number;
  createdTargetClass: boolean;
  yearOnly: boolean;
  warning?: string;
};

export async function promoteDepartmentAuto(
  branchId: string,
  fromYear: number,
  targetYear: number,
  selectedClassIds: string[],
  examId?: string | null
): Promise<{
  success: boolean;
  totalPromoted: number;
  results: AutoPromotionResultItem[];
  message: string;
}> {
  if (targetYear <= fromYear) {
    throw new Error("পরবর্তী শিক্ষাবর্ষ পূর্বের শিক্ষাবর্ষের চেয়ে বড় হতে হবে।");
  }
  if (!selectedClassIds.length) {
    throw new Error("অন্তত একটি শ্রেণি নির্বাচন করুন।");
  }

  const supabase = await createClient();

  const [fromClassesRes, targetClassesRes, studentsRes] = await Promise.all([
    supabase
      .from("academic_classes")
      .select("id, name, department, academic_year, branch_id")
      .eq("branch_id", branchId)
      .eq("academic_year", fromYear)
      .eq("is_active", true),
    supabase
      .from("academic_classes")
      .select("id, name, department, academic_year, branch_id")
      .eq("branch_id", branchId)
      .eq("academic_year", targetYear)
      .eq("is_active", true),
    supabase
      .from("students")
      .select("id, student_id, name_en, name_bn, roll_no, roll_number, class_name, department, academic_year, branch_id, status")
      .eq("branch_id", branchId)
      .eq("academic_year", fromYear)
      .eq("status", "active"),
  ]);

  if (fromClassesRes.error) throw fromClassesRes.error;
  if (targetClassesRes.error) throw targetClassesRes.error;
  if (studentsRes.error) throw studentsRes.error;

  const targetClasses = [...(targetClassesRes.data || [])];
  const existingNooraniTargetDept =
    targetClasses.find((c: any) => isNooraniDepartment(c.department))?.department ||
    NOORANI_TARGET_DEPARTMENT_DEFAULT;

  // Allow Noorani (next class promotion) and Hifz (year-only rollover).
  // Sort Noorani HIGHEST → LOWEST grade first so no student is ever double-promoted.
  const selectedClasses = (fromClassesRes.data || [])
    .filter(
      (c: any) =>
        selectedClassIds.includes(c.id) &&
        (isNooraniDepartment(c.department) || isHifzDepartment(c.department))
    )
    .sort((a: any, b: any) => {
      const aHifz = isHifzDepartment(a.department) ? 1 : 0;
      const bHifz = isHifzDepartment(b.department) ? 1 : 0;
      if (aHifz !== bHifz) return aHifz - bHifz; // Noorani first, then Hifz
      return (
        getClassOrder(normalizeAcademicText(b.name)) -
        getClassOrder(normalizeAcademicText(a.name))
      );
    });

  if (!selectedClasses.length) {
    throw new Error("নির্বাচিত কোনো নূরানী বা হিফজ শ্রেণি পাওয়া যায়নি।");
  }

  const allFromStudents = studentsRes.data || [];
  const results: AutoPromotionResultItem[] = [];
  let totalPromoted = 0;
  let rpcMissing = false;

  for (const sourceClass of selectedClasses) {
    const isHifzClass = isHifzDepartment(sourceClass.department);
    const desiredTargetName = isHifzClass
      ? sourceClass.name
      : getNextNooraniClassName(sourceClass.name);
    if (!desiredTargetName) continue;

    const sourceNormName = normalizeAcademicText(sourceClass.name);
    const classStudents = allFromStudents.filter(
      (s: any) =>
        (isHifzClass || !isHifzDepartment(s.department)) &&
        normalizeAcademicText(s.class_name) === sourceNormName &&
        departmentsMatch(s.department, sourceClass.department)
    );

    if (!classStudents.length) continue;

    // Ensure target class exists in targetYear
    let targetClass = isHifzClass
      ? findMatchingHifzTargetClass(targetClasses, sourceClass.name)
      : findMatchingNooraniTargetClass(
          targetClasses,
          desiredTargetName,
          existingNooraniTargetDept
        );
    let createdTargetClass = false;

    if (!targetClass) {
      const newTargetDept = isHifzClass
        ? sourceClass.department || "হিফজুল কুরআন"
        : existingNooraniTargetDept;

      const { data: created, error: createErr } = await supabase
        .from("academic_classes")
        .insert([
          {
            branch_id: parseInt(branchId, 10),
            name: desiredTargetName,
            department: newTargetDept,
            academic_year: targetYear,
            is_active: true,
            allow_residential: true,
          },
        ])
        .select("id, name, department, academic_year, branch_id")
        .single();

      if (createErr || !created) {
        throw new Error(
          `${targetYear} সালের "${desiredTargetName}" শ্রেণি তৈরি করা যায়নি: ${createErr?.message || "Unknown error"}`
        );
      }

      targetClass = created;
      targetClasses.push(created);
      createdTargetClass = true;
    }

    if (!targetClass) continue;

    let orderedStudents: PromotionStudent[] = [];

    if (isHifzClass) {
      // Hifz year-only rollover: keep exact same class, department, and existing roll
      orderedStudents = classStudents.map((s: any) => ({
        id: s.id,
        student_id: s.student_id,
        name_en: s.name_en || s.name_bn || "Unknown",
        name_bn: s.name_bn || "",
        roll_no: s.roll_no || s.roll_number || "",
        total_marks: 0,
        gpa: 0,
        status: "manual_passed",
        failed_subjects: [],
        subject_marks: {},
        prev_class_name: sourceClass.name,
        is_manual: true,
        manual_reason: "হিফজ শিক্ষাবর্ষ প্রমোশন (একই শ্রেণি)",
        new_roll: parseRollNumber(s.roll_number ?? s.roll_no) || undefined,
      }));
    } else {
      if (examId) {
        try {
          const ranked = await getPromotionList(sourceClass.id, examId);
          if (ranked.length > 0) {
            orderedStudents = ranked.map((s, idx) => ({
              ...s,
              status: s.status === "passed" ? "passed" : "manual_passed",
              is_manual: s.status !== "passed",
              manual_reason: s.status !== "passed" ? "নূরানী অটো প্রমোশন" : undefined,
              new_roll: idx + 1,
            }));
          }
        } catch {
          // If this class has no exam subjects/marks yet, fall back to direct roll order
        }
      }

      if (!orderedStudents.length) {
        const sorted = [...classStudents].sort((a: any, b: any) => {
          const rA = parseRollNumber(a.roll_number ?? a.roll_no);
          const rB = parseRollNumber(b.roll_number ?? b.roll_no);
          if (rA > 0 && rB > 0 && rA !== rB) return rA - rB;
          if (rA > 0 && rB === 0) return -1;
          if (rA === 0 && rB > 0) return 1;
          return String(a.student_id || "").localeCompare(String(b.student_id || ""));
        });

        orderedStudents = sorted.map((s: any, idx: number) => ({
          id: s.id,
          student_id: s.student_id,
          name_en: s.name_en || s.name_bn || "Unknown",
          name_bn: s.name_bn || "",
          roll_no: s.roll_no || s.roll_number || "",
          total_marks: 0,
          gpa: 0,
          status: "manual_passed",
          failed_subjects: [],
          subject_marks: {},
          prev_class_name: sourceClass.name,
          is_manual: true,
          manual_reason: "নূরানী অটো প্রমোশন",
          new_roll: idx + 1,
        }));
      }
    }

    let promotedCount = orderedStudents.length;
    let warning: string | undefined;

    if (!rpcMissing) {
      const { error: rpcErr } = await supabase.rpc("promote_students_atomic", {
        payload: {
          from_class_id: sourceClass.id,
          to_class_id: targetClass.id,
          exam_id: examId || null,
          academic_year: targetYear,
          year_only: isHifzClass,
          total_students: orderedStudents.length,
          students: orderedStudents,
        },
      });

      if (rpcErr) {
        if (!isMissingPromoteRpcError(rpcErr)) {
          throw new Error(
            `${sourceClass.name} → ${targetClass.name} প্রমোশন ব্যর্থ: ${rpcErr.message}`
          );
        }
        rpcMissing = true;
      } else {
        const nowIso = new Date().toISOString();
        await recordAcademicHistorySnapshots(
          supabase,
          orderedStudents.map((s) => ({
            student_uuid: s.id,
            student_id: s.student_id,
            branch_id: parseInt(branchId, 10),
            academic_year: fromYear,
            class_name: sourceClass.name,
            department: sourceClass.department ?? null,
            roll_no: s.roll_no ?? null,
            roll_number: s.roll_no ?? null,
            promoted_to_year: targetYear,
            promoted_to_class: isHifzClass ? sourceClass.name : targetClass!.name,
            promoted_to_department: isHifzClass
              ? sourceClass.department ?? null
              : targetClass!.department ?? null,
            promoted_to_roll: s.new_roll ? String(s.new_roll) : s.roll_no ?? null,
            promoted_at: nowIso,
          }))
        );
        totalPromoted += promotedCount;
        results.push({
          fromClassName: sourceClass.name,
          toClassName: targetClass.name,
          promotedCount,
          createdTargetClass,
          yearOnly: isHifzClass,
        });
        continue;
      }
    }

    const directRes = await executePromotionDirect(supabase, {
      fromClassId: sourceClass.id,
      toClassId: targetClass.id,
      examId: examId || null,
      academicYear: targetYear,
      totalStudents: orderedStudents.length,
      students: orderedStudents,
      yearOnly: isHifzClass,
    });
    promotedCount = directRes.promotedCount;
    warning = directRes.warning;

    totalPromoted += promotedCount;
    results.push({
      fromClassName: sourceClass.name,
      toClassName: targetClass.name,
      promotedCount,
      createdTargetClass,
      yearOnly: isHifzClass,
      warning,
    });
  }

  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/academic/branches");
  revalidatePath("/dashboard/academic/promotion");
  revalidatePath("/dashboard/academic/promotion/history");

  return {
    success: true,
    totalPromoted,
    results,
    message: `সফলভাবে মোট ${totalPromoted} জন শিক্ষার্থীকে ${targetYear} সালে প্রমোশন/আপডেট করা হয়েছে!`,
  };
}

export async function getPromotionLogs() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("promotion_logs")
    .select(
      `
      *,
      from_class:academic_classes!from_class_id(
        name,
        branch:branches(name, address, phone)
      ),
      to_class:academic_classes!to_class_id(name),
      exam:exams(title)
    `
    )
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data;
}
