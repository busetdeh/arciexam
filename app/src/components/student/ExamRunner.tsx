"use client";

import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuthUser } from "@/hooks/useAuthUser";
import { createClient } from "@/lib/supabase/client";
import {
  addProctorLogToSupabase,
  fetchExamsFromSupabase,
} from "@/lib/supabase/dbSync";
import { matchExamToStudent } from "@/lib/schoolFilter";
import { useExamStore } from "@/store/examStore";

export function ExamRunner({ examId }: { examId?: string }) {
  const router = useRouter();
  const { exams, setExams, recordServerAttempt } = useExamStore();
  const { profile } = useAuthUser("M. Rayhan Al-Farisi", "Peserta Ujian");

  const eligibleExams = exams.filter(
    (e) => e.status === "Published" && matchExamToStudent(e, profile.institution)
  );

  const exam =
    examId
      ? exams.find((e) => e.id === examId)
      : eligibleExams[0] ?? exams.find((e) => e.status === "Published") ?? exams[0];

  const isClassMatch = exam ? matchExamToStudent(exam, profile.institution) : true;

  const [sessionId] = useState(
    () => `stu-${Math.random().toString(36).slice(2, 8)}`
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    if (typeof window === "undefined" || !exam) return {};
    try {
      const saved = localStorage.getItem(`arci-draft-${exam.id}`);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, string>;
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(
    (exam?.durationMinutes ?? 90) * 60
  );
  const [lastSaved, setLastSaved] = useState<string>("Baru saja");
  const [autoSaveBadge, setAutoSaveBadge] = useState<string>("Siap");
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [accessCodeInput, setAccessCodeInput] = useState("");
  const [examLoading, setExamLoading] = useState(
    Boolean(examId && !exams.some((item) => item.id === examId))
  );
  const attemptIdRef = useRef("");

  // Live Proctoring states
  const [integrity, setIntegrity] = useState(100);
  const [lastAlert, setLastAlert] = useState<string | null>(null);
  const [pausedByProctor, setPausedByProctor] = useState(false);
  const [proctorBanner, setProctorBanner] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState("Menghubungkan...");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const questionTimingsRef = useRef<Record<string, number>>({});

  // Auto-dismiss floating notifications (unless exam paused by proctor)
  useEffect(() => {
    if (!proctorBanner || pausedByProctor) return;
    const timer = setTimeout(() => setProctorBanner(null), 10000);
    return () => clearTimeout(timer);
  }, [proctorBanner, pausedByProctor]);

  useEffect(() => {
    if (!lastAlert) return;
    const timer = setTimeout(() => setLastAlert(null), 8000);
    return () => clearTimeout(timer);
  }, [lastAlert]);

  // Fetch the latest bank of exams. When an ID is supplied, never render a
  // different fallback exam while the requested exam is being hydrated.
  useEffect(() => {
    let active = true;
    fetchExamsFromSupabase()
      .then((rows) => {
        if (!active) return;
        if (rows && rows.length > 0) {
          const requestedExam = examId
            ? rows.find((item) => item.id === examId)
            : undefined;
          if (requestedExam) {
            setSecondsLeft(requestedExam.durationMinutes * 60);
            try {
              const saved = localStorage.getItem(
                `arci-draft-${requestedExam.id}`
              );
              const parsed = saved
                ? (JSON.parse(saved) as Record<string, string>)
                : {};
              setAnswers(parsed && typeof parsed === "object" ? parsed : {});
            } catch {
              setAnswers({});
            }
          }
          setExams(rows);
        }
      })
      .finally(() => {
        if (active) setExamLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId, setExams]);

  // Initialize stable draft attempt ID
  useEffect(() => {
    if (!attemptIdRef.current) {
      attemptIdRef.current = `att-draft-${exam?.id ?? "ex"}-${Date.now().toString(36)}`;
    }
  }, [exam?.id]);

  // Persist local draft immediately when answers change
  useEffect(() => {
    if (!exam || submitted) return;
    try {
      localStorage.setItem(`arci-draft-${exam.id}`, JSON.stringify(answers));
    } catch {
      // ignore
    }
  }, [answers, exam, submitted]);

  // Auto-save draft to server every 30s
  useEffect(() => {
    if (!exam || submitted) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            attemptId: attemptIdRef.current,
            examId: exam.id,
            answers,
            integrityScore: integrity,
          }),
        });
        if (res.ok) {
          const timeStr = new Date().toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          });
          setLastSaved(timeStr);
          setAutoSaveBadge(`Tersimpan ${timeStr}`);
        }
      } catch {
        // silent fallback
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [exam, submitted, answers, integrity]);

  // Warn before closing tab during active exam
  useEffect(() => {
    if (submitted) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [submitted]);

  // Countdown timer + per-question time tracking (pauses when proctor pauses session)
  const activeQuestionId = exam?.questions[currentIdx]?.id;
  useEffect(() => {
    const timer = setInterval(() => {
      if (!pausedByProctor && !submitted) {
        setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
        if (activeQuestionId) {
          questionTimingsRef.current[activeQuestionId] =
            (questionTimingsRef.current[activeQuestionId] ?? 0) + 1;
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [pausedByProctor, submitted, activeQuestionId]);

  // Local webcam + Web Audio VAD stream
  useEffect(() => {
    if (!exam?.proctoring) return;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let vadInterval: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    const startMedia = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 180 },
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setCameraActive(true);
        setMicActive(stream.getAudioTracks().length > 0);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        // Web Audio API Voice Activity Detection (VAD)
        if (stream.getAudioTracks().length > 0 && typeof AudioContext !== "undefined") {
          audioCtx = new AudioContext();
          const src = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          let lastVadAlert = 0;

          vadInterval = setInterval(() => {
            analyser.getByteFrequencyData(dataArray);
            const avgVol =
              dataArray.reduce((sum, v) => sum + v, 0) / dataArray.length;
            const now = Date.now();
            if (avgVol > 65 && now - lastVadAlert > 15000) {
              lastVadAlert = now;
              const msg = "Terdeteksi suara sekunder di sekitar peserta (VAD)";
              setIntegrity((v) => Math.max(0, v - 4));
              setLastAlert(msg);
              channelRef.current
                ?.send({
                  type: "broadcast",
                  event: "anomaly",
                  payload: { sessionId, name: profile.fullName, message: msg },
                })
                .catch(() => {});
              addProctorLogToSupabase({
                examId: exam.id,
                studentId: profile.isDemo ? undefined : profile.id,
                studentName: profile.fullName,
                eventType: "vad_alert",
                message: msg,
              });
            }
          }, 2000);
        }
      } catch {
        // Fallback: video-only if microphone permission denied
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 320, height: 180 },
            audio: false,
          });
          if (!cancelled) {
            setCameraActive(true);
            setMicActive(false);
            if (videoRef.current) videoRef.current.srcObject = stream;
          }
        } catch {
          if (!cancelled) {
            setCameraActive(false);
            setMicActive(false);
          }
        }
      }
    };

    startMedia();

    return () => {
      cancelled = true;
      if (vadInterval) clearInterval(vadInterval);
      audioCtx?.close().catch(() => {});
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [exam?.proctoring, exam?.id, sessionId, profile.fullName, profile.id, profile.isDemo]);

  // Supabase Realtime Presence + Broadcast channel
  useEffect(() => {
    if (!exam) return;
    const supabase = createClient();
    const channel = supabase.channel("arci-proctor-live", {
      config: { presence: { key: sessionId } },
    });

    channel
      .on("broadcast", { event: "proctor_action" }, ({ payload }) => {
        if (payload?.targetId !== sessionId) return;
        if (payload.type === "warn") {
          setIntegrity((v) => Math.max(0, v - 5));
          setProctorBanner(
            "Peringatan dari Pengawas: Harap tetap fokus pada layar ujian."
          );
        } else if (payload.type === "pause") {
          setPausedByProctor(Boolean(payload.paused));
          setProctorBanner(
            payload.paused
              ? "Sesi Anda dijeda sementara oleh Pengawas."
              : "Sesi Anda dilanjutkan kembali oleh Pengawas."
          );
        } else if (payload.type === "message" && payload.text) {
          setProctorBanner(`Pesan Pengawas: ${payload.text}`);
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("Live Terhubung");
          const payload = {
            sessionId,
            name: profile.fullName,
            meta: `${exam.id} • ${profile.institution}`,
            examTitle: exam.title,
            answeredCount: Object.keys(answers).length,
            totalQuestions: exam.questions.length,
            integrity,
            alert: lastAlert,
            paused: pausedByProctor,
            cameraActive,
          };
          await channel.track(payload);
          channel.send({
            type: "broadcast",
            event: "heartbeat",
            payload,
          }).catch(() => {});
        }
      });

    channelRef.current = channel;

    return () => {
      channel.send({
        type: "broadcast",
        event: "student_leave",
        payload: { sessionId, name: profile.fullName },
      }).catch(() => {});
      channel.untrack().catch(() => {});
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, exam?.id, profile.fullName]);

  // Update presence whenever key states change
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch || !exam) return;
    ch.track({
      sessionId,
      name: profile.fullName,
      meta: `${exam.id} • ${profile.institution}`,
      examTitle: exam.title,
      answeredCount: Object.keys(answers).length,
      totalQuestions: exam.questions.length,
      integrity,
      alert: lastAlert,
      paused: pausedByProctor,
      cameraActive,
    }).catch(() => {});
  }, [
    sessionId,
    exam,
    profile.fullName,
    profile.institution,
    answers,
    integrity,
    lastAlert,
    pausedByProctor,
    cameraActive,
  ]);

  // Periodic lightweight webcam snapshot & student heartbeat broadcast (every 3s)
  useEffect(() => {
    const interval = setInterval(() => {
      const ch = channelRef.current;
      if (!ch || !exam) return;
      const vid = videoRef.current;
      let dataUrl: string | undefined = undefined;

      if (vid && cameraActive && vid.readyState >= 2) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 200;
          canvas.height = 112;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            dataUrl = canvas.toDataURL("image/jpeg", 0.45);
          }
        } catch {
          // ignore
        }
      }

      // Always broadcast heartbeat to ensure proctor sees student card
      ch.send({
        type: "broadcast",
        event: "heartbeat",
        payload: {
          sessionId,
          name: profile.fullName,
          meta: `${exam.id} • ${profile.institution}`,
          examTitle: exam.title,
          answeredCount: Object.keys(answers).length,
          totalQuestions: exam.questions.length,
          integrity,
          alert: lastAlert,
          paused: pausedByProctor,
          cameraActive,
          image: dataUrl,
        },
      }).catch(() => {});

      if (dataUrl) {
        ch.send({
          type: "broadcast",
          event: "snapshot",
          payload: { sessionId, image: dataUrl },
        }).catch(() => {});
      }

      // AI Proctoring: camera obstruction / low-luminance detection
      if (dataUrl && vid) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 100;
          canvas.height = 56;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let totalLum = 0;
            for (let i = 0; i < pixels.length; i += 16) {
              totalLum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
            }
            const avgLum = totalLum / (pixels.length / 16);
            if (avgLum < 15) {
              const msg = "Kamera tertutup atau pencahayaan terlalu gelap";
              setIntegrity((v) => Math.max(0, v - 5));
              setLastAlert(msg);
              ch.send({
                type: "broadcast",
                event: "anomaly",
                payload: { sessionId, name: profile.fullName, message: msg },
              }).catch(() => {});
              addProctorLogToSupabase({
                examId: exam?.id,
                studentId: profile.isDemo ? undefined : profile.id,
                studentName: profile.fullName,
                eventType: "ai_alert",
                message: msg,
              });
            }
          }
        } catch {
          // ignore canvas pixel access errors
        }
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [cameraActive, sessionId, exam, answers, integrity, lastAlert, pausedByProctor, profile.fullName, profile.institution, profile.id, profile.isDemo]);

  // Tab switch / visibility anomaly detection
  useEffect(() => {
    function handleVisibility() {
      if (document.hidden) {
        const msg = "Perpindahan tab / jendela terdeteksi";
        setIntegrity((v) => Math.max(0, v - 8));
        setLastAlert(msg);
        channelRef.current
          ?.send({
            type: "broadcast",
            event: "anomaly",
            payload: {
              sessionId,
              name: profile.fullName,
              message: msg,
            },
          })
          .catch(() => {});
        addProctorLogToSupabase({
          examId: exam?.id,
          studentId: profile.isDemo ? undefined : profile.id,
          studentName: profile.fullName,
          eventType: "tab_switch",
          message: msg,
        });
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [sessionId, exam?.id, profile.fullName, profile.id, profile.isDemo]);

  if (examLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6 text-center">
        <p className="text-sm font-semibold text-on-surface-variant animate-pulse">
          Memuat bank soal ujian terbaru...
        </p>
      </div>
    );
  }

  if (!exam || exam.questions.length === 0) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="font-headline-md text-primary font-bold">
          Ujian tidak ditemukan atau belum memiliki soal
        </h1>
        <Link
          href="/student"
          className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-bold"
        >
          Kembali ke Dasbor
        </Link>
      </div>
    );
  }

  const question = exam.questions[currentIdx] ?? exam.questions[0];
  const hh = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
  const mm = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  const selected = answers[question.id] ?? "";
  const isFlagged = Boolean(flagged[question.id]);
  const answeredCount = Object.keys(answers).length;

  function selectOption(optionId: string) {
    setAnswers((prev) => ({ ...prev, [question.id]: optionId }));
    setLastSaved(
      new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
  }

  async function handleConfirmSubmit() {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    if (!exam) {
      setSubmitError("Ujian belum selesai dimuat. Silakan coba lagi.");
      setSubmitting(false);
      return;
    }

    // Demo accounts are stored locally and do not have a Supabase session.
    // Keep the demo flow usable without weakening the authenticated API path.
    if (profile.isDemo) {
      if (exam.accessCode && accessCodeInput.trim() !== exam.accessCode) {
        setSubmitError("Kode akses ujian tidak valid.");
        setSubmitting(false);
        return;
      }

      const localAttempt = useExamStore.getState().submitAttempt(
        exam.id,
        profile.fullName,
        answers
      );
      setSubmitted(true);
      try {
        localStorage.removeItem(`arci-draft-${exam.id}`);
      } catch {
        // ignore
      }
      router.push(`/student/results/${localAttempt.id}`);
      return;
    }

    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: exam.id,
          answers: {
            ...answers,
            __timings: JSON.stringify(questionTimingsRef.current),
          },
          accessCode: accessCodeInput.trim() || undefined,
          integrityScore: integrity,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        attemptId?: string;
        score?: number;
        correctCount?: number;
        totalQuestions?: number;
        sha256?: string;
        studentName?: string;
        submittedAt?: string;
      };

      if (!res.ok || !data.attemptId) {
        setSubmitError(data.error ?? "Pengumpulan ujian ditolak oleh server.");
        setSubmitting(false);
        return;
      }

      recordServerAttempt({
        id: data.attemptId,
        examId: exam.id,
        examTitle: exam.title,
        studentName: profile.fullName || data.studentName || "Peserta",
        submittedAt: data.submittedAt ?? new Date().toLocaleString("id-ID"),
        answers,
        score: data.score ?? 0,
        correctCount: data.correctCount ?? 0,
        totalQuestions: data.totalQuestions ?? exam.questions.length,
        integrityScore: integrity,
        sha256: data.sha256 ?? "",
        regradeRequested: false,
      });
      setSubmitted(true);
      try {
        localStorage.removeItem(`arci-draft-${exam.id}`);
      } catch {
        // ignore
      }
      router.push(`/student/results/${data.attemptId}`);
    } catch {
      setSubmitError("Gagal menghubungi server penilaian. Periksa koneksi Anda.");
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface select-none flex flex-col">
      {/* Proctor Pause Lock Overlay */}
      {pausedByProctor && (
        <div className="fixed inset-0 z-[60] bg-primary/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-on-primary space-y-3">
          <span className="material-symbols-outlined text-[56px] text-secondary-fixed">
            pause_circle
          </span>
          <h2 className="font-headline-lg font-bold">
            Sesi Ujian Dijeda Sementara
          </h2>
          <p className="max-w-md text-sm text-primary-fixed-dim">
            Pengawas menjeda sesi Anda sementara. Harap menunggu instruksi
            pengawas sebelum melanjutkan pengerjaan soal.
          </p>
        </div>
      )}

      {/* Sticky Exam Header */}
      <header className="fixed top-0 w-full z-50 h-16 sm:h-20 bg-surface-container-lowest/95 backdrop-blur-md shadow-[0_1px_8px_rgba(15,32,66,0.06)] px-3 sm:px-6 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link href="/student" className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center">
              <span className="material-symbols-outlined text-secondary-fixed text-[18px]">
                verified_user
              </span>
            </div>
            <span className="font-headline-sm text-base sm:text-headline-sm text-primary font-bold">
              ARCI<span className="text-secondary">EXAM</span>
            </span>
          </Link>
          <span className="hidden md:inline-block text-xs font-semibold text-on-surface-variant truncate max-w-xs">
            {exam.title}
            {(exam.className || exam.subject) && (
              <span className="ml-2 font-normal">
                {[exam.className, exam.subject].filter(Boolean).join(" • ")}
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 text-xs text-on-tertiary-container font-semibold">
            <span className="w-2 h-2 rounded-full bg-on-tertiary-container animate-pulse" />
            <span>{realtimeStatus}</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-container-low rounded-xl">
            <span className="font-label-timer text-sm sm:text-label-timer text-primary tabular-nums">
              {hh}:{mm}:{ss}
            </span>
            <span className="material-symbols-outlined text-secondary text-[20px]">
              timer
            </span>
          </div>
          <Link
            href="/student"
            className="w-8 h-8 rounded-full bg-primary flex items-center justify-center"
            title="Dasbor Peserta"
          >
            <span className="material-symbols-outlined text-on-primary text-[18px]">
              person
            </span>
          </Link>
        </div>
      </header>

      {/* Floating Notifications (Attached directly under Nav Header) */}
      <div className="fixed top-16 sm:top-20 inset-x-0 z-40 px-3 sm:px-6 pt-2 pointer-events-none flex flex-col items-center gap-2">
        {/* Proctor Notification / Warning Banner */}
        {proctorBanner && (
          <div className="pointer-events-auto w-full max-w-4xl p-3 sm:p-3.5 rounded-2xl bg-error text-on-error backdrop-blur-md shadow-2xl border border-white/20 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold transition-all">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px] text-white">
                  campaign
                </span>
              </span>
              <span className="truncate sm:whitespace-normal">{proctorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setProctorBanner(null)}
              className="px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition-colors shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Anomaly / System Alert (Tab switch, VAD noise, camera issue) */}
        {lastAlert && !proctorBanner && (
          <div className="pointer-events-auto w-full max-w-4xl p-3 sm:p-3.5 rounded-2xl bg-amber-600 text-white backdrop-blur-md shadow-2xl border border-white/20 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold transition-all">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px] text-white">
                  warning
                </span>
              </span>
              <span className="truncate sm:whitespace-normal">{lastAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => setLastAlert(null)}
              className="px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition-colors shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Class Mismatch Notice if applicable */}
        {!isClassMatch && !profile.isDemo && (
          <div className="pointer-events-auto w-full max-w-4xl p-2.5 sm:p-3 rounded-2xl bg-amber-500 text-white backdrop-blur-md shadow-xl border border-white/20 flex items-center justify-between gap-2.5 text-xs font-semibold transition-all">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[18px] shrink-0">
                info
              </span>
              <span>
                Perhatian: Ujian ini untuk <strong>{exam.className || "kelas lain"}</strong> (Anda terdaftar di {profile.institution}).
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Workspace */}
      <main className="flex-1 pt-20 sm:pt-24 pb-10 px-3 sm:px-6 max-w-7xl w-full mx-auto space-y-4">

        {(exam.className || exam.subject) && (
          <div className="rounded-xl bg-surface-container-lowest px-4 py-3 shadow-sm border border-outline-variant/20">
            <p className="text-xs font-bold text-primary">{exam.title}</p>
            <p className="text-xs text-on-surface-variant mt-0.5">
              {[exam.className, exam.subject].filter(Boolean).join(" • ")}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Question Canvas */}
          <section className="lg:col-span-8 space-y-5">
            <div className="bg-surface-container-lowest rounded-xl p-4 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded bg-surface-container-high text-primary text-xs font-bold">
                    {question.section}
                  </span>
                  <span className="font-headline-sm text-primary font-bold">
                    Soal No. {currentIdx + 1} / {exam.questions.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({
                      ...prev,
                      [question.id]: !prev[question.id],
                    }))
                  }
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    isFlagged
                      ? "bg-secondary-container/30 text-on-secondary-container"
                      : "bg-surface-container text-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {isFlagged ? "bookmark" : "bookmark_border"}
                  </span>
                  <span>{isFlagged ? "Ditandai Ragu" : "Tandai Ragu-Ragu"}</span>
                </button>
              </div>

              <p className="font-body-lg text-body-lg text-on-surface leading-relaxed">
                {question.prompt}
              </p>

              {/* Options / Answer Input */}
              {question.type === "esai" ? (
                <div className="pt-2 space-y-2">
                  <label className="block text-xs font-bold text-primary">
                    Jawaban Esai Anda
                  </label>
                  <textarea
                    rows={5}
                    value={selected}
                    onChange={(e) => selectOption(e.target.value)}
                    placeholder="Tuliskan jawaban esai Anda dengan jelas..."
                    className="w-full p-3.5 rounded-xl bg-surface-container-low text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-secondary"
                  />
                </div>
              ) : question.type === "numerik" ? (
                <div className="pt-2 space-y-2">
                  <label className="block text-xs font-bold text-primary">
                    Jawaban Numerik
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={selected}
                    onChange={(e) => selectOption(e.target.value)}
                    placeholder="Masukkan angka jawaban..."
                    className="w-full px-4 py-3 rounded-xl bg-surface-container-low text-on-surface text-base font-mono focus:outline-none focus:ring-2 focus:ring-secondary"
                  />
                </div>
              ) : (
                <div className="space-y-2.5 pt-2">
                  {question.options.map((opt) => {
                    const isSelected = selected === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => selectOption(opt.id)}
                        className={`w-full text-left p-4 rounded-xl flex items-start gap-3 transition-all ${
                          isSelected
                            ? "bg-surface-container-low border-2 border-secondary shadow-sm"
                            : "bg-surface-container-lowest border border-outline-variant/40 hover:bg-surface-container-low"
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                            isSelected
                              ? "bg-primary text-on-primary"
                              : "bg-surface-container text-primary"
                          }`}
                        >
                          {opt.id}
                        </span>
                        <div className="min-w-0">
                          <div className="font-label-lg text-primary font-semibold">
                            {opt.title}
                          </div>
                          <div className="font-body-md text-on-surface-variant">
                            {opt.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-outline-variant/20 text-xs text-on-surface-variant flex flex-wrap justify-between gap-2">
                <span>
                  Auto-save: <strong className="text-primary">{autoSaveBadge}</strong> ({lastSaved})
                </span>
                <span>ID Sesi: {sessionId}</span>
              </div>
            </div>

            {/* Bottom Nav: 2 Columns (Prev & Next) + 1 Full Width Column Below (Kumpulkan Ujian) */}
            <div className="sticky bottom-3 z-30 bg-surface-container-lowest/95 backdrop-blur-md rounded-2xl p-3 sm:p-4 shadow-lg border border-outline-variant/20 space-y-2.5">
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <button
                  type="button"
                  disabled={currentIdx <= 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="w-full flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed text-primary font-label-lg text-xs sm:text-sm font-semibold transition-all border border-outline-variant/20 active:scale-[0.99]"
                >
                  <span>←</span>
                  <span>Sebelumnya</span>
                </button>

                <button
                  type="button"
                  disabled={currentIdx >= exam.questions.length - 1}
                  onClick={() =>
                    setCurrentIdx((i) =>
                      Math.min(exam.questions.length - 1, i + 1)
                    )
                  }
                  className="w-full flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-container disabled:opacity-40 disabled:cursor-not-allowed text-on-primary font-label-lg text-xs sm:text-sm font-semibold transition-all shadow-sm active:scale-[0.99]"
                >
                  <span>Berikutnya</span>
                  <span>→</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSubmitModalOpen(true)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-label-lg text-xs sm:text-sm font-bold shadow-md hover:shadow-lg transition-all active:scale-[0.99]"
              >
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
                <span>Kumpulkan Ujian</span>
              </button>
            </div>
          </section>

          {/* Right Panel: Live Webcam + Question Matrix */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-label-lg text-primary font-bold">
                  {exam.proctoring ? "AI Proctoring Live" : "Mode Tanpa Kamera"}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                    integrity >= 85
                      ? "bg-tertiary-fixed text-on-tertiary-fixed"
                      : "bg-error-container text-on-error-container"
                  }`}
                >
                  Integritas {integrity}%
                </span>
              </div>
              <div className="aspect-video rounded-lg bg-primary-container overflow-hidden relative flex flex-col items-center justify-center text-on-primary/80">
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${
                    cameraActive ? "block" : "hidden"
                  }`}
                />
                {!cameraActive && (
                  <>
                    <span className="material-symbols-outlined text-[36px]">
                      videocam_off
                    </span>
                    <span className="text-xs mt-1 px-2 text-center">
                      Kamera tidak diizinkan / tidak tersedia (tetap terpantau
                      tab-lock)
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] text-on-surface-variant pt-1">
                <span className="px-2 py-0.5 rounded bg-surface-container-low">
                  Kamera: {cameraActive ? "Aktif ✓" : "Nonaktif"}
                </span>
                <span className="px-2 py-0.5 rounded bg-surface-container-low">
                  Mikrofon/VAD: {micActive ? "Aktif ✓" : "Nonaktif"}
                </span>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-label-lg text-primary font-bold">
                  Matriks Soal (1–{exam.questions.length})
                </span>
                <span className="text-xs text-on-surface-variant">
                  {answeredCount}/{exam.questions.length} Terjawab
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {exam.questions.map((q, idx) => {
                  const active = idx === currentIdx;
                  const ans = Boolean(answers[q.id]);
                  const flg = Boolean(flagged[q.id]);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`py-2 rounded-lg text-xs font-bold transition-all ${
                        active
                          ? "ring-2 ring-secondary bg-secondary text-on-secondary"
                          : flg
                          ? "bg-secondary-container/40 text-on-secondary-fixed"
                          : ans
                          ? "bg-primary text-on-primary"
                          : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Final Submit Confirmation Modal */}
      <Dialog
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        className="relative z-50"
      >
        <div
          className="fixed inset-0 bg-primary/60 backdrop-blur-sm"
          aria-hidden="true"
        />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl bg-surface-container-lowest p-4 sm:p-6 shadow-2xl space-y-4">
            <DialogTitle className="font-headline-sm text-primary font-bold">
              Konfirmasi Pengumpulan Ujian
            </DialogTitle>
            <p className="font-body-md text-on-surface-variant">
              Anda telah menjawab{" "}
              <strong>
                {answeredCount} dari {exam.questions.length} soal
              </strong>
              . Setelah dikumpulkan, nilai &amp; segel integritas SHA-256 akan dihitung di server.
            </p>
            {exam.accessCode && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-primary">
                    Masukkan Kode Akses Ujian
                  </label>
                  <button
                    type="button"
                    onClick={() => setAccessCodeInput(exam.accessCode || "")}
                    className="text-[11px] text-secondary hover:underline font-semibold flex items-center gap-1"
                  >
                    <span>Gunakan Kode:</span>
                    <strong className="font-mono bg-secondary-fixed text-on-secondary-fixed px-1.5 py-0.5 rounded text-[10px]">
                      {exam.accessCode}
                    </strong>
                  </button>
                </div>
                <input
                  type="text"
                  value={accessCodeInput}
                  onChange={(e) => setAccessCodeInput(e.target.value)}
                  placeholder={`Contoh: ${exam.accessCode}`}
                  className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low font-mono text-sm focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Kode sesi resmi: <strong className="font-mono text-primary">{exam.accessCode}</strong> (diberikan oleh pengawas/proctor).
                </p>
              </div>
            )}
            {submitError && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                {submitError}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSubmitModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-primary text-sm font-semibold disabled:opacity-50"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-bold disabled:opacity-50"
              >
                {submitting ? "Mengirim ke Server..." : "Ya, Kumpulkan Sekarang"}
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </div>
  );
}
