import type { ExamAttempt, ExamItem, ManagedUser } from "@/store/examStore";
import { parseUnitAndClass } from "@/lib/userClass";

export function getBaseSchoolName(raw?: string | null): string {
  if (!raw) return "";
  return raw.replace(/\s*\([^)]+\)\s*$/, "").trim();
}

export function isOwnerOrGlobal(institution?: string | null): boolean {
  if (!institution) return false;
  const lower = institution.toLowerCase();
  return lower.includes("arci exam pusat") || lower.includes("superadmin");
}

export function extractGradeLevel(str?: string | null): number | null {
  if (!str) return null;
  const s = str.toUpperCase();

  // Roman numerals check (longest first to avoid substring confusion: VIII, VII, XII, XI, IX, X)
  if (/\bVIII\b|VIII[-_\s]|\(VIII\)/.test(s)) return 8;
  if (/\bVII\b|VII[-_\s]|\(VII\)/.test(s)) return 7;
  if (/\bXII\b|XII[-_\s]|\(XII\)/.test(s)) return 12;
  if (/\bXI\b|XI[-_\s]|\(XI\)/.test(s)) return 11;
  if (/\bIX\b|IX[-_\s]|\(IX\)/.test(s)) return 9;
  if (/\bX\b|X[-_\s]|\(X\)/.test(s)) return 10;

  // Arabic numerals:
  // e.g. "Kelas 7", "7-A", "7A", "(7)", "Kelas VII (7)", "Tingkat 7"
  const wordMatch = s.match(/(?:KELAS|TINGKAT|GR|GRADE)\s*([0-9]+)/);
  if (wordMatch) {
    return parseInt(wordMatch[1], 10);
  }

  const numMatch = s.match(/\b(1[0-2]|[7-9])\b/);
  if (numMatch) {
    return parseInt(numMatch[1], 10);
  }

  return null;
}

export function extractSubClass(str?: string | null): string | null {
  if (!str) return null;
  const s = str.toUpperCase();
  const m = s.match(/(?:VII|VIII|IX|X|XI|XII|[7-9]|1[0-2])\s*[-_\s/]?\s*([A-Z])\b/);
  if (m) {
    return m[1];
  }
  return null;
}

export function matchExamToStudent(
  exam: ExamItem,
  userInstitution?: string | null,
  userClass?: string | null
): boolean {
  // 1. Must match the school first
  if (!matchExamToSchool(exam, userInstitution)) {
    return false;
  }

  // 2. Extract student class
  const resolvedClass =
    (userClass || "").trim() ||
    (userInstitution ? parseUnitAndClass(userInstitution).className : "");

  // If exam has no specific class requirement or is set to "Semua Tingkat" / empty, all students can see it
  const examTargetClass = (exam.className || "").trim();
  if (!examTargetClass) {
    // If exam has no className, check if exam title explicitly mentions a specific class
    const titleGrade = extractGradeLevel(exam.title);
    if (titleGrade !== null && resolvedClass) {
      const studentGrade = extractGradeLevel(resolvedClass);
      if (studentGrade !== null && studentGrade !== titleGrade) {
        return false;
      }
    }
    return true;
  }

  const examTargetLower = examTargetClass.toLowerCase();
  if (
    examTargetLower.includes("semua tingkat") ||
    examTargetLower.includes("semua kelas") ||
    examTargetLower === "semua"
  ) {
    return true;
  }

  // If student has no class registered, allow them to view exams for their school
  if (!resolvedClass) {
    return true;
  }

  // 3. Match grade levels (7, 8, 9, 10, 11, 12, etc.)
  const studentGrade = extractGradeLevel(resolvedClass);
  const examGrade =
    extractGradeLevel(examTargetClass) ?? extractGradeLevel(exam.title);

  if (studentGrade !== null && examGrade !== null) {
    if (studentGrade !== examGrade) {
      return false; // Grade mismatch! E.g. Grade 9 student cannot see Grade 7 exam
    }

    // Both are same grade (e.g. both Grade 7).
    // If the exam specified a specific section/rombel (e.g. "VII-A"), check if student matches
    const examSubClass = extractSubClass(examTargetClass);
    const studentSubClass = extractSubClass(resolvedClass);
    if (examSubClass && studentSubClass) {
      return examSubClass === studentSubClass;
    }

    // General grade (e.g. "Kelas VII (7)") matches all sections of that grade (VII-A, VII-B, etc.)
    return true;
  }

  // Fallback string matching if grade couldn't be extracted numerically
  const normStudentClass = resolvedClass.toLowerCase().replace(/[\s-_]/g, "");
  const normExamClass = examTargetClass.toLowerCase().replace(/[\s-_]/g, "");
  return (
    normExamClass.includes(normStudentClass) ||
    normStudentClass.includes(normExamClass)
  );
}

export function matchExamToSchool(
  exam: ExamItem,
  userInstitution?: string | null
): boolean {
  if (!userInstitution) return true;
  if (isOwnerOrGlobal(userInstitution)) return true;

  const baseSchool = getBaseSchoolName(userInstitution).toLowerCase();
  if (!baseSchool) return true;

  const examSchool = getBaseSchoolName(exam.institution).toLowerCase();
  if (examSchool) {
    return examSchool.includes(baseSchool) || baseSchool.includes(examSchool);
  }

  const combined = `${exam.title} ${exam.level} ${exam.scheduleLabel}`.toLowerCase();
  if (combined.includes(baseSchool)) return true;

  // Level fallback:
  const isSmp =
    baseSchool.includes("smp") || userInstitution.toLowerCase().includes("smp");
  const isSma =
    baseSchool.includes("sma") ||
    baseSchool.includes("smu") ||
    baseSchool.includes("smk") ||
    userInstitution.toLowerCase().includes("sma") ||
    userInstitution.toLowerCase().includes("smk");
  const isPt =
    baseSchool.includes("univ") ||
    baseSchool.includes("institut") ||
    baseSchool.includes("kampus") ||
    baseSchool.includes("pt");

  if (isSmp) return exam.level.toLowerCase().includes("smp");
  if (isSma) {
    return (
      exam.level.toLowerCase().includes("sma") ||
      exam.level.toLowerCase().includes("smu") ||
      exam.level.toLowerCase().includes("smk")
    );
  }
  if (isPt) {
    return (
      exam.level.toLowerCase().includes("s1") ||
      exam.level.toLowerCase().includes("pt") ||
      exam.level.toLowerCase().includes("kampus")
    );
  }

  return true;
}

export function matchUserToSchool(
  user: ManagedUser,
  operatorInstitution?: string | null
): boolean {
  if (!operatorInstitution) return true;
  if (isOwnerOrGlobal(operatorInstitution)) return true;
  const baseSchool = getBaseSchoolName(operatorInstitution).toLowerCase();
  return user.unit.toLowerCase().includes(baseSchool);
}

export function matchAttemptToSchool(
  attempt: ExamAttempt,
  schoolInstitution?: string | null,
  schoolStudents?: ManagedUser[]
): boolean {
  if (!schoolInstitution) return true;
  if (isOwnerOrGlobal(schoolInstitution)) return true;
  if (!schoolStudents || schoolStudents.length === 0) return true;
  const lowerName = attempt.studentName.toLowerCase().trim();
  return schoolStudents.some(
    (s) => s.name.toLowerCase().trim() === lowerName
  );
}
