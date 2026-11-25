import { describe, expect, it } from "vitest";
import { normalizeRoleLabel, parseUsersCsv, SAMPLE_USERS_CSV } from "../csvUsers";

describe("CSV users parser", () => {
  it("normalizes Indonesian and English roles accurately", () => {
    expect(normalizeRoleLabel("Siswa")).toBe("Siswa / Mahasiswa");
    expect(normalizeRoleLabel("Guru / Dosen")).toBe("Guru / Dosen");
    expect(normalizeRoleLabel("Operator Sekolah")).toBe("Admin Institusi");
    expect(normalizeRoleLabel("Pengawas")).toBe("Pengawas");
  });

  it("parses sample CSV with header into 4 typed user records", () => {
    const parsed = parseUsersCsv(SAMPLE_USERS_CSV);
    expect(parsed).toHaveLength(4);
    expect(parsed[0].role).toBe("Siswa / Mahasiswa");
    expect(parsed[1].role).toBe("Guru / Dosen");
    expect(parsed[2].role).toBe("Admin Institusi");
    expect(parsed[3].role).toBe("Pengawas");
  });

  it("supports semicolon delimiter and quoted fields", () => {
    const csv = 'nama;email;peran;sekolah;sandi\n"Budi, S.Pd";budi@sch.id;Guru;"SMAN 2, Bandung";Rahasia123';
    const parsed = parseUsersCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe("Budi, S.Pd");
    expect(parsed[0].unit).toBe("SMAN 2, Bandung");
    expect(parsed[0].password).toBe("Rahasia123");
  });
});
