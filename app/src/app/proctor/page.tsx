"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { createClient } from "@/lib/supabase/client";
import {
  addProctorLogToSupabase,
  fetchProctorLogsFromSupabase,
} from "@/lib/supabase/dbSync";
import { useExamStore } from "@/store/examStore";

const PROCTOR_NAV: NavItem[] = [
  { label: "Konsol Pengawas", href: "/proctor", icon: "videocam" },
];

type StreamFilter = "Semua" | "Anomali" | "Dijeda";

interface LiveStudentPresence {
  sessionId: string;
  name: string;
  meta: string;
  examTitle: string;
  answeredCount: number;
  totalQuestions: number;
  integrity: number;
  alert: string | null;
  paused: boolean;
  cameraActive: boolean;
  lastSeen?: number;
}

interface EnrolledStudent {
  id: string;
  name: string;
  email: string;
  unit: string;
}

export default function ProctorConsolePage() {
  const {
    streams,
    proctorLogs,
    warnStream,
    togglePauseStream,
    addProctorLog,
    setProctorLogs,
  } = useExamStore();
  const { profile } = useAuthUser(
    "Hendra Wijaya, S.Kom.",
    "Lisensi Pengawas: PRC-8842"
  );

  const [filter, setFilter] = useState<StreamFilter>("Semua");
  const [liveStudents, setLiveStudents] = useState<LiveStudentPresence[]>([]);
  const [enrolledStudents, setEnrolledStudents] = useState<EnrolledStudent[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, string>>({});
  const [realtimeReady, setRealtimeReady] = useState(false);

  const [chatTarget, setChatTarget] = useState("");
  const [chatMsg, setChatMsg] = useState("");
  const channelRef = useRef<RealtimeChannel | null>(null);

  // 1. Fetch real students for this proctor's school
  useEffect(() => {
    const supabase = createClient();
    const instName = profile.institution
      ? profile.institution.replace(/\s*\([^)]+\)\s*$/, "").trim()
      : "";

    let q = supabase
      .from("profiles")
      .select("id, full_name, email, institution")
      .eq("role", "mahasiswa");

    if (instName && !profile.isSuperadmin) {
      q = q.ilike("institution", `%${instName}%`);
    }

    q.then(({ data }) => {
      if (data && data.length > 0) {
        setEnrolledStudents(
          data.map((u) => ({
            id: u.id,
            name: u.full_name || u.email,
            email: u.email,
            unit: u.institution || instName,
          }))
        );
      }
    });
  }, [profile.institution, profile.isSuperadmin]);

  // 2. Fetch proctor logs
  useEffect(() => {
    fetchProctorLogsFromSupabase().then((logs) => {
      if (logs && logs.length > 0) setProctorLogs(logs);
    });
  }, [setProctorLogs]);

  // 3. Realtime Supabase presence + broadcast channel
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel("arci-proctor-live", {
      config: { presence: { key: "proctor-console" } },
    });

    const handleNewOrUpdatedStudent = (stu: LiveStudentPresence, img?: string) => {
      setLiveStudents((prev) => {
        const next = [...prev];
        const idx = next.findIndex(
          (s) => s.sessionId === stu.sessionId || s.name === stu.name
        );
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...stu, lastSeen: Date.now() };
        } else {
          next.push({ ...stu, lastSeen: Date.now() });
        }
        return next;
      });

      if (img && stu.sessionId) {
        setSnapshots((prev) => ({
          ...prev,
          [stu.sessionId]: img,
        }));
      }

      setChatTarget((prev) => prev || stu.sessionId);
    };

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<LiveStudentPresence>();
        const list: LiveStudentPresence[] = [];
        Object.values(state).forEach((entries) => {
          if (entries && entries[0] && entries[0].sessionId) {
            list.push(entries[0]);
          }
        });
        if (list.length > 0) {
          setLiveStudents((prev) => {
            const map = new Map<string, LiveStudentPresence>();
            prev.forEach((s) => map.set(s.sessionId, s));
            list.forEach((s) => map.set(s.sessionId, s));
            return Array.from(map.values());
          });
          setChatTarget((prev) => prev || list[0].sessionId);
        }
      })
      .on("presence", { event: "join" }, ({ newPresences }) => {
        const arr = (newPresences ?? []) as unknown as LiveStudentPresence[];
        arr.forEach((stu) => {
          if (stu && stu.sessionId) handleNewOrUpdatedStudent(stu);
        });
      })
      .on("broadcast", { event: "heartbeat" }, ({ payload }) => {
        if (!payload?.name) return;
        const sid = payload.sessionId || `session-${payload.name}`;
        const studentEntry: LiveStudentPresence = {
          sessionId: sid,
          name: payload.name,
          meta: payload.meta || profile.institution || "",
          examTitle: payload.examTitle || "Asesmen Sumatif",
          answeredCount: payload.answeredCount ?? 0,
          totalQuestions: payload.totalQuestions ?? 0,
          integrity: payload.integrity ?? 100,
          alert: payload.alert ?? null,
          paused: Boolean(payload.paused),
          cameraActive: Boolean(payload.cameraActive),
        };
        handleNewOrUpdatedStudent(studentEntry, payload.image);
      })
      .on("broadcast", { event: "snapshot" }, ({ payload }) => {
        if (payload?.sessionId && payload?.image) {
          setSnapshots((prev) => ({
            ...prev,
            [payload.sessionId]: payload.image,
          }));
        }
      })
      .on("broadcast", { event: "anomaly" }, ({ payload }) => {
        if (payload?.name && payload?.message) {
          const time = new Date().toLocaleTimeString("id-ID", {
            hour12: false,
          });
          addProctorLog(
            `${time} — [LIVE] ${payload.name}: ${payload.message}`
          );
          setLiveStudents((prev) => {
            const next = [...prev];
            const sid = payload.sessionId || `session-${payload.name}`;
            const idx = next.findIndex(
              (s) => s.sessionId === sid || s.name === payload.name
            );
            if (idx >= 0) {
              next[idx] = { ...next[idx], alert: payload.message };
            } else {
              next.push({
                sessionId: sid,
                name: payload.name,
                meta: profile.institution || "SMPN 1 Cilegon",
                examTitle: "Asesmen Sumatif",
                answeredCount: 0,
                totalQuestions: 10,
                integrity: 85,
                alert: payload.message,
                paused: false,
                cameraActive: false,
                lastSeen: Date.now(),
              });
            }
            return next;
          });
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeReady(true);
        }
      });

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [addProctorLog, profile.institution]);

  function sendLiveAction(
    targetId: string,
    targetName: string,
    type: "warn" | "pause" | "message",
    extra?: { paused?: boolean; text?: string }
  ) {
    channelRef.current
      ?.send({
        type: "broadcast",
        event: "proctor_action",
        payload: { targetId, type, ...extra },
      })
      .catch(() => {});

    const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
    if (type === "warn") {
      const msg = `[LIVE] Peringatan dikirim ke ${targetName} (${targetId}).`;
      addProctorLog(`${time} — ${msg}`);
      addProctorLogToSupabase({
        studentName: targetName,
        eventType: "warn",
        message: msg,
        proctorId: profile.isDemo ? undefined : profile.id,
      });
    } else if (type === "pause") {
      const msg = `[LIVE] Sesi ${targetName} ${
        extra?.paused ? "dijeda" : "dilanjutkan"
      }.`;
      addProctorLog(`${time} — ${msg}`);
      addProctorLogToSupabase({
        studentName: targetName,
        eventType: extra?.paused ? "pause" : "resume",
        message: msg,
        proctorId: profile.isDemo ? undefined : profile.id,
      });
    } else if (type === "message" && extra?.text) {
      const msg = `[LIVE] Pesan ke ${targetName}: "${extra.text}"`;
      addProctorLog(`${time} — ${msg}`);
      addProctorLogToSupabase({
        studentName: targetName,
        eventType: "message",
        message: msg,
        proctorId: profile.isDemo ? undefined : profile.id,
      });
    }
  }

  function sendDirectMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!chatMsg.trim()) return;
    const liveMatch = liveStudents.find((s) => s.sessionId === chatTarget);
    if (liveMatch) {
      sendLiveAction(liveMatch.sessionId, liveMatch.name, "message", {
        text: chatMsg.trim(),
      });
    } else {
      const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
      addProctorLog(
        `${time} — Pesan pengawas ke ${chatTarget || "Peserta"}: "${chatMsg.trim()}"`
      );
    }
    setChatMsg("");
  }

  function exportLogs() {
    const content = proctorLogs.join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "proctor-logs.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  const filteredLive = liveStudents.filter((stu) => {
    if (filter === "Anomali") return Boolean(stu.alert);
    if (filter === "Dijeda") return stu.paused;
    return true;
  });

  const liveNames = new Set(liveStudents.map((s) => s.name.toLowerCase()));
  const notStartedStudents = enrolledStudents.filter(
    (e) => !liveNames.has(e.name.toLowerCase())
  );

  const showDemoFallback = enrolledStudents.length === 0 && liveStudents.length === 0;

  return (
    <DashboardShell
      roleLabel="Konsol Pengawas (Proctor)"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={PROCTOR_NAV}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  realtimeReady
                    ? "bg-tertiary-fixed text-on-tertiary-fixed"
                    : "bg-surface-container text-on-surface-variant"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
                {realtimeReady
                  ? `Supabase Realtime Aktif (${liveStudents.length} Peserta Live)`
                  : "Menghubungkan Realtime..."}
              </span>
            </div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Konsol Pengawas — {profile.fullName}
              {profile.institution && (
                <span className="text-sm font-normal text-on-surface-variant block sm:inline sm:ml-2">
                  • {profile.institution}
                </span>
              )}
            </h1>
            <p className="font-body-md text-on-surface-variant text-xs sm:text-sm">
              Siswa yang membuka ruang ujian di HP/Laptop otomatis muncul pada kartu di bawah ini secara waktu-nyata.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(["Semua", "Anomali", "Dijeda"] as StreamFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  filter === f
                    ? "bg-secondary text-on-secondary"
                    : "bg-surface-container-lowest text-on-surface-variant"
                }`}
              >
                {f}
              </button>
            ))}
            <button
              type="button"
              onClick={exportLogs}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
            >
              Ekspor Log
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Live Students & School Roster */}
          <section className="lg:col-span-8 space-y-6">
            {/* Live Students */}
            {filteredLive.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline-sm text-primary font-bold flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-ping" />
                    Peserta Ujian Sedang Berlangsung ({filteredLive.length})
                  </h2>
                  <span className="text-xs text-on-surface-variant font-semibold">
                    Live Feed Kamera &amp; Anomali
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredLive.map((stu) => (
                    <div
                      key={stu.sessionId}
                      className={`bg-surface-container-lowest rounded-xl p-4 shadow-sm border-2 ${
                        stu.alert ? "border-error" : "border-secondary"
                      } space-y-3`}
                    >
                      <div className="aspect-video rounded-lg bg-primary-container text-on-primary overflow-hidden flex flex-col items-center justify-center relative">
                        {snapshots[stu.sessionId] ? (
                          <img
                            src={snapshots[stu.sessionId]}
                            alt={`Kamera ${stu.name}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <>
                            <span className="material-symbols-outlined text-[36px] opacity-80">
                              {stu.paused ? "pause_circle" : "videocam"}
                            </span>
                            <span className="text-xs opacity-75 mt-1">
                              {stu.cameraActive
                                ? "Menunggu frame webcam..."
                                : "Kamera Nonaktif / Menghubungkan"}
                            </span>
                          </>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-secondary text-on-secondary text-[10px] font-bold">
                          LIVE • {stu.answeredCount}/{stu.totalQuestions} Soal
                        </span>
                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded text-[11px] font-bold ${
                            stu.integrity < 85
                              ? "bg-error text-on-error"
                              : "bg-tertiary-fixed text-on-tertiary-fixed"
                          }`}
                        >
                          Integritas {stu.integrity}%
                        </span>
                      </div>

                      <div>
                        <div className="font-label-lg text-primary font-bold">
                          {stu.name}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                          {stu.examTitle} • {stu.meta || profile.institution}
                        </div>
                      </div>

                      {stu.alert && (
                        <div className="p-2 rounded-lg bg-error-container text-on-error-container text-xs font-semibold flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px]">
                            warning
                          </span>
                          <span>Anomali: {stu.alert}</span>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            sendLiveAction(stu.sessionId, stu.name, "warn")
                          }
                          className="flex-1 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold"
                        >
                          Beri Peringatan
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            sendLiveAction(stu.sessionId, stu.name, "pause", {
                              paused: !stu.paused,
                            })
                          }
                          className="flex-1 py-1.5 rounded-lg bg-error-container text-on-error-container text-xs font-semibold"
                        >
                          {stu.paused ? "Lanjutkan Sesi" : "Jeda Sesi"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/25 text-center space-y-2">
                <span className="material-symbols-outlined text-[36px] text-secondary">
                  sensors
                </span>
                <h3 className="font-headline-sm text-sm font-bold text-primary">
                  Menunggu Peserta Masuk ke Ruang Ujian
                </h3>
                <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                  Siswa yang login di perangkatnya dan mengklik <strong>Mulai Ujian</strong> akan langsung tampil otomatis di sini secara live.
                </p>
              </div>
            )}

            {/* Registered Students of School */}
            {notStartedStudents.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline-sm text-primary font-bold text-sm">
                    Daftar Siswa {profile.institution} (Belum Masuk Sesi Ujian)
                  </h2>
                  <span className="text-xs text-on-surface-variant font-medium">
                    {notStartedStudents.length} Siswa Terdaftar
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {notStartedStudents.map((s) => (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant/20 flex items-center justify-between gap-3 shadow-xs"
                    >
                      <div>
                        <div className="font-label-md text-primary font-bold text-xs sm:text-sm">
                          {s.name}
                        </div>
                        <div className="text-[11px] text-on-surface-variant">
                          {s.email} • {s.unit}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant text-[10px] font-semibold shrink-0">
                        Standby
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Fallback Demo Streams only when 0 real students enrolled */}
            {showDemoFallback && (
              <div className="space-y-3">
                <h2 className="font-headline-sm text-on-surface-variant font-bold text-sm">
                  Simulasi Peserta Demo ({streams.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {streams.map((s) => (
                    <div
                      key={s.id}
                      className={`bg-surface-container-lowest rounded-xl p-4 shadow-sm border ${
                        s.alert ? "border-error" : "border-outline-variant/25"
                      } space-y-3`}
                    >
                      <div className="aspect-video rounded-lg bg-primary-container text-on-primary flex flex-col items-center justify-center relative">
                        <span className="material-symbols-outlined text-[36px] opacity-80">
                          {s.paused ? "pause_circle" : "person"}
                        </span>
                        <span className="text-xs opacity-75 mt-1">
                          {s.paused ? "Sesi Dijeda" : "Simulasi Feed"}
                        </span>
                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded text-[11px] font-bold ${
                            s.alert
                              ? "bg-error text-on-error"
                              : "bg-tertiary-fixed text-on-tertiary-fixed"
                          }`}
                        >
                          Integritas {s.integrity}%
                        </span>
                      </div>

                      <div>
                        <div className="font-label-lg text-primary font-bold">
                          {s.name}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                          {s.meta}
                        </div>
                      </div>

                      {s.alert && (
                        <div className="p-2 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                          Anomali: {s.alert}
                        </div>
                      )}

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => warnStream(s.id)}
                          className="flex-1 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold"
                        >
                          Beri Peringatan
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePauseStream(s.id)}
                          className="flex-1 py-1.5 rounded-lg bg-error-container text-on-error-container text-xs font-semibold"
                        >
                          {s.paused ? "Lanjutkan Sesi" : "Jeda Sesi"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Direct Message & Anomaly Log Panel */}
          <aside className="lg:col-span-4 space-y-4">
            <form
              onSubmit={sendDirectMessage}
              className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20 space-y-3"
            >
              <h2 className="font-headline-sm text-primary font-bold">
                Kirim Pesan Pengawas
              </h2>
              <select
                value={chatTarget}
                onChange={(e) => setChatTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs font-semibold"
              >
                {liveStudents.map((stu) => (
                  <option key={stu.sessionId} value={stu.sessionId}>
                    [LIVE AKTIF] {stu.name} ({stu.sessionId})
                  </option>
                ))}
                {enrolledStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.email})
                  </option>
                ))}
                {showDemoFallback &&
                  streams.map((s) => (
                    <option key={s.id} value={s.name}>
                      [Simulasi] {s.name} ({s.id})
                    </option>
                  ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chatMsg}
                  onChange={(e) => setChatMsg(e.target.value)}
                  placeholder="Tulis instruksi singkat..."
                  className="flex-1 px-3 py-2 rounded-lg bg-surface-container-low text-xs focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold transition-colors"
                >
                  Kirim
                </button>
              </div>
            </form>

            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline-sm text-primary font-bold">
                  Log Insiden &amp; Intervensi ({proctorLogs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setProctorLogs([])}
                  className="text-[11px] text-on-surface-variant hover:text-primary"
                >
                  Bersihkan
                </button>
              </div>
              <div
                tabIndex={0}
                role="region"
                aria-label="Daftar Log Insiden Pengawasan"
                className="space-y-2 max-h-[380px] overflow-y-auto pr-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-secondary"
              >
                {proctorLogs.map((log, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-surface-container-low text-xs font-mono text-on-surface-variant leading-relaxed"
                  >
                    {log}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </DashboardShell>
  );
}
