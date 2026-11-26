import type { ExamAttempt, ExamItem, ManagedUser } from "@/store/examStore";

export function getBaseSchoolName(raw?: string | null): string {
  if (!raw) return "";
  return raw.replace(/\s*\([^)]+\)\s*$/, "").trim();
}

export function isOwnerOrGlobal(institution?: string | null): boolean {
  if (!institution) return false;
  const lower = institution.toLowerCase();
  return lower.includes("arci exam pusat") || lower.includes("superadmin");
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
