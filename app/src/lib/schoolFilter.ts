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
  const all = extractAllGradeLevels(str);
  return all.length > 0 ? all[0] : null;
}

export function extractAllGradeLevels(str?: string | null): number[] {
  if (!str) return [];
  const s = str.toUpperCase();
  const grades = new Set<number>();

  // Check Roman numerals:
  // VIII, VII, XII, XI, IX, X
  if (/\bVIII\b|VIII[-_\s]|\(VIII\)/.test(s)) grades.add(8);
  if (/\bVII\b|VII[-_\s]|\(VII\)/.test(s)) grades.add(7);
  if (/\bXII\b|XII[-_\s]|\(XII\)/.test(s)) grades.add(12);
  if (/\bXI\b|XI[-_\s]|\(XI\)/.test(s)) grades.add(11);
  if (/\bIX\b|IX[-_\s]|\(IX\)/.test(s)) grades.add(9);
  if (/\bX\b|X[-_\s]|\(X\)/.test(s)) grades.add(10);

  // Range checks like "VII - IX", "7 - 9", "7-9", "VII s/d IX":
  if (/(?:VII|7)\s*(?:-|S\/D|SAMPAI|TO)\s*(?:IX|9)/.test(s)) {
    grades.add(7);
    grades.add(8);
    grades.add(9);
  }
  if (/(?:X|10)\s*(?:-|S\/D|SAMPAI|TO)\s*(?:XII|12)/.test(s)) {
    grades.add(10);
    grades.add(11);
    grades.add(12);
  }

  // Arabic numerals with prefix (e.g. "Kelas 7", "Tingkat 9")
  const wordMatches = s.matchAll(/(?:KELAS|TINGKAT|GR|GRADE)\s*([0-9]+)/g);
  for (const m of wordMatches) {
    const val = parseInt(m[1], 10);
    if (val >= 1 && val <= 12) grades.add(val);
  }

  // Standalone numbers 7 through 12
  const numMatches = s.matchAll(/\b(1[0-2]|[7-9])\b/g);
  for (const m of numMatches) {
    const val = parseInt(m[1], 10);
    grades.add(val);
  }

  return Array.from(grades).sort((a, b) => a - b);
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

  // If student has no class registered, allow them to view exams for their school
  if (!resolvedClass) {
    return true;
  }

  const studentGrade = extractGradeLevel(resolvedClass);
  const studentSubClass = extractSubClass(resolvedClass);

  // If exam has no specific class requirement or is set to "Semua Tingkat" / empty
  const examTargetClass = (exam.className || "").trim();
  const examTargetLower = examTargetClass.toLowerCase();
  const isTargetAll =
    examTargetLower.includes("semua tingkat") ||
    examTargetLower.includes("semua kelas") ||
    examTargetLower === "semua";

  if (isTargetAll) {
    return true;
  }

  // Check sub-class (rombel) restriction if exam specifies one (e.g. "VII-A" vs "VII-B")
  if (examTargetClass) {
    const examSubClass = extractSubClass(examTargetClass);
    if (examSubClass && studentSubClass && examSubClass !== studentSubClass) {
      return false;
    }
  }

  // 3. Collect targeted grades from exam.className, exam.level, and exam.title
  const classNameGrades = extractAllGradeLevels(exam.className);
  const levelGrades = extractAllGradeLevels(exam.level);
  const titleGrades = extractAllGradeLevels(exam.title);

  // If exam specified className with grades (e.g. "Kelas VII (7)"), that takes primary precedence
  if (classNameGrades.length > 0) {
    if (studentGrade !== null && !classNameGrades.includes(studentGrade)) {
      return false;
    }
    return true;
  }

  // If exam.level specified grades (e.g. "SMP Kelas IX" or "SMP Kelas VII, VIII & IX")
  if (levelGrades.length > 0) {
    if (studentGrade !== null && !levelGrades.includes(studentGrade)) {
      return false;
    }
    // Also if title specifies a grade different from student, reject
    if (titleGrades.length > 0 && studentGrade !== null && !titleGrades.includes(studentGrade)) {
      return false;
    }
    return true;
  }

  // If exam.title explicitly mentions a specific class (e.g. "Informatika XII" or "Matematika Kelas 7")
  if (titleGrades.length > 0) {
    if (studentGrade !== null && !titleGrades.includes(studentGrade)) {
      return false;
    }
  }

  // Fallback string matching if grade couldn't be extracted numerically but className is set
  if (examTargetClass && studentGrade === null) {
    const normStudentClass = resolvedClass.toLowerCase().replace(/[\s-_]/g, "");
    const normExamClass = examTargetClass.toLowerCase().replace(/[\s-_]/g, "");
    return (
      normExamClass.includes(normStudentClass) ||
      normStudentClass.includes(normExamClass)
    );
  }

  return true;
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
