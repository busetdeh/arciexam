export type UiUserRole =
  | "Siswa / Mahasiswa"
  | "Guru / Dosen"
  | "Pengawas"
  | "Admin Institusi";

export interface ParsedCsvUser {
  name: string;
  email: string;
  role: UiUserRole;
  unit: string;
  className?: string;
  password: string;
}

export function normalizeRoleLabel(raw: string): UiUserRole {
  const val = raw.trim().toLowerCase();
  if (val.includes("guru") || val.includes("dosen") || val.includes("teacher") || val.includes("instructor")) {
    return "Guru / Dosen";
  }
  if (val.includes("pengawas") || val.includes("proctor")) {
    return "Pengawas";
  }
  if (val.includes("operator") || val.includes("admin")) {
    return "Admin Institusi";
  }
  return "Siswa / Mahasiswa";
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

export function parseUsersCsv(csvText: string): ParsedCsvUser[] {
  const clean = csvText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const firstCols = splitCsvLine(lines[0], delimiter).map((c) => c.toLowerCase());

  const hasHeader =
    firstCols.some((c) => c.includes("email")) ||
    firstCols.some((c) => c.includes("nama") || c.includes("name"));

  const colIdx = {
    name: hasHeader
      ? firstCols.findIndex((c) => c.includes("nama") || c.includes("name"))
      : 0,
    email: hasHeader ? firstCols.findIndex((c) => c.includes("email")) : 1,
    role: hasHeader
      ? firstCols.findIndex((c) => c.includes("role") || c.includes("peran"))
      : 2,
    unit: hasHeader
      ? firstCols.findIndex(
          (c) =>
            c.includes("unit") ||
            c.includes("sekolah") ||
            c.includes("institusi")
        )
      : 3,
    className: hasHeader
      ? firstCols.findIndex((c) => c.includes("kelas") || c.includes("class"))
      : -1,
    password: hasHeader
      ? firstCols.findIndex((c) => c.includes("pass") || c.includes("sandi"))
      : 4,
  };

  const startRow = hasHeader ? 1 : 0;
  const users: ParsedCsvUser[] = [];

  for (let r = startRow; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const name = (cols[colIdx.name >= 0 ? colIdx.name : 0] ?? "").trim();
    const email = (cols[colIdx.email >= 0 ? colIdx.email : 1] ?? "").trim();
    const roleRaw = cols[colIdx.role >= 0 ? colIdx.role : 2] ?? "Siswa";
    const baseUnit = (
      cols[colIdx.unit >= 0 ? colIdx.unit : 3] ?? "Institusi"
    ).trim();
    const className =
      colIdx.className >= 0 ? (cols[colIdx.className] ?? "").trim() : "";
    const password = (
      cols[colIdx.password >= 0 ? colIdx.password : 4] ?? "Password123!"
    ).trim();

    if (!name || !email || !email.includes("@")) continue;

    const cleanClass = className && className !== "-" ? className : "";
    const unit =
      cleanClass && !baseUnit.includes(cleanClass)
        ? `${baseUnit || "Institusi"} (${cleanClass})`
        : baseUnit || "Institusi";

    users.push({
      name,
      email,
      role: normalizeRoleLabel(roleRaw),
      unit,
      ...(cleanClass ? { className: cleanClass } : {}),
      password: password.length >= 6 ? password : "Password123!",
    });
  }

  return users;
}

export const SAMPLE_USERS_CSV =
  "nama,email,peran,sekolah,sandi\n" +
  "Andi Wijaya,andi@siswa.sch.id,Siswa,SMAN 1 Jakarta,Password123!\n" +
  "Siti Rahma S.Pd,siti.guru@sman1.sch.id,Guru,SMAN 1 Jakarta,Password123!\n" +
  "Dedi Operator,dedi.operator@sman1.sch.id,Operator,SMAN 1 Jakarta,Password123!\n" +
  "Rina Pengawas,rina.proctor@arci.id,Pengawas,Tim Pengawas Pusat,Password123!\n";
