"use client";

/**
 * Gestão das definições públicas da plataforma.
 * Esta área é exclusiva de administradores e mantém os endereços usados pelo sistema.
 */
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { useAuth } from "@/components/auth-provider";
import { ProtectedRoute } from "@/components/protected-route";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";

type AppSettings = {
  publicBackendUrl: string;
  publicFrontendUrl: string;
};

const emptySettings: AppSettings = {
  publicBackendUrl: "",
  publicFrontendUrl: "",
};

export default function SettingsPage() {
  const { user } = useAuth();
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();
  const isAdmin = user?.role === "admin";

  const [settings, setSettings] = useState<AppSettings>(emptySettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    // Obtém os endereços persistidos no backend para preencher o formulário.
    if (!isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const result = await protectedFetch<AppSettings>("/settings");

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setSettings(result.data);
    }

    setLoading(false);
  }, [isAdmin, protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadSettings();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadSettings]);

  const updateField = <Key extends keyof AppSettings>(key: Key, value: AppSettings[Key]) => {
    setSettings((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();

    setSaving(true);
    const result = await protectedFetch<AppSettings>("/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setSettings(result.data);
      show("Definições guardadas", "success");
    }

    setSaving(false);
  };

  return (
    <ProtectedRoute roles={["admin"]}>
      <ConsoleShell
        title="Definições"
        subtitle="Configuração global do painel e da API."
      >
        {!isAdmin ? (
          <section className="panel reveal-up p-5">
            <h2 className="text-lg font-semibold">Acesso reservado</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Apenas administradores podem alterar as definições globais.
            </p>
          </section>
        ) : (
          <form onSubmit={saveSettings}>
            <section className="panel reveal-up p-4 sm:p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold">Endereços públicos</h2>
                <p className="text-sm text-[var(--muted)]">
                  URLs usadas por servidores externos e operadores fora da rede interna.
                </p>
              </div>

              <div className="mt-5 space-y-4">
                <label className="block text-sm font-semibold text-[var(--foreground)]">
                  URL pública da API
                  <input
                    className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none transition focus:border-[var(--brand)]"
                    placeholder="https://api.dominio.pt"
                    value={settings.publicBackendUrl}
                    onChange={(event) => updateField("publicBackendUrl", event.target.value)}
                    disabled={loading || saving}
                  />
                </label>

                <label className="block text-sm font-semibold text-[var(--foreground)]">
                  URL pública do painel
                  <input
                    className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none transition focus:border-[var(--brand)]"
                    placeholder="https://painel.dominio.pt"
                    value={settings.publicFrontendUrl}
                    onChange={(event) => updateField("publicFrontendUrl", event.target.value)}
                    disabled={loading || saving}
                  />
                </label>
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)] disabled:opacity-50"
                  disabled={loading || saving}
                >
                  <Save className="h-4 w-4" />
                  {saving ? "A guardar..." : "Guardar definições"}
                </button>
              </div>
            </section>
          </form>
        )}
      </ConsoleShell>
    </ProtectedRoute>
  );
}
