"use client";

import { Menu, MenuButton, MenuItem, MenuItems, Transition } from "@headlessui/react";
import Link from "next/link";
import { Fragment } from "react";
import { DUMMY_ACCOUNTS } from "@/data/dummyAccounts";
import { useAuthUser } from "@/hooks/useAuthUser";

interface MultiAccountSwitcherProps {
  loginHref?: string;
}

export function MultiAccountSwitcher({ loginHref = "/staff/login" }: MultiAccountSwitcherProps) {
  const { profile, sessions, switchSession, launchNewSession, signOut } = useAuthUser(
    "Pengguna",
    "Sesi Aktif"
  );

  const otherSessions = sessions.filter(
    (s) => s.id !== profile.sessionId && s.userId !== profile.id
  );

  return (
    <Menu as="div" className="relative inline-block text-left z-50">
      <MenuButton className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-primary transition-colors border border-outline-variant/30 shadow-xs">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span className="max-w-[120px] sm:max-w-[180px] truncate">
          {profile.fullName}
        </span>
        <span className="hidden sm:inline-block px-1.5 py-0.2 rounded text-[10px] font-bold bg-primary/10 text-primary">
          {profile.role.replace(" / Mahasiswa", "").replace(" / Dosen", "")}
        </span>
        <span className="material-symbols-outlined text-[16px] text-on-surface-variant">
          expand_more
        </span>
      </MenuButton>

      <Transition
        as={Fragment}
        enter="transition ease-out duration-100"
        enterFrom="transform opacity-0 scale-95"
        enterTo="transform opacity-100 scale-100"
        leave="transition ease-in duration-75"
        leaveFrom="transform opacity-100 scale-100"
        leaveTo="transform opacity-0 scale-95"
      >
        <MenuItems className="absolute right-0 mt-2 w-80 sm:w-96 origin-top-right rounded-2xl bg-surface-container-lowest p-4 shadow-2xl ring-1 ring-black/5 focus:outline-none border border-outline-variant/30 space-y-3.5">
          {/* Active Tab Profile */}
          <div className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold tracking-wider text-secondary">
                Sesi Aktif Tab Ini
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-700">
                Tab Aktif ✓
              </span>
            </div>
            <div className="text-sm font-bold text-primary truncate">
              {profile.fullName}
            </div>
            <div className="text-xs text-on-surface-variant truncate">
              {profile.institution}
            </div>
            <div className="text-[11px] text-on-surface-variant/80 font-mono">
              {profile.email || "Akun Terverifikasi"}
            </div>
          </div>

          {/* Other Active Sessions in Same Browser */}
          {otherSessions.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-on-surface-variant px-1">
                <span>Sesi Akun Lain di Browser Ini ({otherSessions.length})</span>
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                {otherSessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-2 rounded-xl bg-surface-container-low/40 hover:bg-surface-container-low flex items-center justify-between gap-2 border border-outline-variant/10 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => switchSession(s.id, false)}
                      className="text-left flex-1 min-w-0"
                      title="Beralih ke akun ini di tab saat ini"
                    >
                      <div className="text-xs font-bold text-primary truncate">
                        {s.fullName}
                      </div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {s.roleLabel} • {s.institution.split(" • ")[0]}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => switchSession(s.id, true)}
                        className="px-2 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-[11px] font-semibold inline-flex items-center gap-1"
                        title="Buka akun ini di tab baru"
                      >
                        <span>Tab Baru</span>
                        <span className="material-symbols-outlined text-[12px]">
                          open_in_new
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Launch Demo in New Tab */}
          <div className="space-y-1.5 pt-1 border-t border-outline-variant/20">
            <div className="text-[11px] font-bold text-on-surface-variant px-1 flex items-center justify-between">
              <span>Buka Akun Demo di Tab Baru:</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  const guru = DUMMY_ACCOUNTS.find((a) => a.id === "guru-smp-cilegon")!;
                  launchNewSession(guru, true);
                }}
                className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-left transition-colors border border-outline-variant/20"
              >
                <div className="font-bold text-primary text-[11px] truncate">
                  👨‍🏫 Guru SMP
                </div>
                <div className="text-[10px] text-on-surface-variant truncate">
                  Dra. Hj. Nurjanah (Cilegon)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const siswa7 = DUMMY_ACCOUNTS.find((a) => a.id === "pelajar-smp-cilegon")!;
                  launchNewSession(siswa7, true);
                }}
                className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-left transition-colors border border-outline-variant/20"
              >
                <div className="font-bold text-primary text-[11px] truncate">
                  🎓 Siswa Kelas 7
                </div>
                <div className="text-[10px] text-on-surface-variant truncate">
                  Ahmad Fauzan (VII-A)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const siswa9 = DUMMY_ACCOUNTS.find((a) => a.id === "pelajar-smp-cilegon-9")!;
                  launchNewSession(siswa9, true);
                }}
                className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-left transition-colors border border-outline-variant/20"
              >
                <div className="font-bold text-primary text-[11px] truncate">
                  🎓 Siswa Kelas 9
                </div>
                <div className="text-[10px] text-on-surface-variant truncate">
                  Kevin Ramadhan (IX-B)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const pengawas = DUMMY_ACCOUNTS.find((a) => a.id === "pengawas-cilegon")!;
                  launchNewSession(pengawas, true);
                }}
                className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-left transition-colors border border-outline-variant/20"
              >
                <div className="font-bold text-primary text-[11px] truncate">
                  👁️ Pengawas Ujian
                </div>
                <div className="text-[10px] text-on-surface-variant truncate">
                  Hendra Wijaya (Cilegon)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const admin = DUMMY_ACCOUNTS.find((a) => a.id === "admin-pusat")!;
                  launchNewSession(admin, true);
                }}
                className="col-span-2 p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-left transition-colors border border-outline-variant/20"
              >
                <div className="font-bold text-primary text-[11px] truncate">
                  ⚙️ Admin Institusi / Dapodik
                </div>
                <div className="text-[10px] text-on-surface-variant truncate">
                  Budi Santoso (Admin SMP/SMU/SMK)
                </div>
              </button>
            </div>
          </div>

          {/* Action Links */}
          <div className="pt-2 border-t border-outline-variant/25 flex items-center justify-between gap-2 text-xs">
            <Link
              href={loginHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-1.5 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-semibold transition-colors inline-flex items-center gap-1"
            >
              <span>+ Login di Tab Baru</span>
              <span className="material-symbols-outlined text-[13px]">
                open_in_new
              </span>
            </Link>

            <button
              type="button"
              onClick={() => signOut(false)}
              className="py-1.5 px-3 rounded-lg bg-error-container/60 hover:bg-error-container text-on-error-container font-semibold transition-colors"
            >
              Keluar Sesi Ini
            </button>
          </div>
        </MenuItems>
      </Transition>
    </Menu>
  );
}
