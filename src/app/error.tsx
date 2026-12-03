"use client";

import { AlertOctagon, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled application error:", error);
  }, [error]);

  return (
    <main className="status-page">
      <section className="status-card">
        <span className="status-icon danger">
          <AlertOctagon size={26} />
        </span>
        <p className="eyebrow">TERJADI KENDALA</p>
        <h1>Halaman tidak dapat dimuat</h1>
        <p>
          Sistem mengalami gangguan sementara saat memproses permintaan Anda.
          Data undian tetap aman dan tidak berubah. Silakan coba lagi.
        </p>
        {error.digest && (
          <code className="status-digest">Kode rujukan: {error.digest}</code>
        )}
        <div className="status-actions">
          <button
            className="button button-primary"
            onClick={() => reset()}
            type="button"
          >
            <RotateCcw size={15} /> Coba Lagi
          </button>
          <Link className="button button-quiet" href="/dashboard">
            Ke Dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}

