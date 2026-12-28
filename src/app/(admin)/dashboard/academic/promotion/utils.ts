
import { getClassOrder } from "@/lib/classOrder";
import {
  departmentsMatch,
  isHifzDepartment,
  normalizeAcademicText,
} from "@/lib/secondaryEnrollment";

export { isHifzDepartment };

export const NOORANI_TARGET_DEPARTMENT_DEFAULT = "নূরানী ও মক্তব বিভাগ";

/**
 * Returns true if the department belongs to the Noorani / Maktab family
 * and is NOT a Hifz department.
 */
export function isNooraniDepartment(department?: string | null): boolean {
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
 * Standard Noorani class progression ladder.
 * শিশু → প্রথম শ্রেণি → দ্বিতীয় শ্রেণি → তৃতীয় শ্রেণি → চতুর্থ শ্রেণি → পঞ্চম শ্রেণি
 * Note: Uses the same spelling as `src/data/bangladesh-data.ts`.
 */
export function getNextNooraniClassName(className: string): string | null {
  const order = getClassOrder(normalizeAcademicText(className));
  switch (order) {
    case 0: // শিশু / নার্সারি
    case 1: // কেজি
      return "প্রথম শ্রেণি";
    case 2: // প্রথম
      return "দ্বিতীয় শ্রেণি";
    case 3: // দ্বিতীয়
      return "তৃতীয় শ্রেণি";
    case 4: // তৃতীয়
      return "চতুর্থ শ্রেণি";
    case 5: // চতুর্থ
      return "পঞ্চম শ্রেণি";
    default:
      return null;
  }
}

export function sortAcademicClassesByOrder<
  T extends { name: string; department?: string | null }
>(classes: T[]): T[] {
  return [...classes].sort((a, b) => {
    const orderDiff =
      getClassOrder(normalizeAcademicText(a.name)) -
      getClassOrder(normalizeAcademicText(b.name));
    if (orderDiff !== 0) return orderDiff;
    return normalizeAcademicText(a.name).localeCompare(
      normalizeAcademicText(b.name),
      "bn"
    );
  });
}

/**
 * Finds the matching target class for the next Noorani grade in `targetClasses`.
 */
export function findMatchingNooraniTargetClass<
  T extends { id: string; name: string; department?: string | null }
>(targetClasses: T[], desiredName: string, preferredDept?: string | null): T | null {
  const targetOrder = getClassOrder(normalizeAcademicText(desiredName));
  const normDesired = normalizeAcademicText(desiredName);

  const exactMatch = targetClasses.find(
    (cls) =>
      !isHifzDepartment(cls.department) &&
      normalizeAcademicText(cls.name) === normDesired &&
      (!preferredDept || departmentsMatch(cls.department, preferredDept))
  );
  if (exactMatch) return exactMatch;

  const orderMatch = targetClasses.find(
    (cls) =>
      !isHifzDepartment(cls.department) &&
      isNooraniDepartment(cls.department) &&
      getClassOrder(normalizeAcademicText(cls.name)) === targetOrder
  );
  if (orderMatch) return orderMatch;

  return (
    targetClasses.find(
      (cls) =>
        !isHifzDepartment(cls.department) &&
        getClassOrder(normalizeAcademicText(cls.name)) === targetOrder
    ) || null
  );
}

/**
 * Finds the matching same-name Hifz class in `targetClasses` for year-only rollover.
 */
export function findMatchingHifzTargetClass<
  T extends { id: string; name: string; department?: string | null }
>(targetClasses: T[], sourceClassName: string): T | null {
  const normSource = normalizeAcademicText(sourceClassName);
  return (
    targetClasses.find(
      (cls) =>
        isHifzDepartment(cls.department) &&
        normalizeAcademicText(cls.name) === normSource
    ) || null
  );
}

export type PromotionStudent = {
  id: string; // student uuid
  student_id: string; // text id
  name_en: string;
  name_bn?: string; // Added name_bn
  roll_no: string;
  total_marks: number;
  gpa: number;
  status: 'passed' | 'failed' | 'manual_passed'; // Added manual_passed
  failed_subjects: string[];
  subject_marks: Record<string, number>; // subject_name -> marks
  new_roll?: number;
  prev_class_name?: string;
  is_manual?: boolean; // New flag
  manual_reason?: string; // New field
};

// Pure function for calculation
export function calculatePromotionLogic(
  students: { id: string, student_id: string, name_en: string, name_bn?: string, roll_no: string, class_name: string }[],
  marks: { student_id: string, marks_obtained: number, academic_subjects: { name: string, pass_marks: number } }[],
  passMarksPerSubject: number = 33,
  expectedSubjects: string[] = []
): PromotionStudent[] {
  const studentMap: Record<string, PromotionStudent> = {};

  // Initialize students
  students.forEach(s => {
    studentMap[s.student_id] = {
      id: s.id,
      student_id: s.student_id,
      name_en: s.name_en || 'Unknown',
      name_bn: s.name_bn || '', // Initialize name_bn
      roll_no: s.roll_no || '',
      total_marks: 0,
      gpa: 0,
      status: 'passed',
      failed_subjects: [],
      subject_marks: {},
      prev_class_name: s.class_name
    };
  });

  // Calculate marks
  marks?.forEach((m: any) => {
    const sId = m.student_id;
    if (studentMap[sId]) {
      const subjectName = m.academic_subjects?.name || 'Unknown';
      const mark = m.marks_obtained;
      const subjectPassMark = m.academic_subjects?.pass_marks ?? passMarksPerSubject;
      if (typeof mark !== 'number' || !Number.isFinite(mark) || mark < 0) {
        studentMap[sId].status = 'failed';
        studentMap[sId].failed_subjects.push(`${subjectName}: নম্বর অসম্পূর্ণ`);
        return;
      }
      
      studentMap[sId].subject_marks[subjectName] = mark;
      studentMap[sId].total_marks += mark;

      if (mark < subjectPassMark) {
        studentMap[sId].status = 'failed';
        studentMap[sId].failed_subjects.push(subjectName);
      }
    }
  });

  // Students without usable marks must never receive an automatic promotion.
  Object.values(studentMap).forEach(student => {
    for (const subject of expectedSubjects) {
      if (!(subject in student.subject_marks)) {
        student.status = 'failed';
        student.failed_subjects.push(`${subject}: নম্বর পাওয়া যায়নি`);
      }
    }
    if (Object.keys(student.subject_marks).length === 0) {
      student.status = 'failed';
      student.failed_subjects.push('পরীক্ষার নম্বর পাওয়া যায়নি');
    }
  });

  // Convert to array
  let processedList = Object.values(studentMap);

  // Tie-breaking priority: English > Bengali > Math > Science > Technology
  const getSubjectMark = (s: PromotionStudent, subjectPart: string) => {
    const key = Object.keys(s.subject_marks).find(k => k.toLowerCase().includes(subjectPart.toLowerCase()));
    return key ? s.subject_marks[key] : 0;
  };

  processedList.sort((a, b) => {
    // 1. Status: Passed first
    if (a.status !== b.status) {
      if (a.status === 'passed') return -1;
      if (b.status === 'passed') return 1;
      // if one is manual_passed and other is failed?
      // manual_passed should be treated as passed for sorting? 
      // For now, let's keep failed at bottom.
    }

    // 2. Total Marks (Descending)
    if (b.total_marks !== a.total_marks) {
      return b.total_marks - a.total_marks;
    }

    // 3. Tie-breaking
    const priorityChecks = [
      ['English', 'ইংরেজি'],
      ['Bengali', 'Bangla', 'বাংলা'],
      ['Math', 'Mathematics', 'গণিত'],
      ['Science', 'বিজ্ঞান'],
      ['Technology', 'ICT']
    ];

    for (const pGroup of priorityChecks) {
      let markA = 0;
      let markB = 0;
      for (const key of pGroup) {
         markA = Math.max(markA, getSubjectMark(a, key));
         markB = Math.max(markB, getSubjectMark(b, key));
      }
      if (markB !== markA) return markB - markA;
    }
    
    return 0;
  });

  // Assign New Roll to Passed Students
  let currentRoll = 1;
  processedList.forEach(s => {
    if (s.status === 'passed' || s.status === 'manual_passed') {
      s.new_roll = currentRoll++;
    }
  });

  return processedList;
}
