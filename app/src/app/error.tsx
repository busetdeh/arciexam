"use client";

import { useEffect } from "react";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Client error caught by error.tsx:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-12 text-center text-on-surface">
      <div className="w-full max-w-md rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container">
          <span className="material-symbols-outlined text-2xl">error</span>
        </div>
        <h2 className="font-headline-sm text-lg font-bold text-on-surface">
          Terjadi Kendala di Browser
        </h2>
        <p className="mt-2 text-sm text-on-surface-variant">
          Halaman mengalami gangguan saat dimuat. Silakan muat ulang halaman
          atau coba kembali beberapa saat lagi.
        </p>
        {error?.message && (
          <div className="mt-4 rounded-xl bg-surface-container-low p-3 text-left font-mono text-xs break-words text-on-surface-variant">
            {error.message}
          </div>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition hover:opacity-90"
          >
            Coba Lagi
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl border border-outline-variant px-4 py-2.5 text-sm font-semibold text-on-surface transition hover:bg-surface-container-low"
          >
            Muat Ulang Halaman
          </button>
        </div>
      </div>
    </div>
  );
}
