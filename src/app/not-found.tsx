import { Compass } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="status-page">
      <section className="status-card">
        <span className="status-icon">
          <Compass size={26} />
        </span>
        <p className="eyebrow">ERROR 404</p>
        <h1>Halaman tidak ditemukan</h1>
        <p>
          Tautan yang Anda buka tidak tersedia, sudah dipindahkan, atau acara
          terkait tidak ditemukan.
        </p>
        <div className="status-actions">
          <Link className="button button-primary" href="/dashboard">
            Kembali ke Dashboard
          </Link>
          <Link className="button button-quiet" href="/events">
            Lihat Acara
          </Link>
        </div>
      </section>
    </main>
  );
}

