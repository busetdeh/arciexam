"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DUMMY_ACCOUNTS } from "@/data/dummyAccounts";
import { clearActiveDemoAccount, setActiveDemoAccount } from "@/hooks/useAuthUser";
import { addOrUpdateSession, type UserSession } from "@/lib/multiSession";
import { createClient } from "@/lib/supabase/client";

export default function StudentLoginPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [showPass, setShowPass] = useState(false);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupInstitution, setSignupInstitution] = useState("");
  const [signupPassword, setSignupPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    const email = loginEmail.trim();
    const { data: authData, error } = await supabase.auth.signInWithPassword({
      email,
      password: loginPassword,
    });

    if (error) {
      setLoading(false);
      const matchedDummy = DUMMY_ACCOUNTS.find(
        (a) =>
          a.role === "mahasiswa" &&
          a.email.toLowerCase() === email.toLowerCase() &&
          a.password === loginPassword
      );
      if (matchedDummy) {
        setActiveDemoAccount(matchedDummy);
        router.push(`${matchedDummy.route}?session=sess-${matchedDummy.id}`);
        return;
      }

      setErrorMsg(
        error.message.includes("Invalid login credentials")
          ? "Email atau kata sandi salah, atau akun belum terdaftar di tab Daftar Akun."
          : error.message
      );
      return;
    }

    if (authData?.user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, status, institution, full_name")
        .eq("id", authData.user.id)
        .maybeSingle();

      if (profile?.status === "Nonaktif") {
        await supabase.auth.signOut();
        setLoading(false);
        setErrorMsg(
          "Akun Anda sedang dinonaktifkan oleh sekolah. Silakan hubungi operator / admin sekolah Anda."
        );
        return;
      }

      if (profile && profile.role !== "mahasiswa") {
        await supabase.auth.signOut();
        setLoading(false);
        setErrorMsg(
          "Akun staf pengajar, pengawas, atau admin tidak dapat masuk melalui portal siswa. Silakan gunakan Login Staf Pengajar & Admin."
        );
        return;
      }

      const authSession: UserSession = {
        id: `sess-${authData.user.id}`,
        userId: authData.user.id,
        email: authData.user.email ?? email,
        fullName: profile?.full_name || email.split("@")[0],
        role: "mahasiswa",
        roleLabel: "Siswa / Mahasiswa",
        institution: profile?.institution || "Institusi",
        canManageStudents: false,
        isSuperadmin: false,
        isDemo: false,
        route: "/student",
        lastActive: Date.now(),
      };
      addOrUpdateSession(authSession);
    }

    setLoading(false);
    clearActiveDemoAccount({ keepTabSession: true });
    router.push("/student");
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
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/student`,
        data: {
          full_name: signupName.trim(),
          role: "mahasiswa",
          institution: signupInstitution,
        },
      },
    });

    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (data.session) {
      clearActiveDemoAccount();
    router.push("/student");
      return;
    }

    setSuccessMsg(
      "Akun peserta berhasil didaftarkan! Cek email Anda untuk konfirmasi sebelum masuk."
    );
  }

  async function handleResetPassword() {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!loginEmail.trim()) {
      setErrorMsg("Masukkan alamat email Anda terlebih dahulu untuk reset sandi.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(
      loginEmail.trim(),
      {
        redirectTo: `${window.location.origin}/auth/callback?next=/student`,
      }
    );
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
    } else {
      setSuccessMsg(
        `Tautan pemulihan kata sandi telah dikirim ke ${loginEmail.trim()}.`
      );
    }
  }

  async function handleGoogleOAuth() {
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/student`,
      },
    });
    if (error) {
      setErrorMsg(error.message);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* Compact Header */}
      <header className="h-16 w-full bg-surface/90 backdrop-blur-xl border-b border-outline-variant/20 px-4 sm:px-6 flex items-center justify-between max-w-5xl mx-auto">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center text-on-primary font-headline-sm font-bold">
            A
          </div>
          <span className="font-headline-sm text-base text-primary font-bold">
            ARCI<span className="text-secondary">EXAM</span>
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-surface-container-low rounded-full">
            <span className="w-2 h-2 rounded-full bg-on-tertiary-container animate-pulse" />
            <span className="font-label-md text-label-md text-on-surface">
              TLS 1.3 Terenkripsi
            </span>
          </div>
          <Link
            href="/"
            className="text-xs font-semibold text-on-surface-variant hover:text-primary transition-colors"
          >
            ← Beranda
          </Link>
        </div>
      </header>

      {/* Mobile-First Centered Student Login */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-4">
          <div className="rounded-2xl bg-surface-container-lowest p-6 sm:p-8 shadow-md border border-outline-variant/20 space-y-5">
            <div className="text-center space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-low text-secondary text-[11px] font-bold uppercase tracking-wider">
                <span className="material-symbols-outlined text-[14px]">
                  school
                </span>
                Portal Peserta Ujian
              </span>
              <h1 className="font-headline-lg text-headline-lg-mobile font-bold text-primary pt-1">
                Masuk Peserta
              </h1>
              <p className="font-body-sm text-on-surface-variant">
                Khusus Siswa SMP, SMU/SMK &amp; Mahasiswa
              </p>
            </div>

            <div className="grid grid-cols-2 p-1 bg-surface-container rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`py-2 rounded-lg font-label-lg text-sm transition-all ${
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
                className={`py-2 rounded-lg font-label-lg text-sm transition-all ${
                  mode === "signup"
                    ? "bg-surface-container-lowest text-primary shadow-sm"
                    : "text-on-surface-variant"
                }`}
              >
                Daftar Akun
              </button>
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
                  <label className="block font-label-md text-xs text-on-surface font-semibold mb-1">
                    Email Peserta
                  </label>
                  <input
                    required
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="nama@siswa.sch.id"
                    className="w-full px-4 py-3 text-base rounded-xl bg-surface-container-low text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-secondary"
                  />
                </div>
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="font-label-md text-xs text-on-surface font-semibold">
                      Kata Sandi
                    </label>
                    <button
                      type="button"
                      onClick={handleResetPassword}
                      className="text-xs font-semibold text-secondary hover:underline"
                    >
                      Lupa sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      required
                      type={showPass ? "text" : "password"}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full px-4 pr-11 py-3 text-base rounded-xl bg-surface-container-low text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                    <button
                      type="button"
                      aria-label="Lihat kata sandi"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant p-1"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {showPass ? "visibility_off" : "visibility"}
                      </span>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-xl bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-label-lg text-sm font-bold shadow-md transition-all"
                >
                  {loading ? "Memproses..." : "Masuk ke Ruang Ujian"}
                </button>
              </form>
            ) : (
              <form className="space-y-3.5" onSubmit={handleSignup}>
                <input
                  required
                  type="text"
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  placeholder="Nama Lengkap"
                  className="w-full px-4 py-3 text-base rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <input
                  required
                  type="email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  placeholder="Email Peserta (nama@siswa.sch.id)"
                  className="w-full px-4 py-3 text-base rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <select
                  required
                  value={signupInstitution}
                  onChange={(e) => setSignupInstitution(e.target.value)}
                  className="w-full px-4 py-3 text-base rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                >
                  <option value="" disabled>
                    Pilih Jenjang (SMP / SMA / SMK / PT)
                  </option>
                  <option value="smp">SMP Negeri / Swasta</option>
                  <option value="sma">SMA / SMU Negeri &amp; Swasta</option>
                  <option value="smk">SMK Negeri &amp; Swasta</option>
                  <option value="pt">Perguruan Tinggi / Universitas</option>
                </select>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  placeholder="Kata Sandi (minimal 6 karakter)"
                  className="w-full px-4 py-3 text-base rounded-xl bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-xl bg-secondary hover:bg-secondary-container disabled:opacity-60 text-on-secondary font-label-lg text-sm font-bold transition-all"
                >
                  {loading ? "Mendaftarkan..." : "Daftar Akun Peserta"}
                </button>
              </form>
            )}

            <div className="pt-2 border-t border-outline-variant/25">
              <button
                type="button"
                onClick={handleGoogleOAuth}
                className="w-full py-2.5 px-4 rounded-xl bg-surface-container-low hover:bg-surface-container font-label-md text-xs font-semibold text-on-surface transition-colors"
              >
                Masuk dengan Akun Google Belajar.id / Edu
              </button>
            </div>
          </div>

          {/* Dummy Student Accounts Quick Switcher */}
          <div className="rounded-xl bg-surface-container-low p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-primary">
                Akun Dummy Pelajar (SMP / SMA / SMK / PT)
              </span>
              <Link
                href="/staff/login"
                className="text-on-surface-variant hover:text-primary"
              >
                Login Staf →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DUMMY_ACCOUNTS.filter((a) => a.role === "mahasiswa").map(
                (acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setLoginEmail(acc.email);
                      setLoginPassword(acc.password);
                      setActiveDemoAccount(acc);
                      router.push(`${acc.route}?session=sess-${acc.id}`);
                    }}
                    className="p-2 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-left border border-outline-variant/30 transition-colors"
                  >
                    <div className="text-[11px] font-bold text-primary truncate">
                      {acc.name}
                    </div>
                    <div className="text-[10px] text-on-surface-variant truncate">
                      {acc.unit}
                    </div>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
