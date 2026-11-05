import { LoginForm } from "@/features/auth/login-form";

type Props = {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
};

export default async function LoginPage({ searchParams }: Props) {
  const { callbackUrl, error } = await searchParams;

  return (
    <main className="login-page">
      <section className="login-card">
        <span className="brand-mark login-mark">U</span>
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
