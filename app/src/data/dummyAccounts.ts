export interface DummyAccount {
  id: string;
  name: string;
  email: string;
  password: string;
  role: "mahasiswa" | "dosen" | "proctor" | "admin";
  roleLabel: "Siswa / Mahasiswa" | "Guru / Dosen" | "Pengawas" | "Admin Institusi";
  unit: string;
  identifier: string;
  route: string;
}

export const DUMMY_ACCOUNTS: DummyAccount[] = [
  // Pelajar (SMP, SMA, SMK, Perguruan Tinggi)
  {
    id: "pelajar-smp-cilegon",
    name: "Ahmad Fauzan",
    email: "ahmad.siswa@smpn1cilegon.sch.id",
    password: "Password123!",
    role: "mahasiswa",
    roleLabel: "Siswa / Mahasiswa",
    unit: "SMPN 1 Cilegon (VII-A)",
    identifier: "NISN: 0098765431",
    route: "/student",
  },
  {
    id: "pelajar-sma",
    name: "M. Rayhan Al-Farisi",
    email: "rayhan@siswa.sch.id",
    password: "Password123!",
    role: "mahasiswa",
    roleLabel: "Siswa / Mahasiswa",
    unit: "SMAN 1 Jakarta (XII IPA)",
    identifier: "NISN: 0084521099",
    route: "/student",
  },
  {
    id: "pelajar-smp",
    name: "Bagus Pratama",
    email: "bagus@smpn5.sch.id",
    password: "Password123!",
    role: "mahasiswa",
    roleLabel: "Siswa / Mahasiswa",
    unit: "SMPN 5 Bandung (IX-A)",
    identifier: "NISN: 0091124501",
    route: "/student",
  },
  {
    id: "pelajar-smk",
    name: "Dewi Lestari",
    email: "dewi@smkn2.sch.id",
    password: "Password123!",
    role: "mahasiswa",
    roleLabel: "Siswa / Mahasiswa",
    unit: "SMKN 2 Surabaya (XII RPL)",
    identifier: "NISN: 0078821104",
    route: "/student",
  },
  {
    id: "pelajar-pt",
    name: "Siti Aisyah Putri",
    email: "aisyah@mhs.ui.ac.id",
    password: "Password123!",
    role: "mahasiswa",
    roleLabel: "Siswa / Mahasiswa",
    unit: "Universitas Indonesia (S1)",
    identifier: "NIM: 2209106011",
    route: "/student",
  },

  // Guru / Dosen
  {
    id: "guru-sma",
    name: "Agus Salim, S.Pd.",
    email: "agus.salim@sman1.sch.id",
    password: "Password123!",
    role: "dosen",
    roleLabel: "Guru / Dosen",
    unit: "SMAN 1 Jakarta (Matematika)",
    identifier: "NUPTK: 4532761662",
    route: "/instructor",
  },
  {
    id: "dosen-pt",
    name: "Dr. Ratna Dewi, M.Kom.",
    email: "ratna.dewi@institusi.ac.id",
    password: "Password123!",
    role: "dosen",
    roleLabel: "Guru / Dosen",
    unit: "Fakultas Ilmu Komputer",
    identifier: "NIDN: 0014088702",
    route: "/instructor",
  },

  // Pengawas (Proctor)
  {
    id: "proctor-cilegon",
    name: "Hendra Wijaya, S.Kom.",
    email: "hendra.proctor@smpn1cilegon.sch.id",
    password: "Password123!",
    role: "proctor",
    roleLabel: "Pengawas",
    unit: "SMPN 1 Cilegon",
    identifier: "Proctor ID: PRC-8842",
    route: "/proctor",
  },
  {
    id: "proctor-1",
    name: "Hendra Wijaya, S.Kom.",
    email: "hendra.proctor@arci.id",
    password: "Password123!",
    role: "proctor",
    roleLabel: "Pengawas",
    unit: "Tim Integritas Pusat",
    identifier: "Proctor ID: PRC-8842",
    route: "/proctor",
  },
  {
    id: "proctor-2",
    name: "Nadia Kusuma, S.Psi.",
    email: "nadia.proctor@arci.id",
    password: "Password123!",
    role: "proctor",
    roleLabel: "Pengawas",
    unit: "Pengawas Ujian Nasional",
    identifier: "Proctor ID: PRC-9104",
    route: "/proctor",
  },

  // Admin Institusi
  {
    id: "admin-1",
    name: "Budi Santoso, M.T.",
    email: "admin@arci.id",
    password: "Password123!",
    role: "admin",
    roleLabel: "Admin Institusi",
    unit: "Superadmin SMP/SMU/SMK & PT",
    identifier: "Admin ID: ADM-001",
    route: "/admin",
  },
  {
    id: "admin-2",
    name: "Rina Marlina, S.E.",
    email: "operator@sman1.sch.id",
    password: "Password123!",
    role: "admin",
    roleLabel: "Admin Institusi",
    unit: "Operator Dapodik SMAN 1",
    identifier: "Admin ID: ADM-014",
    route: "/admin",
  },
];
