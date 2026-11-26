"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAdminNav, getAdminRoleLabel } from "@/app/admin/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";

interface InstitutionRow {
  id: string;
  name: string;
  level: "SMP" | "SMA/SMU" | "SMK" | "Perguruan Tinggi" | "Lainnya";
  npsn: string;
  city: string;
  address: string;
  contact_email: string;
  status: "Aktif" | "Nonaktif";
  plan_name?: string;
  created_at: string;
}

export default function AdminInstitutionsPage() {
  const { profile } = useAuthUser(
    "Guntur (Root / Owner)",
    "Superadmin • ARCI EXAM Pusat"
  );

  const [institutions, setInstitutions] = useState<InstitutionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [canMultiSchool, setCanMultiSchool] = useState(false);
  const [activePlan, setActivePlan] = useState<string>("");
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState("Semua");

  // Create form state
  const [name, setName] = useState("");
  const [level, setLevel] = useState<InstitutionRow["level"]>("SMA/SMU");
  const [selectedPlan, setSelectedPlan] = useState("Starter Ujian Sekolah");
  const [invoiceStatus, setInvoiceStatus] = useState<"Lunas" | "Belum Lunas">(
    "Lunas"
  );
  const [npsn, setNpsn] = useState("");
  const [city, setCity] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [address, setAddress] = useState("");
  const [createAdmin, setCreateAdmin] = useState(true);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("Password123!");
  const [saving, setSaving] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<InstitutionRow>>({});

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/institutions")
      .then((res) => res.json())
      .then(
        (data: {
          institutions?: InstitutionRow[];
          tableMissing?: boolean;
          canMultiSchool?: boolean;
          activePlan?: string;
        }) => {
          if (!active) return;
          setTableMissing(Boolean(data.tableMissing));
          setCanMultiSchool(Boolean(data.canMultiSchool));
          setActivePlan(data.activePlan ?? "");
          if (Array.isArray(data.institutions)) {
            setInstitutions(data.institutions);
          }
        }
      )
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setBanner(null);
    setSaving(true);

    try {
      const res = await fetch("/api/admin/institutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          level,
          npsn: npsn.trim(),
          city: city.trim(),
          address: address.trim(),
          contactEmail: contactEmail.trim(),
          selectedPlan,
          invoiceStatus,
          createAdmin,
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        institution?: InstitutionRow;
        createdAdmin?: { email: string; name: string } | null;
        adminWarning?: string | null;
      };
      if (!res.ok || !data.institution) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal menambah sekolah baru.",
        });
        setSaving(false);
        return;
      }

      setInstitutions((prev) => [data.institution!, ...prev]);
      setName("");
      setNpsn("");
      setCity("");
      setContactEmail("");
      setAddress("");
      setAdminName("");
      setAdminEmail("");

      setBanner({
        type: data.adminWarning ? "err" : "ok",
        text: data.adminWarning
          ? data.adminWarning
          : data.createdAdmin
          ? `Sekolah "${data.institution.name}" dan Admin Sekolah (${data.createdAdmin.email}) berhasil dibuat.`
          : `Sekolah "${data.institution.name}" berhasil ditambahkan.`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Gagal menghubungi server saat menambah sekolah.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(id: string) {
    setBanner(null);
    try {
      const res = await fetch("/api/admin/institutions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name: editDraft.name,
          level: editDraft.level,
          npsn: editDraft.npsn,
          city: editDraft.city,
          address: editDraft.address,
          contactEmail: editDraft.contact_email,
          plan_name: editDraft.plan_name,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        institution?: InstitutionRow;
      };
      if (!res.ok || !data.institution) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal memperbarui data sekolah.",
        });
        return;
      }
      setInstitutions((prev) =>
        prev.map((row) => (row.id === id ? data.institution! : row))
      );
      setEditingId(null);
      setBanner({ type: "ok", text: "Data sekolah berhasil diperbarui." });
    } catch {
      setBanner({ type: "err", text: "Gagal menghubungi server." });
    }
  }

  async function handleToggleStatus(inst: InstitutionRow) {
    const nextStatus = inst.status === "Aktif" ? "Nonaktif" : "Aktif";
    const res = await fetch("/api/admin/institutions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: inst.id, status: nextStatus }),
    });
    const data = (await res.json()) as {
      error?: string;
      institution?: InstitutionRow;
    };
    if (!res.ok || !data.institution) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal mengubah status sekolah.",
      });
      return;
    }
    setInstitutions((prev) =>
      prev.map((row) => (row.id === inst.id ? data.institution! : row))
    );
  }

  async function handleDelete(inst: InstitutionRow) {
    if (!window.confirm(`Hapus sekolah "${inst.name}"?`)) return;
    const res = await fetch(
      `/api/admin/institutions?id=${encodeURIComponent(inst.id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal menghapus sekolah.",
      });
      return;
    }
    setInstitutions((prev) => prev.filter((r) => r.id !== inst.id));
    setBanner({ type: "ok", text: `Sekolah "${inst.name}" telah dihapus.` });
  }

  const filtered = institutions.filter((inst) => {
    const q = query.toLowerCase();
    const matchQ =
      inst.name.toLowerCase().includes(q) ||
      inst.npsn.toLowerCase().includes(q) ||
      inst.city.toLowerCase().includes(q);
    const matchLevel = levelFilter === "Semua" || inst.level === levelFilter;
    return matchQ && matchLevel;
  });

  return (
    <DashboardShell
      roleLabel={getAdminRoleLabel(profile)}
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={getAdminNav(profile)}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Manajemen Sekolah, Kampus &amp; Admin Institusi
            </h1>
            <p className="font-body-md text-on-surface-variant">
              {canMultiSchool
                ? "Tambah, edit, atau nonaktifkan sekolah/kampus baru sekaligus membuat akun Admin Sekolah terkait."
                : "Kelola data sekolah, siswa, guru, dan operator untuk institusi Anda."}
            </p>
          </div>
          <Link
            href="/admin"
            className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold"
          >
            ← Kembali ke Dasbor
          </Link>
        </div>

        {tableMissing && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
            Tabel <code>public.institutions</code> belum dibuat di Supabase.
            Jalankan ulang bagian <code>INSTITUTIONS</code> pada{" "}
            <code>app/supabase/schema.sql</code> di SQL Editor Supabase Anda.
          </div>
        )}

        {banner && (
          <div
            className={`p-3.5 rounded-xl text-xs font-semibold ${
              banner.type === "ok"
                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                : "bg-error-container text-on-error-container"
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Create Institution + Optional School Admin (Only Root Owner or Enterprise Multi-School) */}
        {!loading && !canMultiSchool && (
          <section className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed text-[11px] font-bold">
                  Paket Aktif: {activePlan || "Standar"}
                </span>
                <span className="text-xs font-semibold text-primary">
                  Mode Sekolah Tunggal
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                Penambahan sekolah baru (Multi-School) hanya tersedia untuk akun{" "}
                <strong>Paket Enterprise</strong>. Klik{" "}
                <strong>Detail &amp; Siswa</strong> di bawah untuk mengelola
                siswa, guru, pengawas, dan operator sekolah Anda.
              </p>
            </div>
          </section>
        )}

        {canMultiSchool && (
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <h2 className="font-headline-sm text-primary font-bold">
            Daftarkan Sekolah / Institusi Baru
          </h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama Sekolah / Kampus (cth: SMAN 2 Bandung)"
                className="px-3.5 py-2.5 rounded-lg bg-surface-container-low text-sm"
              />
              <select
                value={level}
                onChange={(e) =>
                  setLevel(e.target.value as InstitutionRow["level"])
                }
                className="px-3.5 py-2.5 rounded-lg bg-surface-container-low text-sm"
              >
                <option value="SMP">SMP</option>
                <option value="SMA/SMU">SMA / SMU</option>
                <option value="SMK">SMK</option>
                <option value="Perguruan Tinggi">Perguruan Tinggi</option>
                <option value="Lainnya">Lainnya</option>
              </select>
              <input
                type="text"
                value={npsn}
                onChange={(e) => setNpsn(e.target.value)}
                placeholder="NPSN / Kode PT (Opsional)"
                className="px-3.5 py-2.5 rounded-lg bg-surface-container-low text-sm font-mono"
              />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Kota / Kabupaten"
                className="px-3.5 py-2.5 rounded-lg bg-surface-container-low text-sm"
              />
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="Email Resmi Sekolah (Opsional)"
                className="px-3.5 py-2.5 rounded-lg bg-surface-container-low text-sm"
              />
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Alamat Singkat (Opsional)"
                className="px-3.5 py-2.5 rounded-lg bg-surface-container-low text-sm"
              />
            </div>

            {/* Paket Langganan & Status Tagihan Awal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-surface-container-low border border-secondary/20">
              <div className="space-y-1">
                <label className="text-xs font-bold text-primary">
                  Paket Langganan Sekolah (Mempengaruhi Fitur &amp; Kuota)
                </label>
                <select
                  value={selectedPlan}
                  onChange={(e) => setSelectedPlan(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-lowest text-sm font-semibold"
                >
                  <option value="Starter Ujian Sekolah">
                    Starter Ujian Sekolah — Rp 750.000 / bln (Kuota 150 Siswa • CBT Standar)
                  </option>
                  <option value="Pro Ujian + AI Proctoring">
                    Pro Ujian + AI Proctoring — Rp 1.750.000 / bln (Kuota 500 Siswa • AI Proctoring)
                  </option>
                  <option value="Enterprise Kampus & Dinas">
                    Enterprise Kampus &amp; Dinas — Rp 7.500.000 / smt (Kuota 3.000 Siswa • Multi-Sekolah)
                  </option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-primary">
                  Status Paket / Tagihan Pertama
                </label>
                <select
                  value={invoiceStatus}
                  onChange={(e) =>
                    setInvoiceStatus(e.target.value as "Lunas" | "Belum Lunas")
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-lowest text-sm font-semibold"
                >
                  <option value="Lunas">Lunas (Langsung Aktif Penuh)</option>
                  <option value="Belum Lunas">
                    Belum Lunas (Trial / Menunggu Pembayaran)
                  </option>
                </select>
              </div>

              <div className="sm:col-span-2 pt-1 text-xs text-on-surface-variant flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-secondary">
                  info
                </span>
                {selectedPlan.includes("Enterprise") ? (
                  <span>
                    <strong>Paket Enterprise:</strong> Mengaktifkan fitur{" "}
                    <strong>Multi-Sekolah / Multi-Fakultas</strong>, kuota 3.000
                    siswa, dan seluruh fitur AI Proctoring.
                  </span>
                ) : selectedPlan.includes("Pro") ? (
                  <span>
                    <strong>Paket Pro:</strong> Mengaktifkan AI Proctoring Live,
                    kamera + VAD audio, dan kuota 500 siswa (Mode Sekolah
                    Tunggal).
                  </span>
                ) : (
                  <span>
                    <strong>Paket Starter:</strong> Ujian CBT terjadwal, bank
                    soal, dan kuota 150 siswa (Mode Sekolah Tunggal).
                  </span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
              <label className="flex items-center gap-2 text-sm font-bold text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={createAdmin}
                  onChange={(e) => setCreateAdmin(e.target.checked)}
                  className="w-4 h-4 accent-secondary"
                />
                <span>Sekaligus Buat Akun Admin / Operator Sekolah Baru</span>
              </label>

              {createAdmin && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    required={createAdmin}
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Nama Lengkap Admin Sekolah"
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest text-sm"
                  />
                  <input
                    required={createAdmin}
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="Email Admin Sekolah"
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest text-sm"
                  />
                  <input
                    required={createAdmin}
                    minLength={6}
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Sandi Awal Admin (min 6)"
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest text-sm"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "+ Simpan Sekolah Baru"}
              </button>
            </div>
          </form>
        </section>
        )}

        {/* Institution Directory */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-sm text-primary font-bold">
              Daftar Sekolah &amp; Institusi ({filtered.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama, NPSN, atau kota..."
                className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm"
              />
              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm"
              >
                <option value="Semua">Semua Jenjang</option>
                <option value="SMP">SMP</option>
                <option value="SMA/SMU">SMA/SMU</option>
                <option value="SMK">SMK</option>
                <option value="Perguruan Tinggi">Perguruan Tinggi</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-on-surface-variant py-4">
              Memuat daftar sekolah dari Supabase...
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-on-surface-variant py-4">
              Belum ada sekolah terdaftar. Gunakan formulir di atas untuk
              menambahkan sekolah baru.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-xs uppercase text-on-surface-variant">
                    <th className="py-3 pr-3">Nama Sekolah / Kampus</th>
                    <th className="py-3 pr-3">Jenjang</th>
                    <th className="py-3 pr-3">Paket Langganan</th>
                    <th className="py-3 pr-3">NPSN / Kode</th>
                    <th className="py-3 pr-3">Kota &amp; Kontak</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/20">
                  {filtered.map((inst) => {
                    const isEditing = editingId === inst.id;
                    return (
                      <tr key={inst.id}>
                        <td className="py-3 pr-3">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editDraft.name ?? ""}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  name: e.target.value,
                                }))
                              }
                              className="px-2 py-1 rounded bg-surface-container-low text-xs w-full"
                            />
                          ) : (
                            <div className="font-semibold text-primary">
                              {inst.name}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs">
                          {isEditing ? (
                            <select
                              value={editDraft.level ?? inst.level}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  level: e.target
                                    .value as InstitutionRow["level"],
                                }))
                              }
                              className="px-2 py-1 rounded bg-surface-container-low text-xs"
                            >
                              <option value="SMP">SMP</option>
                              <option value="SMA/SMU">SMA/SMU</option>
                              <option value="SMK">SMK</option>
                              <option value="Perguruan Tinggi">
                                Perguruan Tinggi
                              </option>
                              <option value="Lainnya">Lainnya</option>
                            </select>
                          ) : (
                            inst.level
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs">
                          {isEditing && canMultiSchool ? (
                            <select
                              value={editDraft.plan_name ?? inst.plan_name ?? "Starter Ujian Sekolah"}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  plan_name: e.target.value,
                                }))
                              }
                              className="px-2 py-1 rounded bg-surface-container-low text-xs"
                            >
                              <option value="Starter Ujian Sekolah">Starter Ujian Sekolah</option>
                              <option value="Pro Ujian + AI Proctoring">Pro Ujian + AI Proctoring</option>
                              <option value="Enterprise Kampus & Dinas">Enterprise Kampus & Dinas</option>
                            </select>
                          ) : (
                            <span
                              className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
                                (inst.plan_name ?? "")
                                  .toLowerCase()
                                  .includes("enterprise")
                                  ? "bg-primary-container text-on-primary-container"
                                  : (inst.plan_name ?? "")
                                      .toLowerCase()
                                      .includes("pro")
                                  ? "bg-secondary-fixed text-on-secondary-fixed"
                                  : "bg-surface-container-high text-on-surface"
                              }`}
                            >
                              {inst.plan_name || "Starter Ujian Sekolah"}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editDraft.npsn ?? ""}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  npsn: e.target.value,
                                }))
                              }
                              className="px-2 py-1 rounded bg-surface-container-low text-xs w-24"
                            />
                          ) : (
                            inst.npsn || "—"
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs text-on-surface-variant">
                          {isEditing ? (
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={editDraft.city ?? ""}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    city: e.target.value,
                                  }))
                                }
                                placeholder="Kota"
                                className="px-2 py-1 rounded bg-surface-container-low text-xs w-28"
                              />
                              <input
                                type="email"
                                value={editDraft.contact_email ?? ""}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    contact_email: e.target.value,
                                  }))
                                }
                                placeholder="Email"
                                className="px-2 py-1 rounded bg-surface-container-low text-xs w-36"
                              />
                            </div>
                          ) : (
                            <>
                              <div>{inst.city || "—"}</div>
                              {inst.contact_email && (
                                <div className="text-[11px]">
                                  {inst.contact_email}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(inst)}
                            className={`px-2.5 py-0.5 rounded text-xs font-bold ${
                              inst.status === "Aktif"
                                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                : "bg-error-container text-on-error-container"
                            }`}
                          >
                            {inst.status}
                          </button>
                        </td>
                        <td className="py-3">
                          <div className="flex items-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEdit(inst.id)}
                                  className="px-2 py-1 rounded bg-primary text-on-primary text-[11px] font-bold"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-2 py-1 rounded bg-surface-container text-[11px] font-semibold"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <>
                                <Link
                                  href={`/admin/institutions/${inst.id}`}
                                  className="px-2.5 py-1 rounded bg-secondary text-on-secondary text-[11px] font-bold hover:opacity-90"
                                >
                                  Detail
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(inst.id);
                                    setEditDraft(inst);
                                  }}
                                  className="px-2 py-1 rounded bg-surface-container hover:bg-surface-container-high text-primary text-[11px] font-semibold"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(inst)}
                                  className="px-2 py-1 rounded bg-error-container text-on-error-container hover:opacity-80 text-[11px] font-semibold"
                                >
                                  Hapus
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
