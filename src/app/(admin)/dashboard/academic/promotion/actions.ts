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
  calculatePromotionLogic,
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

  if (isHifzDepartment(source.department)) {
    throw new Error("হিফজ বিভাগের শিক্ষার্থীদের প্রমোশন করা হয় না।");
  }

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
        !isHifzDepartment(s.department) &&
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
  }
): Promise<{ promotedCount: number; warning?: string }> {
  const { fromClassId, toClassId, examId, academicYear, totalStudents, students } =
    params;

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
  if (isHifzDepartment(fromClass.department)) {
    throw new Error("হিফজ বিভাগের শিক্ষার্থীদের প্রমোশন করা হয় না।");
  }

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
    return snap && snap.status === "active" && !isHifzDepartment(snap.department);
  });

  if (!eligibleStudents.length) {
    throw new Error("প্রমোশনযোগ্য কোনো সক্রিয় শিক্ষার্থী পাওয়া যায়নি (হিফজ বিভাগ বাদ দেওয়া হয়েছে)।");
  }

  const updatedSnapshots: any[] = [];
  try {
    for (let i = 0; i < eligibleStudents.length; i++) {
      const s = eligibleStudents[i];
      const prev = snapshotMap.get(s.id);
      const nextRoll = String(s.new_roll || i + 1);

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

      if (updErr) {
        throw new Error(
          `শিক্ষার্থী ${s.student_id || s.name_bn || s.name_en} আপডেট ব্যর্থ: ${updErr.message}`
        );
      }

      updatedSnapshots.push(prev);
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
        new_roll: s.new_roll || idx + 1,
        marks: s.total_marks || 0,
        is_manual: Boolean(s.is_manual),
        manual_reason: s.manual_reason,
      }))
    ),
  };

  const { error: logError } = await supabase
    .from("promotion_logs")
    .insert(logPayload);

  if (logError) {
    console.error("Promotion log warning:", logError);
    warning = `শিক্ষার্থীরা সফলভাবে প্রমোশন হয়েছে, তবে হিস্টোরি লগ সংরক্ষণ হয়নি: ${logError.message}`;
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
  if (sourceClass && isHifzDepartment(sourceClass.department)) {
    throw new Error("হিফজ বিভাগের শিক্ষার্থীদের প্রমোশন করা হয় না।");
  }

  const fresh = await getPromotionList(fromClassId, examId);
  const passedStudents = students.filter(
    (student) => student.status === "passed" || student.status === "manual_passed"
  );
  if (!passedStudents.length) {
    return { success: false, message: "প্রমোশনের জন্য কোনো শিক্ষার্থী নির্বাচিত নেই" };
  }

  // Re-assign clean sequential rolls 1..N for the selected students
  const normalizedStudents = passedStudents.map((student, idx) => {
    const actual = fresh.find((item) => item.id === student.id);
    if (!actual) {
      throw new Error("শিক্ষার্থীর তথ্য পরিবর্তিত হয়েছে; অনুগ্রহ করে আবার লোড করুন।");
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
    });
    promotedCount = directRes.promotedCount;
    warning = directRes.warning;
  }

  revalidatePath("/dashboard/students");
  revalidatePath("/dashboard/academic/branches");
  revalidatePath("/dashboard/academic/promotion");
  revalidatePath("/dashboard/academic/promotion/history");

  return {
    success: true,
    message: warning
      ? `সফলভাবে ${promotedCount} জন শিক্ষার্থীকে প্রমোশন করা হয়েছে। (${warning})`
      : `সফলভাবে ${promotedCount} জন শিক্ষার্থীকে প্রমোশন করা হয়েছে!`,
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
      return {
        fromClassId: cls.id,
        fromClassName: cls.name,
        fromDepartment: cls.department || "হিফজুল কুরআন",
        studentCount,
        targetClassName: null,
        targetClassId: null,
        targetClassExists: false,
        targetDepartment: cls.department || "হিফজুল কুরআন",
        category: "hifz" as const,
        canPromote: false,
        skipReason: "হিফজ বিভাগ — প্রমোশন হবে না",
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
    throw new Error("অন্তত একটি নূরানী শ্রেণি নির্বাচন করুন।");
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

  // Strictly only allow selected Noorani classes (never Hifz) and sort HIGHEST → LOWEST grade
  const selectedClasses = (fromClassesRes.data || [])
    .filter(
      (c: any) =>
        selectedClassIds.includes(c.id) &&
        !isHifzDepartment(c.department) &&
        isNooraniDepartment(c.department)
    )
    .sort(
      (a: any, b: any) =>
        getClassOrder(normalizeAcademicText(b.name)) -
        getClassOrder(normalizeAcademicText(a.name))
    );

  if (!selectedClasses.length) {
    throw new Error("নির্বাচিত কোনো নূরানী শ্রেণি পাওয়া যায়নি (হিফজ বিভাগ বাদ দেওয়া হয়েছে)।");
  }

  const allFromStudents = studentsRes.data || [];
  const results: AutoPromotionResultItem[] = [];
  let totalPromoted = 0;

  for (const sourceClass of selectedClasses) {
    const nextClassName = getNextNooraniClassName(sourceClass.name);
    if (!nextClassName) continue;

    const sourceNormName = normalizeAcademicText(sourceClass.name);
    const classStudents = allFromStudents.filter(
      (s: any) =>
        !isHifzDepartment(s.department) &&
        normalizeAcademicText(s.class_name) === sourceNormName &&
        departmentsMatch(s.department, sourceClass.department)
    );

    if (!classStudents.length) continue;

    // Ensure target class exists in targetYear
    let targetClass = findMatchingNooraniTargetClass(
      targetClasses,
      nextClassName,
      existingNooraniTargetDept
    );
    let createdTargetClass = false;

    if (!targetClass) {
      const { data: created, error: createErr } = await supabase
        .from("academic_classes")
        .insert([
          {
            branch_id: parseInt(branchId, 10),
            name: nextClassName,
            department: existingNooraniTargetDept,
            academic_year: targetYear,
            is_active: true,
            allow_residential: true,
          },
        ])
        .select("id, name, department, academic_year, branch_id")
        .single();

      if (createErr || !created) {
        throw new Error(
          `${targetYear} সালের "${nextClassName}" শ্রেণি তৈরি করা যায়নি: ${createErr?.message || "Unknown error"}`
        );
      }

      targetClass = created;
      targetClasses.push(created);
      createdTargetClass = true;
    }

    if (!targetClass) continue;

    // Build promotion list: merit order if exam selected & marks exist, otherwise existing roll order
    let orderedStudents: PromotionStudent[] = [];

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

    const { error: rpcErr } = await supabase.rpc("promote_students_atomic", {
      payload: {
        from_class_id: sourceClass.id,
        to_class_id: targetClass.id,
        exam_id: examId || null,
        academic_year: targetYear,
        total_students: orderedStudents.length,
        students: orderedStudents,
      },
    });

    let promotedCount = orderedStudents.length;
    let warning: string | undefined;

    if (rpcErr) {
      if (!isMissingPromoteRpcError(rpcErr)) {
        throw new Error(
          `${sourceClass.name} → ${targetClass.name} প্রমোশন ব্যর্থ: ${rpcErr.message}`
        );
      }
      const directRes = await executePromotionDirect(supabase, {
        fromClassId: sourceClass.id,
        toClassId: targetClass.id,
        examId: examId || null,
        academicYear: targetYear,
        totalStudents: orderedStudents.length,
        students: orderedStudents,
      });
      promotedCount = directRes.promotedCount;
      warning = directRes.warning;
    }

    totalPromoted += promotedCount;
    results.push({
      fromClassName: sourceClass.name,
      toClassName: targetClass.name,
      promotedCount,
      createdTargetClass,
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
    message: `সফলভাবে মোট ${totalPromoted} জন শিক্ষার্থীকে ${targetYear} সালে প্রমোশন করা হয়েছে!`,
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
