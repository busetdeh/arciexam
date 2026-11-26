import { describe, expect, it } from "vitest";
import {
  extractAllGradeLevels,
  extractGradeLevel,
  extractSubClass,
  matchExamToStudent,
} from "@/lib/schoolFilter";
import type { ExamItem } from "@/store/examStore";

describe("Grade & Class filtering for students", () => {
  it("extracts all grade levels correctly from multi-grade strings", () => {
    expect(extractAllGradeLevels("SMP Kelas VII, VIII & IX")).toEqual([7, 8, 9]);
    expect(extractAllGradeLevels("SMP Kelas IX")).toEqual([9]);
    expect(extractAllGradeLevels("Kelas VII (7)")).toEqual([7]);
    expect(extractAllGradeLevels("Semua Tingkat SMP (VII - IX)")).toEqual([7, 8, 9]);
    expect(extractAllGradeLevels("Algoritma & Struktur Data / Informatika XII")).toEqual([12]);
  });

  it("extracts grade level correctly from Roman and Arabic notations", () => {
    expect(extractGradeLevel("Kelas VII (7)")).toBe(7);
    expect(extractGradeLevel("Kelas 7")).toBe(7);
    expect(extractGradeLevel("VII-A")).toBe(7);
    expect(extractGradeLevel("7-B")).toBe(7);
    expect(extractGradeLevel("SMPN 1 Cilegon (VII-A)")).toBe(7);

    expect(extractGradeLevel("Kelas VIII (8)")).toBe(8);
    expect(extractGradeLevel("VIII-B")).toBe(8);
    expect(extractGradeLevel("Kelas 8")).toBe(8);

    expect(extractGradeLevel("Kelas IX (9)")).toBe(9);
    expect(extractGradeLevel("IX-B")).toBe(9);
    expect(extractGradeLevel("SMPN 1 Cilegon (IX-A)")).toBe(9);

    expect(extractGradeLevel("SMAN 1 Jakarta (XII IPA)")).toBe(12);
    expect(extractGradeLevel("Kelas X (10)")).toBe(10);
    expect(extractGradeLevel("XI-MIPA-1")).toBe(11);
  });

  it("extracts sub-classes/sections correctly", () => {
    expect(extractSubClass("VII-A")).toBe("A");
    expect(extractSubClass("IX-B")).toBe("B");
    expect(extractSubClass("Kelas VII (7)")).toBeNull();
  });

  const baseExam: ExamItem = {
    id: "ex-eng-7",
    title: "Ujian Bahasa Inggris Kelas 7",
    level: "SMP",
    institution: "SMPN 1 Cilegon",
    className: "Kelas VII (7)",
    scheduleLabel: "AKTIF",
    durationMinutes: 90,
    proctoring: true,
    randomize: true,
    accessCode: "ENG-7",
    status: "Published",
    questions: [],
  };

  it("allows Grade 7 students to see Grade 7 exams", () => {
    // Ahmad Fauzan is in Grade 7 (VII-A) at SMPN 1 Cilegon
    const canSee = matchExamToStudent(baseExam, "SMPN 1 Cilegon (VII-A)");
    expect(canSee).toBe(true);
  });

  it("prevents Grade 9 and Grade 8 students from seeing Grade 7 exams", () => {
    // Kevin Ramadhan is in Grade 9 (IX-B) at SMPN 1 Cilegon
    const canKevinSee = matchExamToStudent(baseExam, "SMPN 1 Cilegon (IX-B)");
    expect(canKevinSee).toBe(false);

    // Intan Maharani is in Grade 9 (IX-A)
    const canIntanSee = matchExamToStudent(baseExam, "SMPN 1 Cilegon (IX-A)");
    expect(canIntanSee).toBe(false);

    // Gita Permata is in Grade 8 (VIII-B)
    const canGitaSee = matchExamToStudent(baseExam, "SMPN 1 Cilegon (VIII-B)");
    expect(canGitaSee).toBe(false);
  });

  it("allows all SMP students to see school-wide / multi-grade exams", () => {
    const allSmpExam: ExamItem = {
      ...baseExam,
      id: "ex-general-smp",
      className: "Semua Tingkat SMP (VII - IX)",
    };
    expect(matchExamToStudent(allSmpExam, "SMPN 1 Cilegon (VII-A)")).toBe(true);
    expect(matchExamToStudent(allSmpExam, "SMPN 1 Cilegon (IX-B)")).toBe(true);
    expect(matchExamToStudent(allSmpExam, "SMPN 1 Cilegon (VIII-B)")).toBe(true);
  });

  it("blocks students from other schools regardless of class", () => {
    expect(matchExamToStudent(baseExam, "SMPN 5 Bandung (VII-A)")).toBe(false);
    expect(matchExamToStudent(baseExam, "SMAN 1 Jakarta (XII IPA)")).toBe(false);
  });

  it("handles real exam list scenarios: ex-109, ex-101, and ex-301", () => {
    // ex-109: SMP Kelas IX (Ujian Tengah Semester IPA Terpadu)
    const ex109: ExamItem = {
      ...baseExam,
      id: "ex-109",
      title: "Ujian Tengah Semester IPA Terpadu",
      level: "SMP Kelas IX",
      className: undefined,
    };
    // Ahmad Fauzan (VII-A) must NOT see Grade IX exam
    expect(matchExamToStudent(ex109, "SMPN 1 Cilegon (VII-A)")).toBe(false);
    // Kevin Ramadhan (IX-B) MUST see Grade IX exam
    expect(matchExamToStudent(ex109, "SMPN 1 Cilegon (IX-B)")).toBe(true);

    // ex-101: SMP Kelas VII, VIII & IX (Asesmen Sumatif Matematika & Logika Digital)
    const ex101: ExamItem = {
      ...baseExam,
      id: "ex-101",
      title: "Asesmen Sumatif Matematika & Logika Digital",
      level: "SMP Kelas VII, VIII & IX",
      className: undefined,
    };
    // Visible to VII, VIII, and IX students
    expect(matchExamToStudent(ex101, "SMPN 1 Cilegon (VII-A)")).toBe(true);
    expect(matchExamToStudent(ex101, "SMPN 1 Cilegon (VIII-B)")).toBe(true);
    expect(matchExamToStudent(ex101, "SMPN 1 Cilegon (IX-B)")).toBe(true);

    // ex-301: Informatika XII
    const ex301: ExamItem = {
      ...baseExam,
      id: "ex-301",
      title: "Algoritma & Struktur Data / Informatika XII",
      level: "SMP, SMU/SMK & S1",
      className: undefined,
    };
    // Grade 7 student cannot see Grade 12 Informatika
    expect(matchExamToStudent(ex301, "SMPN 1 Cilegon (VII-A)")).toBe(false);
  });
});
