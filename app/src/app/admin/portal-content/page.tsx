"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";

const ADMIN_NAV: NavItem[] = [
  { label: "Dasbor Admin", href: "/admin", icon: "dashboard" },
  { label: "Sekolah & Institusi", href: "/admin/institutions", icon: "apartment" },
  { label: "Paket Harga", href: "/admin/pricing", icon: "sell" },
  { label: "Tagihan & Reporting", href: "/admin/billing", icon: "receipt_long" },
  { label: "Konten Portal", href: "/admin/portal-content", icon: "web" },
  { label: "Pengaturan & Integrasi", href: "/admin/settings", icon: "settings" },
];

type PortalSection = "hero" | "announcement" | "feature" | "pricing" | "faq";

interface PortalContentRow {
  id: string;
  section: PortalSection;
  slug: string;
  title: string;
  subtitle: string;
  body: string;
  badge: string;
  cta_label: string;
  cta_href: string;
  sort_order: number;
  is_published: boolean;
}

export default function AdminPortalContentPage() {
  const { profile } = useAuthUser(
    "Guntur (Root / Owner)",
    "Superadmin • ARCI EXAM Pusat"
  );

  const [contents, setContents] = useState<PortalContentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [sectionFilter, setSectionFilter] = useState("Semua");

  // Create form state
  const [section, setSection] = useState<PortalSection>("announcement");
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [badge, setBadge] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaHref, setCtaHref] = useState("");
  const [sortOrder, setSortOrder] = useState(1);
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<PortalContentRow>>({});

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/portal-content")
      .then((r) => r.json())
      .then(
        (data: { contents?: PortalContentRow[]; tableMissing?: boolean }) => {
          if (!active) return;
          setTableMissing(Boolean(data.tableMissing));
          if (Array.isArray(data.contents)) setContents(data.contents);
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
    if (!title.trim() || saving) return;
    setBanner(null);
    setSaving(true);

    try {
      const res = await fetch("/api/admin/portal-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section,
          slug: slug.trim(),
          title: title.trim(),
          subtitle: subtitle.trim(),
          body: bodyText.trim(),
          badge: badge.trim(),
          ctaLabel: ctaLabel.trim(),
          ctaHref: ctaHref.trim(),
          sortOrder,
          isPublished,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        content?: PortalContentRow;
      };
      if (!res.ok || !data.content) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal menyimpan konten portal.",
        });
        setSaving(false);
        return;
      }

      setContents((prev) => {
        const filteredPrev = prev.filter((c) => c.id !== data.content!.id);
        return [data.content!, ...filteredPrev];
      });
      setSlug("");
      setTitle("");
      setSubtitle("");
      setBodyText("");
      setBadge("");
      setCtaLabel("");
      setCtaHref("");
      setBanner({
        type: "ok",
        text: `Konten "${data.content.title}" tersimpan & siap tampil di Portal (/).`,
      });
    } catch {
      setBanner({ type: "err", text: "Gagal menghubungi server." });
    } finally {
      setSaving(false);
    }
  }

  async function handleSeedDefaults() {
    setBanner(null);
    const defaults = [
      {
        section: "announcement",
        slug: "announcement-top",
        badge: "INFO RESMI",
        title: "Pendaftaran Ujian Nasional & Seleksi Semester Genap 2026 Dibuka",
        subtitle: "Berlaku untuk jenjang SMP, SMA/SMU, SMK, dan Perguruan Tinggi.",
        ctaLabel: "Masuk Peserta",
        ctaHref: "/login",
        sortOrder: 1,
        isPublished: true,
      },
      {
        section: "hero",
        slug: "hero-main",
        badge: "Standar WCAG 2.1 AA • QTI 2.1 • AI Proctoring",
        title: "Platform Asesmen Digital & Pengawasan Ujian Terpercaya",
        subtitle:
          "Dirancang untuk integritas akademik tingkat SMP, SMU/SMK, hingga Perguruan Tinggi dengan AI Proctoring real-time dan segel SHA-256.",
        ctaLabel: "Mulai Ujian Sekarang",
        ctaHref: "/login",
        sortOrder: 0,
        isPublished: true,
      },
    ];

    const created: PortalContentRow[] = [];
    for (const item of defaults) {
      const res = await fetch("/api/admin/portal-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      const data = (await res.json()) as { content?: PortalContentRow };
      if (res.ok && data.content) created.push(data.content);
    }
    if (created.length > 0) {
      setContents((prev) => {
        const ids = new Set(created.map((c) => c.id));
        return [...created, ...prev.filter((p) => !ids.has(p.id))];
      });
      setBanner({
        type: "ok",
        text: `${created.length} template konten portal berhasil dibuat.`,
      });
    }
  }

  async function handleSaveEdit(id: string) {
    setBanner(null);
    const res = await fetch("/api/admin/portal-content", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        section: editDraft.section,
        title: editDraft.title,
        subtitle: editDraft.subtitle,
        body: editDraft.body,
        badge: editDraft.badge,
        ctaLabel: editDraft.cta_label,
        ctaHref: editDraft.cta_href,
        sortOrder: editDraft.sort_order,
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      content?: PortalContentRow;
    };
    if (!res.ok || !data.content) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal memperbarui konten.",
      });
      return;
    }
    setContents((prev) =>
      prev.map((row) => (row.id === id ? data.content! : row))
    );
    setEditingId(null);
    setBanner({ type: "ok", text: "Konten portal berhasil diperbarui." });
  }

  async function handleTogglePublish(item: PortalContentRow) {
    const res = await fetch("/api/admin/portal-content", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, isPublished: !item.is_published }),
    });
    const data = (await res.json()) as {
      error?: string;
      content?: PortalContentRow;
    };
    if (!res.ok || !data.content) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal mengubah status publish.",
      });
      return;
    }
    setContents((prev) =>
      prev.map((row) => (row.id === item.id ? data.content! : row))
    );
  }

  async function handleDelete(item: PortalContentRow) {
    if (!window.confirm(`Hapus konten "${item.title}"?`)) return;
    const res = await fetch(
      `/api/admin/portal-content?id=${encodeURIComponent(item.id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal menghapus konten.",
      });
      return;
    }
    setContents((prev) => prev.filter((c) => c.id !== item.id));
    setBanner({ type: "ok", text: `Konten "${item.title}" telah dihapus.` });
  }

  const filtered =
    sectionFilter === "Semua"
      ? contents
      : contents.filter((c) => c.section === sectionFilter);

  return (
    <DashboardShell
      roleLabel="Superadmin / Owner"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={ADMIN_NAV}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Manajemen Konten Portal (CMS)
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Kelola hero utama, banner pengumuman, fitur, dan FAQ yang tampil
              langsung di halaman depan portal (<code>/</code>).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSeedDefaults}
              className="px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
            >
              Isi Template Hero &amp; Pengumuman
            </button>
            <Link
              href="/"
              target="_blank"
              className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold"
            >
              Lihat Portal →
            </Link>
          </div>
        </div>

        {tableMissing && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
            Tabel <code>public.portal_contents</code> belum dibuat di Supabase.
            Jalankan bagian <code>PORTAL CONTENTS</code> pada{" "}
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

        {/* Create Content Form */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <h2 className="font-headline-sm text-primary font-bold">
            Tambah / Update Konten Portal
          </h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                value={section}
                onChange={(e) => setSection(e.target.value as PortalSection)}
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              >
                <option value="announcement">Pengumuman (Banner Atas)</option>
                <option value="hero">Hero Utama (Judul Portal)</option>
                <option value="feature">Kartu Fitur / Info</option>
                <option value="pricing">Info Paket / Harga</option>
                <option value="faq">FAQ / Pengumuman Bawah</option>
              </select>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="Slug unik (opsional, cth: hero-main)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm font-mono"
              />
              <input
                type="text"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="Badge / Label (cth: INFO RESMI)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                placeholder="Urutan"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Judul Utama Konten"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Subjudul Singkat (Opsional)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>

            <textarea
              rows={2}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Deskripsi atau isi konten lengkap (opsional)"
              className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <input
                type="text"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Teks Tombol CTA (cth: Masuk Peserta)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
              <input
                type="text"
                value={ctaHref}
                onChange={(e) => setCtaHref(e.target.value)}
                placeholder="Link Tombol CTA (cth: /login)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm font-mono"
              />
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="w-4 h-4 accent-secondary"
                  />
                  Tayangkan Sekarang
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "+ Simpan Konten"}
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* Content List */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-sm text-primary font-bold">
              Daftar Konten Portal ({filtered.length})
            </h2>
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm"
            >
              <option value="Semua">Semua Section</option>
              <option value="announcement">announcement</option>
              <option value="hero">hero</option>
              <option value="feature">feature</option>
              <option value="pricing">pricing</option>
              <option value="faq">faq</option>
            </select>
          </div>

          {loading ? (
            <p className="text-sm text-on-surface-variant py-4">
              Memuat konten portal...
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-on-surface-variant py-4">
              Belum ada konten kustom. Klik &ldquo;Isi Template Hero &amp;
              Pengumuman&rdquo; atau tambahkan lewat formulir di atas.
            </p>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => {
                const isEditing = editingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-surface-container-low space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed text-[11px] font-bold uppercase">
                            {item.section}
                          </span>
                          <span className="font-mono text-[11px] text-on-surface-variant">
                            {item.slug}
                          </span>
                          {item.badge && (
                            <span className="px-2 py-0.5 rounded bg-surface-container-lowest text-[11px] font-semibold">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="space-y-2 pt-2">
                            <input
                              type="text"
                              value={editDraft.title ?? ""}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  title: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest text-sm"
                              placeholder="Judul"
                            />
                            <input
                              type="text"
                              value={editDraft.subtitle ?? ""}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  subtitle: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest text-xs"
                              placeholder="Subjudul"
                            />
                            <textarea
                              rows={2}
                              value={editDraft.body ?? ""}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  body: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest text-xs"
                              placeholder="Isi konten"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={editDraft.badge ?? ""}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    badge: e.target.value,
                                  }))
                                }
                                placeholder="Badge"
                                className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs"
                              />
                              <input
                                type="text"
                                value={editDraft.cta_label ?? ""}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    cta_label: e.target.value,
                                  }))
                                }
                                placeholder="Teks CTA"
                                className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs"
                              />
                              <input
                                type="text"
                                value={editDraft.cta_href ?? ""}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    cta_href: e.target.value,
                                  }))
                                }
                                placeholder="Link CTA"
                                className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs font-mono"
                              />
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="font-headline-sm text-primary font-bold">
                              {item.title}
                            </div>
                            {item.subtitle && (
                              <div className="text-xs text-on-surface-variant">
                                {item.subtitle}
                              </div>
                            )}
                            {item.body && (
                              <div className="text-xs text-on-surface">
                                {item.body}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(item)}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                            item.is_published
                              ? "bg-tertiary-fixed text-on-tertiary-fixed"
                              : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          {item.is_published ? "Tayang ✓" : "Draft"}
                        </button>
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(item.id)}
                              className="px-2.5 py-1 rounded bg-primary text-on-primary text-[11px] font-bold"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 rounded bg-surface-container text-[11px] font-semibold"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditDraft(item);
                              }}
                              className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high text-primary text-[11px] font-semibold"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="px-2.5 py-1 rounded bg-error-container text-on-error-container text-[11px] font-semibold"
                            >
                              Hapus
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
