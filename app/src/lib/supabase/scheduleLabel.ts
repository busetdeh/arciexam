import type { ExamItem } from "@/store/examStore";

export function encodeExamScheduleLabel(exam: Partial<ExamItem>): string {
  const meta = {
    semester: exam.semester || "Semester 1 (Ganjil)",
    className: exam.className || "",
    subject: exam.subject || "",
    institution: exam.institution || "",
  };
  const labelText = `${meta.semester} • ${exam.status === "Published" ? "TERJADWAL • AKTIF" : "DRAFT"}`;
  return `[META:${JSON.stringify(meta)}] ${labelText}`;
}

export function decodeExamScheduleLabel(rawLabel?: string | null): {
  semester: string;
  className: string;
  subject: string;
  institution: string;
  displayLabel: string;
} {
  if (!rawLabel) {
    return {
      semester: "Semester 1 (Ganjil)",
      className: "",
      subject: "",
      institution: "",
      displayLabel: "",
    };
  }
  const match = rawLabel.match(/^\[META:(.+?)\]\s*(.*)$/);
  if (match) {
    try {
      const meta = JSON.parse(match[1]);
      return {
        semester: meta.semester || "Semester 1 (Ganjil)",
        className: meta.className || "",
        subject: meta.subject || "",
        institution: meta.institution || "",
        displayLabel: match[2] || "TERJADWAL • AKTIF",
      };
    } catch {
      // fallback
    }
  }
  // Fallback if no meta prefix
  const semester = rawLabel.includes("Semester 2")
    ? "Semester 2 (Genap)"
    : rawLabel.includes("Semester Pendek")
    ? "Semester Pendek / Antara"
    : "Semester 1 (Ganjil)";
  return {
    semester,
    className: "",
    subject: "",
    institution: "",
    displayLabel: rawLabel,
  };
}
