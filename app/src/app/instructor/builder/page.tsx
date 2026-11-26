"use client";

import dynamic from "next/dynamic";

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

export default function ExamBuilderPage() {
  return <ExamBuilderView />;
}
