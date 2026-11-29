"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { DUMMY_ACCOUNTS } from "@/data/dummyAccounts";
import { clearActiveDemoAccount, setActiveDemoAccount } from "@/hooks/useAuthUser";
import { addOrUpdateSession, type UserSession } from "@/lib/multiSession";
import { createClient } from "@/lib/supabase/client";
import type { ManagedUser } from "@/store/examStore";

type StaffRole = "dosen" | "proctor" | "admin";

const STAFF_ROLES: Record<
  StaffRole,
  {
    label: string;
    managedRole: ManagedUser["role"];
    icon: string;
    hint: string;
    identifierLabel: string;
    placeholder: string;
    route: string;
  }
> = {
  dosen: {
    label: "Guru / Dosen",
    managedRole: "Guru / Dosen",
    icon: "psychology_alt",
    hint: "Gunakan Email Resmi Guru / Dosen (NUPTK / NIDN)",
    identifierLabel: "Email Guru / Dosen",
    placeholder: "guru@sekolah.sch.id",
    route: "/instructor",
  },
  proctor: {
    label: "Pengawas (Proctor)",
    managedRole: "Pengawas",
    icon: "videocam",
    hint: "Otoritas Khusus: Email Pengawas Ujian Terdaftar",
    identifierLabel: "Email Pengawas (Proctor)",
    placeholder: "proctor@arci.id",
    route: "/proctor",
  },
  admin: {
    label: "Admin Institusi",
    managedRole: "Admin Institusi",
    icon: "admin_panel_settings",
    hint: "Wajib menggunakan akun Admin Sekolah / Kampus",
    identifierLabel: "Email Admin Sekolah / Kampus",
    placeholder: "admin@sekolah.sch.id",
    route: "/admin",
  },
};

function StaffLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [supabase] = useState(() => createClient());

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [role, setRole] = useState<StaffRole>("dosen");
  const [showPass, setShowPass] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupInstitution, setSignupInstitution] = useState("");
  const [signupPassword, setSignupPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    searchParams.get("error") === "unauthorized"
      ? "Akses ditolak: peran akun Anda tidak memiliki izin ke halaman tersebut."
      : null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(48);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 60));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const currentRole = STAFF_ROLES[role];

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    const trimmedEmail = email.trim();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (error) {
      setLoading(false);
      const matchedDummy = DUMMY_ACCOUNTS.find(
        (a) =>
          a.role !== "mahasiswa" &&
          a.email.toLowerCase() === trimmedEmail.toLowerCase() &&
          a.password === password
      );
      if (matchedDummy) {
        setActiveDemoAccount(matchedDummy);
        router.push(`${matchedDummy.route}?session=sess-${matchedDummy.id}`);
        return;
      }

      setErrorMsg(
        error.message.includes("Invalid login credentials")
          ? "Email atau kata sandi staf salah, atau akun belum didaftarkan di tab Daftar Staf."
          : error.message
      );
      return;
    }

    if (data?.user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, status, institution, full_name, can_manage_students")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profile?.status === "Nonaktif") {
        await supabase.auth.signOut();
        setLoading(false);
        setErrorMsg(
          "Akun staf Anda berstatus Nonaktif. Hubungi Admin Institusi untuk mengaktifkan kembali akun Anda."
        );
        return;
      }

      if (profile && profile.role === "mahasiswa") {
        await supabase.auth.signOut();
        setLoading(false);
        setErrorMsg(
          "Akun siswa / mahasiswa harus masuk melalui Portal Peserta Ujian (/login)."
        );
        return;
      }

      setLoading(false);
      clearActiveDemoAccount();
      const userRole = (profile?.role ?? data.user?.user_metadata?.role) as
        | StaffRole
        | undefined;
      const targetRoute =
        (userRole && STAFF_ROLES[userRole]?.route) ?? currentRole.route;

      const authSession: UserSession = {
        id: `sess-${data.user.id}`,
        userId: data.user.id,
        email: data.user.email ?? trimmedEmail,
        fullName: profile?.full_name || trimmedEmail.split("@")[0],
        role: userRole || "dosen",
        roleLabel: (userRole && STAFF_ROLES[userRole]?.label) ?? "Staf / Pengajar",
        institution: profile?.institution || "Institusi",
        canManageStudents: userRole === "admin" || Boolean(profile?.can_manage_students),
        isSuperadmin: Boolean(
          data.user?.app_metadata?.is_superadmin ||
          data.user?.email?.toLowerCase() === "guntur@arciexam.com" ||
          profile?.institution?.toLowerCase().includes("superadmin")
        ),
        isDemo: false,
        route: targetRoute,
        lastActive: Date.now(),
      };
      addOrUpdateSession(authSession);

      router.push(targetRoute);
      return;
    }

    setLoading(false);
    clearActiveDemoAccount();
    const userRole = data.user?.user_metadata?.role as StaffRole | undefined;
    router.push(
      (userRole && STAFF_ROLES[userRole]?.route) ?? currentRole.route
    );
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    const { data, error } = await supabase.auth.signUp({
      email: signupEmail.trim(),
      password: signupPassword,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          currentRole.route
        )}`,
        data: {
          full_name: signupName.trim(),
          role,
          institution: signupInstitution.trim(),
        },
      },
    });

    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (data.session) {
      router.push(currentRole.route);
      return;
    }

    setSuccessMsg(
      `Akun ${currentRole.label} berhasil didaftarkan! Cek email Anda untuk konfirmasi sebelum masuk.`
    );
  }

  async function handleResetPassword() {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim()) {
      setErrorMsg("Masukkan email staf terlebih dahulu untuk reset kata sandi.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        currentRole.route
      )}`,
    });
    setLoading(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setSuccessMsg(`Tautan pemulihan telah dikirim ke ${email.trim()}.`);
    }
  }

  async function handleOAuth(provider: "google" | "azure") {
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          currentRole.route
        )}`,
      },
    });
    if (error) {
      setErrorMsg(error.message);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <header className="fixed top-0 w-full z-50 bg-surface/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(15,32,66,0.04)]">
        <div className="h-16 max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary-container flex items-center justify-center text-on-primary font-headline-sm font-bold">
              A
            </div>
            <div className="flex flex-col">
              <span className="font-headline-sm text-base text-primary font-bold leading-tight">
                ARCI EXAM
              </span>
              <span className="font-label-md text-[11px] text-secondary font-semibold">
                Portal Staf, Pengajar &amp; Pengawas
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1 bg-surface-container-low rounded-full">
              <span className="w-2 h-2 rounded-full bg-on-tertiary-container animate-pulse" />
              <span className="font-label-md text-label-md text-on-surface">
                TLS 1.3 Terenkripsi
              </span>
            </div>
            <Link
              href="/login"
              className="px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-semibold text-primary hover:bg-surface-container"
            >
              Portal Peserta
            </Link>
            <Link
              href="/"
              className="text-xs font-semibold text-on-surface-variant hover:text-primary"
            >
              Beranda
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 pt-24 pb-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Authority Panel (Desktop) */}
            <section className="hidden lg:flex lg:col-span-5 flex-col gap-5">
              <div className="rounded-xl bg-primary-container text-on-primary p-8 shadow-xl space-y-5">
                <span className="px-2.5 py-1 rounded-full bg-white/10 text-tertiary-fixed text-xs font-semibold inline-block">
                  Akses Terbatas Institusi
                </span>
                <h2 className="font-headline-lg text-headline-lg font-bold leading-tight">
                  Gerbang Staf Akademik &amp; Pengawas Ujian
                </h2>
                <p className="font-body-md text-primary-fixed-dim">
                  Portal khusus Guru, Dosen, Pengawas Ujian (Proctor), dan
                  Administrator SMP, SMU/SMK, serta Perguruan Tinggi.
                </p>
                <div className="p-4 rounded-lg bg-white/5 text-xs space-y-2 text-primary-fixed-dim">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-tertiary-fixed">
                      verified_user
                    </span>
                    <span>Isolasi penuh dari portal login peserta</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-tertiary-fixed">
                      lock
                    </span>
                    <span>Enkripsi TLS 1.3 &amp; Audit Log RBAC</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Right Staff Auth Form */}
            <section className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl bg-surface-container-lowest p-6 sm:p-8 shadow-md space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <span className="font-label-md text-xs uppercase tracking-wider text-secondary font-bold">
                      Autentikasi Staf Institusi
                    </span>
                    <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg font-bold text-primary mt-0.5">
                      {mode === "login"
                        ? "Masuk Guru, Pengawas & Admin"
                        : "Daftar Akun Staf Baru"}
                    </h1>
                  </div>
                  <div className="grid grid-cols-2 p-1 bg-surface-container rounded-xl self-start">
                    <button
                      type="button"
                      onClick={() => {
                        setMode("login");
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        mode === "login"
                          ? "bg-surface-container-lowest text-primary shadow-sm"
                          : "text-on-surface-variant"
                      }`}
                    >
                      Masuk
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signup");
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        mode === "signup"
                          ? "bg-surface-container-lowest text-primary shadow-sm"
                          : "text-on-surface-variant"
                      }`}
                    >
                      Daftar Staf
                    </button>
                  </div>
                </div>

                {/* Staff Role Matrix */}
                <div>
                  <div className="flex flex-wrap justify-between gap-2 mb-2">
                    <label className="font-label-md text-xs font-semibold text-on-surface">
                      Pilih Otoritas Staf:
                    </label>
                    <span className="text-xs text-secondary font-medium">
                      {currentRole.hint}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(Object.keys(STAFF_ROLES) as StaffRole[]).map((key) => {
                      const item = STAFF_ROLES[key];
                      const active = role === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setRole(key)}
                          className={`p-3 rounded-xl text-left flex items-center gap-2.5 transition-all ${
                            active
                              ? "bg-surface-container text-primary font-semibold shadow-sm ring-1 ring-secondary"
                              : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                          }`}
                        >
                          <span
                            className={`material-symbols-outlined text-[20px] ${
                              active ? "text-secondary" : ""
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="text-xs font-semibold">
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-medium">
                    {errorMsg}
                  </div>
                )}

                {successMsg && (
                  <div className="p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-xs font-medium">
                    {successMsg}
                  </div>
                )}

                {mode === "login" ? (
                  <form className="space-y-4" onSubmit={handleLogin}>
                    <div>
                      <label className="block font-label-md text-xs font-semibold text-on-surface mb-1">
                        {currentRole.identifierLabel}
                      </label>
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={currentRole.placeholder}
                        className="w-full px-4 py-3 rounded-xl bg-surface-container-low focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-secondary"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="font-label-md text-xs font-semibold text-on-surface">
                          Kata Sandi
                        </label>
                        <button
                          type="button"
                          onClick={handleResetPassword}
                          className="text-xs font-semibold text-secondary hover:underline"
                        >
                          Lupa kata sandi?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          required
                          type={showPass ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Masukkan sandi otoritas"
                          className="w-full px-4 pr-11 py-3 rounded-xl bg-surface-container-low focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-secondary"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {showPass ? "visibility_off" : "visibility"}
                          </span>
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-3 rounded-xl bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-label-lg font-bold shadow-md transition-all"
                    >
                      {loading
                        ? "Memproses..."
                        : `Masuk sebagai ${currentRole.label}`}
                    </button>
                  </form>
                ) : (
                  <form className="space-y-3.5" onSubmit={handleSignup}>
                    <input
                      required
                      type="text"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="Nama Lengkap & Gelar"
                      className="w-full px-4 py-3 rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                    <input
                      required
                      type="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder={currentRole.placeholder}
                      className="w-full px-4 py-3 rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                    <input
                      required
                      type="text"
                      value={signupInstitution}
                      onChange={(e) => setSignupInstitution(e.target.value)}
                      placeholder="Asal Sekolah (SMP/SMA/SMK) atau Perguruan Tinggi"
                      className="w-full px-4 py-3 rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                    <input
                      required
                      minLength={6}
                      type="password"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Kata Sandi (minimal 6 karakter)"
                      className="w-full px-4 py-3 rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-3 rounded-xl bg-secondary hover:bg-secondary-container disabled:opacity-60 text-on-secondary font-label-lg font-bold transition-all"
                    >
                      {loading
                        ? "Mendaftarkan..."
                        : `Daftarkan Akun ${currentRole.label}`}
                    </button>
                  </form>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-outline-variant/25">
                  <button
                    type="button"
                    onClick={() => handleOAuth("google")}
                    className="py-2.5 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold"
                  >
                    SSO Google Workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOAuth("azure")}
                    className="py-2.5 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold"
                  >
                    SSO Microsoft 365
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-surface-container-low p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-primary">
                    Akun Dummy {currentRole.label} ({countdown}d)
                  </span>
                  <span className="text-on-surface-variant">
                    Klik untuk masuk demo
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DUMMY_ACCOUNTS.filter((a) => a.role === role).map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword(acc.password);
                        setActiveDemoAccount(acc);
                        router.push(`${acc.route}?session=sess-${acc.id}`);
                      }}
                      className="p-2.5 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-left border border-outline-variant/30 transition-colors"
                    >
                      <div className="text-xs font-bold text-primary truncate">
                        {acc.name}
                      </div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {acc.email} • {acc.unit}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function StaffLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center text-sm text-on-surface-variant">
          Memuat portal staf...
        </div>
      }
    >
      <StaffLoginContent />
    </Suspense>
  );
}
