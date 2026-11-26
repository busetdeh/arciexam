import * as XLSX from "xlsx";
import type { ExamQuestion, QuestionOption } from "@/store/examStore";

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r\n|\n|\r/)[0] || "";
  const semicolons = (firstLine.match(/;/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  const tabs = (firstLine.match(/\t/g) || []).length;
  if (tabs > commas && tabs > semicolons) return "\t";
  if (semicolons > commas) return ";";
  return ",";
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseRowToQuestion(
  row: Record<string, string>,
  idx: number
): ExamQuestion | null {
  // Extract Prompt / Pertanyaan
  const prompt =
    row.pertanyaan ||
    row.soal ||
    row.prompt ||
    row.question ||
    row.teks_soal ||
    row.teks ||
    "";

  if (!prompt.trim()) return null;

  // Extract Question Type
  const rawType = (
    row.tipe ||
    row.type ||
    row.jenis ||
    row.jenis_soal ||
    ""
  ).toLowerCase();

  // Extract Options
  const optA = row.opsi_a || row.pilihan_a || row.a || "";
  const optB = row.opsi_b || row.pilihan_b || row.b || "";
  const optC = row.opsi_c || row.pilihan_c || row.c || "";
  const optD = row.opsi_d || row.pilihan_d || row.d || "";
  const optE = row.opsi_e || row.pilihan_e || row.e || "";

  const options: QuestionOption[] = [];
  if (optA.trim()) options.push({ id: "A", title: optA.trim(), desc: "" });
  if (optB.trim()) options.push({ id: "B", title: optB.trim(), desc: "" });
  if (optC.trim()) options.push({ id: "C", title: optC.trim(), desc: "" });
  if (optD.trim()) options.push({ id: "D", title: optD.trim(), desc: "" });
  if (optE.trim()) options.push({ id: "E", title: optE.trim(), desc: "" });

  // Determine type
  let type: "pilihan-ganda" | "esai" | "numerik" = "pilihan-ganda";
  if (rawType.includes("esai") || rawType.includes("essay") || rawType.includes("uraian")) {
    type = "esai";
  } else if (rawType.includes("numerik") || rawType.includes("numeric") || rawType.includes("angka")) {
    type = "numerik";
  } else if (options.length === 0) {
    type = "esai";
  }

  // Extract Correct Key
  const rawKey = (
    row.kunci ||
    row.kunci_jawaban ||
    row.jawaban_benar ||
    row.answer ||
    row.key ||
    ""
  ).trim();

  let correctOption = rawKey.toUpperCase();
  if (type === "numerik") {
    correctOption = rawKey;
  } else if (type === "esai") {
    correctOption = "";
  } else if (!correctOption && options.length > 0) {
    correctOption = "A";
  }

  // Extract Points
  const rawPoints =
    row.poin || row.bobot || row.skor || row.points || row.score || "20";
  const points = Math.max(1, parseInt(String(rawPoints).replace(/[^\d]/g, ""), 10) || 20);

  const qId = `Q-IMP-${Date.now().toString(36)}-${idx + 1}`;

  return {
    id: qId,
    type,
    section: "HASIL IMPOR",
    prompt: prompt.trim(),
    points,
    correctOption,
    options,
  };
}

/**
 * Parse CSV text into array of ExamQuestion objects.
 * Handles comma and semicolon delimiters (typical for Excel ID locale).
 */
export function parseQuestionsFromCsv(csvText: string): ExamQuestion[] {
  const lines = csvText.split(/\r\n|\n|\r/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const delimiter = detectDelimiter(csvText);
  const headers = splitCsvLine(lines[0], delimiter).map(normalizeHeader);

  const questions: ExamQuestion[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i], delimiter);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] || "";
    });

    const parsed = parseRowToQuestion(row, i);
    if (parsed) {
      questions.push(parsed);
    }
  }

  return questions;
}

/**
 * Parse Excel file buffer (.xlsx, .xls) into array of ExamQuestion objects.
 */
export function parseQuestionsFromWorkbook(buffer: ArrayBuffer): ExamQuestion[] {
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];

  const sheet = wb.Sheets[sheetName];
  const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
    defval: "",
  });

  const questions: ExamQuestion[] = [];

  rawRows.forEach((r, idx) => {
    const row: Record<string, string> = {};
    Object.keys(r).forEach((k) => {
      row[normalizeHeader(k)] = String(r[k] ?? "").trim();
    });

    const parsed = parseRowToQuestion(row, idx);
    if (parsed) {
      questions.push(parsed);
    }
  });

  return questions;
}

/**
 * Standard CSV Template Content for Indonesian teachers.
 */
export function generateQuestionCsvTemplate(): string {
  const rows = [
    [
      "No",
      "Pertanyaan",
      "Tipe",
      "Opsi_A",
      "Opsi_B",
      "Opsi_C",
      "Opsi_D",
      "Opsi_E",
      "Kunci",
      "Poin",
      "Pembahasan",
    ],
    [
      "1",
      "Hasil dari 15 x (8 + 2) : 5 adalah...",
      "Pilihan Ganda",
      "30",
      "25",
      "20",
      "15",
      "",
      "A",
      "20",
      "15 x 10 : 5 = 150 : 5 = 30",
    ],
    [
      "2",
      "Komponen komputer yang berfungsi sebagai otak pemrosesan data utama adalah...",
      "Pilihan Ganda",
      "RAM",
      "CPU / Processor",
      "Harddisk",
      "Motherboard",
      "Power Supply",
      "B",
      "20",
      "CPU (Central Processing Unit) memproses instruksi aritmatika dan logika.",
    ],
    [
      "3",
      "Berapa jumlah sudut siku-siku pada bangun persegi?",
      "Numerik",
      "",
      "",
      "",
      "",
      "",
      "4",
      "20",
      "Persegi memiliki 4 sudut yang masing-masing berukuran 90 derajat.",
    ],
    [
      "4",
      "Jelaskan perbedaan mendasar antara fotosintesis dan respirasi seluler pada tumbuhan!",
      "Esai",
      "",
      "",
      "",
      "",
      "",
      "",
      "20",
      "Koreksi manual oleh guru.",
    ],
    [
      "5",
      "Manakah dari pernyataan berikut yang sesuai dengan Hukum Newton I?",
      "Pilihan Ganda",
      "Benda diam akan tetap diam jika resultan gaya nol",
      "Gaya berbanding lurus dengan percepatan",
      "Gaya aksi sama dengan gaya reaksi",
      "Massa benda selalu berubah di luar angkasa",
      "",
      "A",
      "20",
      "Hukum I Newton menyatakan kelembaman (inersia).",
    ],
  ];

  return rows
    .map((row) =>
      row
        .map((val) => {
          if (val.includes(",") || val.includes('"') || val.includes("\n")) {
            return `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        })
        .join(",")
    )
    .join("\r\n");
}

/**
 * Generate Excel (.xlsx) Blob for downloading template.
 */
export function generateQuestionExcelTemplate(): Blob {
  const data = [
    {
      No: 1,
      Pertanyaan: "Hasil dari 15 x (8 + 2) : 5 adalah...",
      Tipe: "Pilihan Ganda",
      Opsi_A: "30",
      Opsi_B: "25",
      Opsi_C: "20",
      Opsi_D: "15",
      Opsi_E: "",
      Kunci: "A",
      Poin: 20,
      Pembahasan: "15 x 10 : 5 = 150 : 5 = 30",
    },
    {
      No: 2,
      Pertanyaan: "Komponen komputer yang berfungsi sebagai otak pemrosesan data utama adalah...",
      Tipe: "Pilihan Ganda",
      Opsi_A: "RAM",
      Opsi_B: "CPU / Processor",
      Opsi_C: "Harddisk",
      Opsi_D: "Motherboard",
      Opsi_E: "Power Supply",
      Kunci: "B",
      Poin: 20,
      Pembahasan: "CPU (Central Processing Unit) memproses instruksi aritmatika dan logika.",
    },
    {
      No: 3,
      Pertanyaan: "Berapa jumlah sudut siku-siku pada bangun persegi?",
      Tipe: "Numerik",
      Opsi_A: "",
      Opsi_B: "",
      Opsi_C: "",
      Opsi_D: "",
      Opsi_E: "",
      Kunci: "4",
      Poin: 20,
      Pembahasan: "Persegi memiliki 4 sudut siku-siku.",
    },
    {
      No: 4,
      Pertanyaan: "Jelaskan perbedaan mendasar antara fotosintesis dan respirasi seluler pada tumbuhan!",
      Tipe: "Esai",
      Opsi_A: "",
      Opsi_B: "",
      Opsi_C: "",
      Opsi_D: "",
      Opsi_E: "",
      Kunci: "",
      Poin: 20,
      Pembahasan: "Koreksi manual oleh guru.",
    },
    {
      No: 5,
      Pertanyaan: "Manakah dari pernyataan berikut yang sesuai dengan Hukum Newton I?",
      Tipe: "Pilihan Ganda",
      Opsi_A: "Benda diam akan tetap diam jika resultan gaya nol",
      Opsi_B: "Gaya berbanding lurus dengan percepatan",
      Opsi_C: "Gaya aksi sama dengan gaya reaksi",
      Opsi_D: "Massa benda selalu berubah di luar angkasa",
      Opsi_E: "",
      Kunci: "A",
      Poin: 20,
      Pembahasan: "Hukum I Newton menyatakan sifat kelembaman.",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Template_Soal");

  const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([wbout], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/**
 * Triggers instant browser download of Question CSV template.
 */
export function downloadQuestionTemplateCsv(filename = "template-impor-soal-ujian.csv") {
  const content = generateQuestionCsvTemplate();
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Triggers instant browser download of Question Excel (.xlsx) template.
 */
export function downloadQuestionTemplateExcel(filename = "template-impor-soal-ujian.xlsx") {
  const blob = generateQuestionExcelTemplate();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
