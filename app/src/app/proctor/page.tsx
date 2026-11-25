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
  { label: "Analitik Ujian", href: "/instructor/analytics", icon: "analytics" },
  { label: "Admin Institusi", href: "/admin", icon: "admin_panel_settings" },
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
  const [snapshots, setSnapshots] = useState<Record<string, string>>({});
  const [realtimeReady, setRealtimeReady] = useState(false);

  const [chatTarget, setChatTarget] = useState("");
  const [chatMsg, setChatMsg] = useState("");
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    fetchProctorLogsFromSupabase().then((logs) => {
      if (logs && logs.length > 0) setProctorLogs(logs);
    });
  }, [setProctorLogs]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel("arci-proctor-live");

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<LiveStudentPresence>();
        const list: LiveStudentPresence[] = [];
        Object.values(state).forEach((entries) => {
          if (entries[0]) list.push(entries[0]);
        });
        setLiveStudents(list);
        if (list.length > 0) {
          setChatTarget((prev) => prev || list[0].sessionId);
        }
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
  }, [addProctorLog]);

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
    const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
    addProctorLog(`${time} — Log pengawasan diekspor ke proctor-logs.txt.`);
  }

  const visibleDemoStreams = streams.filter((s) => {
    if (filter === "Anomali") return Boolean(s.alert);
    if (filter === "Dijeda") return s.paused;
    return true;
  });

  return (
    <DashboardShell
      roleLabel="Konsol Pengawas (Proctor)"
      userName="Hendra Wijaya, S.Kom."
      userMeta="Lisensi Pengawas: PRC-8842"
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
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Buka{" "}
              <Link
                href="/student/exam"
                target="_blank"
                className="text-secondary font-semibold underline"
              >
                /student/exam
              </Link>{" "}
              di tab lain untuk mengetes aliran kamera, deteksi pindah tab,
              pesan, dan jeda sesi secara live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
          {/* Left: Live Students + Fallback Demo Streams */}
          <section className="lg:col-span-8 space-y-6">
            {liveStudents.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-headline-sm text-primary font-bold">
                  Peserta Live Terhubung ({liveStudents.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {liveStudents.map((stu) => (
                    <div
                      key={stu.sessionId}
                      className={`bg-surface-container-lowest rounded-xl p-4 shadow-sm border-2 ${
                        stu.alert ? "border-error" : "border-secondary"
                      } space-y-3`}
                    >
                      <div className="aspect-video rounded-lg bg-primary-container text-on-primary overflow-hidden flex flex-col items-center justify-center relative">
                        {snapshots[stu.sessionId] ? (
                          // eslint-disable-next-line @next/next/no-img-element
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
                                ? "Menunggu frame..."
                                : "Tanpa Kamera (Tab-Lock Aktif)"}
                            </span>
                          </>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-secondary text-on-secondary text-[10px] font-bold">
                          LIVE • {stu.answeredCount}/{stu.totalQuestions}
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
                          {stu.examTitle} • {stu.sessionId}
                        </div>
                      </div>

                      {stu.alert && (
                        <div className="p-2 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                          Anomali: {stu.alert}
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
            )}

            {/* Demo / Simulation Streams */}
            <div className="space-y-3">
              <h2 className="font-headline-sm text-on-surface-variant font-bold text-sm">
                Simulasi Peserta ({visibleDemoStreams.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {visibleDemoStreams.map((s) => (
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
                    [LIVE] {stu.name} ({stu.sessionId})
                  </option>
                ))}
                {streams.map((s) => (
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
                  className="px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
                >
                  Kirim
                </button>
              </div>
            </form>

            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20 space-y-3">
              <h2 className="font-headline-sm text-primary font-bold">
                Log Insiden &amp; Intervensi ({proctorLogs.length})
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {proctorLogs.map((entry, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-surface-container-low text-xs text-on-surface"
                  >
                    {entry}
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
