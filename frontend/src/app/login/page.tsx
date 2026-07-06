"use client";

/**
 * Página de entrada na plataforma.
 * Recolhe credenciais, inicia a sessão e encaminha utilizadores já autenticados.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

export default function LoginPage() {
  const router = useRouter();
  const { user, login, isReady } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // Evita que um utilizador autenticado permaneça na página de login.
    if (isReady && user) {
      router.replace("/");
    }
  }, [isReady, router, user]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    // O provider trata dos detalhes da autenticação e da persistência da sessão.
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch (submitError) {
      const message =
        submitError instanceof Error
          ? submitError.message
          : "Não foi possível iniciar sessão.";

      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="app-bg min-h-screen flex items-center justify-center p-6">
      <section className="w-full max-w-2xl rounded-[2rem] border border-[var(--line)] bg-white/95 p-8 shadow-[0_30px_70px_rgba(18,23,18,0.08)] backdrop-blur-sm">
        <div className="mb-8 text-center">
          <p className="text-xs uppercase tracking-[0.24em] text-[var(--muted)]">Acesso ao painel</p>
          <h1 className="mt-3 text-3xl font-semibold text-[var(--foreground)]">Entrar no VMP WireGuard</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Acesso reservado a utilizadores autorizados da plataforma.
          </p>
        </div>

        <form className="space-y-6" onSubmit={handleSubmit}>
          <label className="block text-sm font-semibold text-[var(--foreground)]">
            Email
            <input
              className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 outline-none transition focus:border-[var(--brand)]"
              autoComplete="email"
              placeholder="nome@dominio.pt"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className="block text-sm font-semibold text-[var(--foreground)]">
            Password
            <input
              className="mt-2 w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[var(--foreground)] outline-none transition focus:border-[var(--brand)]"
              autoComplete="current-password"
              placeholder="Password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          {error ? (
            <div className="rounded-3xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : null}

          <button
            className="w-full rounded-full bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)] disabled:cursor-not-allowed disabled:opacity-70"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "A entrar..." : "Entrar"}
          </button>
        </form>
      </section>
    </main>
  );
}
