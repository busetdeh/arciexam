"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

const ExamBuilderListView = dynamic(
  () =>
    import("@/components/instructor/ExamBuilderListView").then(
      (mod) => mod.ExamBuilderListView
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-surface flex items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-secondary/30 border-t-secondary rounded-full animate-spin" />
          <p className="text-xs font-semibold text-on-surface-variant">
            Memuat Daftar Ujian...
          </p>
        </div>
      </div>
    ),
  }
);

const ExamBuilderView = dynamic(
  () =>
    import("@/components/instructor/ExamBuilderView").then(
      (mod) => mod.ExamBuilderView
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-surface flex items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-secondary/30 border-t-secondary rounded-full animate-spin" />
          <p className="text-xs font-semibold text-on-surface-variant">
            Memuat Exam Builder...
          </p>
        </div>
      </div>
    ),
  }
);

function ExamBuilderPageContent() {
  const searchParams = useSearchParams();
  const isCreate = searchParams.get("create") === "true";
  const editId = searchParams.get("id");

  if (isCreate || editId) {
    return <ExamBuilderView examId={editId ?? undefined} />;
  }

  return <ExamBuilderListView />;
}

export default function ExamBuilderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center p-8">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-3 border-secondary/30 border-t-secondary rounded-full animate-spin" />
            <p className="text-xs font-semibold text-on-surface-variant">
              Memuat...
            </p>
          </div>
        </div>
      }
    >
      <ExamBuilderPageContent />
    </Suspense>
  );
}
