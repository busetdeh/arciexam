"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Global error caught:", error);
  }, [error]);

  return (
    <html lang="id">
      <body className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 text-center text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">
            Terjadi Kendala di Browser
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Halaman mengalami gangguan saat dimuat di perangkat Anda.
          </p>
          {error?.message && (
            <pre className="mt-4 max-h-40 overflow-auto rounded-xl bg-slate-100 p-3 text-left font-mono text-xs whitespace-pre-wrap break-words text-red-700">
              {error.message}
            </pre>
          )}
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
