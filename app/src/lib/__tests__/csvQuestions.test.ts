import { describe, expect, it } from "vitest";
import {
  parseQuestionsFromCsv,
  generateQuestionCsvTemplate,
} from "../csvQuestions";

describe("parseQuestionsFromCsv", () => {
  it("parses valid comma-delimited question CSV", () => {
    const csv = `No,Pertanyaan,Tipe,Opsi_A,Opsi_B,Opsi_C,Opsi_D,Kunci,Poin
1,Hasil 2 + 2 adalah?,Pilihan Ganda,3,4,5,6,B,25
2,Ibukota Indonesia?,Pilihan Ganda,Jakarta,Bandung,Surabaya,Medan,A,25`;

    const res = parseQuestionsFromCsv(csv);
    expect(res).toHaveLength(2);
    expect(res[0].prompt).toBe("Hasil 2 + 2 adalah?");
    expect(res[0].type).toBe("pilihan-ganda");
    expect(res[0].options).toHaveLength(4);
    expect(res[0].correctOption).toBe("B");
    expect(res[0].points).toBe(25);

    expect(res[1].correctOption).toBe("A");
  });

  it("handles semicolon-delimited CSV (Indonesian Excel standard)", () => {
    const csv = `No;Pertanyaan;Tipe;Opsi_A;Opsi_B;Opsi_C;Opsi_D;Kunci;Poin
1;Berapa 10 x 10?;Pilihan Ganda;100;200;300;400;A;20
2;Berapa sudut segitiga?;Numerik;;;;;180;20`;

    const res = parseQuestionsFromCsv(csv);
    expect(res).toHaveLength(2);
    expect(res[0].correctOption).toBe("A");
    expect(res[1].type).toBe("numerik");
    expect(res[1].correctOption).toBe("180");
  });

  it("detects essay questions without choices", () => {
    const csv = `No,Pertanyaan,Tipe,Opsi_A,Opsi_B,Opsi_C,Opsi_D,Kunci,Poin
1,Jelaskan proses siklus air!,Esai,,,,, ,20`;

    const res = parseQuestionsFromCsv(csv);
    expect(res).toHaveLength(1);
    expect(res[0].type).toBe("esai");
    expect(res[0].correctOption).toBe("");
  });

  it("generates non-empty valid template", () => {
    const tpl = generateQuestionCsvTemplate();
    expect(tpl).toContain("Pertanyaan");
    expect(tpl).toContain("Pilihan Ganda");
    const parsed = parseQuestionsFromCsv(tpl);
    expect(parsed.length).toBeGreaterThan(0);
  });
});
