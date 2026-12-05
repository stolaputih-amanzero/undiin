import { Gift, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import { LoginForm } from "@/features/auth/login-form";

type Props = {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
};

export default async function LoginPage({ searchParams }: Props) {
  const { callbackUrl, error } = await searchParams;

  return (
    <main className="login-page login-split">
      <aside className="login-showcase" aria-hidden="true">
        <div className="login-showcase-glow" />
        <div className="login-showcase-inner">
          <span className="login-showcase-brand">
            <span className="brand-mark brand-mark-image">
              <img alt="Logo Undiin" src="/brand-icon.png" />
            </span>
            <span className="login-wordmark">
              undi<span>in</span>
            </span>
          </span>
          <div className="login-showcase-copy">
            <p className="login-showcase-eyebrow">
              <Sparkles size={14} /> GRAND DRAW · LIVE EXPERIENCE
            </p>
            <h2>
              Undian berhadiah yang <em>transparan</em>, adil, dan teraudit.
            </h2>
            <p>
              Pemenang ditentukan server secara kriptografis, setiap tindakan
              tercatat, dan hasil dapat dipertanggungjawabkan di hadapan
              seluruh peserta.
            </p>
          </div>
          <ul className="login-showcase-points">
            <li>
              <ShieldCheck size={16} /> Draw engine server-side terverifikasi
            </li>
            <li>
              <Trophy size={16} /> Layar panggung Big Screen real-time
            </li>
          </ul>
        </div>
      </aside>

      <section className="login-card">
        <p className="eyebrow">MANAJEMEN ACARA</p>
        <h1>Masuk ke Undiin</h1>
        <p className="login-description">
          Masuk menggunakan email dan password akun yang diberikan
          administrator.
        </p>
        {error && (
          <p className="form-error" role="alert">
            Sesi login berakhir. Silakan coba kembali.
          </p>
        )}
        <LoginForm callbackUrl={callbackUrl} />
      </section>
    </main>
  );
}
