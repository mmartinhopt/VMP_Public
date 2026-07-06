"use client";

/**
 * Edição dos dados pessoais do utilizador autenticado.
 * Permite atualizar identidade, contactos e password sem alterar permissões da conta.
 */
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { useToast } from "@/components/toast";
import { HelpTooltip } from "@/components/help-tooltip";
import {
  validateUserDescription,
  validateUserEmail,
  validateUserIdentity,
  validateUserName,
  validateUserPhone,
} from "@/lib/user-validation";

type UserProfile = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  description?: string | null;
  role: "admin" | "manager" | "user";
  status: "active" | "disabled" | "pending";
};

type ProfileForm = {
  name: string;
  email: string;
  phone: string;
  description: string;
  currentPassword: string;
  password: string;
  confirmPassword: string;
};

const emptyForm: ProfileForm = {
  name: "",
  email: "",
  phone: "",
  description: "",
  currentPassword: "",
  password: "",
  confirmPassword: "",
};

export default function ProfilePage() {
  const { user, updateCurrentUser } = useAuth();
  const protectedFetch = useProtectedFetch();
  const { show } = useToast();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<ProfileForm>(emptyForm);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const nameValidation = validateUserName(form.name);
  const emailValidation = validateUserEmail(form.email);
  const phoneValidation = validateUserPhone(form.phone);
  const descriptionValidation = validateUserDescription(form.description);
  const identityValidation = validateUserIdentity(form);

  const loadProfile = useCallback(async () => {
    // Obtém sempre o perfil persistido, em vez de depender apenas dos dados do token.
    setLoading(true);
    const result = await protectedFetch<UserProfile>("/users/me");

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setProfile(result.data);
      setForm({
        name: result.data.name,
        email: result.data.email,
        phone: result.data.phone ?? "",
        description: result.data.description ?? "",
        currentPassword: "",
        password: "",
        confirmPassword: "",
      });
    }

    setLoading(false);
  }, [protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadProfile();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadProfile]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    // A alteração da password exige confirmação local e a password atual.
    event.preventDefault();
    if (!profile) return;

    if (!form.name.trim() || !form.email.trim()) {
      show("Nome e email são obrigatórios", "error");
      return;
    }

    if (identityValidation) {
      show(identityValidation, "error");
      return;
    }

    if (form.password) {
      if (form.password.length < 8) {
        show("A password precisa de ter pelo menos 8 caracteres", "error");
        return;
      }

      if (form.password !== form.confirmPassword) {
        show("As passwords não coincidem", "error");
        return;
      }

      if (!form.currentPassword) {
        show("Indica a password atual para alterar a password", "error");
        return;
      }
    }

    const normalizedName = form.name.trim();
    const normalizedEmail = form.email.trim();
    const normalizedPhone = form.phone.trim() || null;
    const normalizedDescription = form.description.trim() || null;
    const updatePayload = {
      // Envia apenas alterações reais para reduzir escritas e efeitos inesperados.
      ...(normalizedName !== profile.name ? { name: normalizedName } : {}),
      ...(normalizedEmail !== profile.email ? { email: normalizedEmail } : {}),
      ...(normalizedPhone !== (profile.phone ?? null) ? { phone: normalizedPhone } : {}),
      ...(normalizedDescription !== (profile.description ?? null)
        ? { description: normalizedDescription }
        : {}),
      ...(form.password
        ? {
            currentPassword: form.currentPassword,
            password: form.password,
          }
        : {}),
    };

    if (Object.keys(updatePayload).length === 0) {
      show("Sem alterações para guardar", "info");
      return;
    }

    setSubmitting(true);
    const result = await protectedFetch<UserProfile>("/users/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatePayload),
    });

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setProfile(result.data);
      updateCurrentUser({ name: result.data.name, email: result.data.email });
      setForm((current) => ({
        ...current,
        currentPassword: "",
        password: "",
        confirmPassword: "",
      }));
      show("Perfil atualizado", "success");
    }

    setSubmitting(false);
  };

  return (
    <ProtectedRoute roles={["admin", "manager", "user"]}>
      <ConsoleShell
        title="Perfil"
        subtitle="Definições pessoais da tua conta."
      >
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header">
            <h2 className="text-lg font-semibold">Dados pessoais</h2>
            <p className="text-sm text-[var(--muted)]">
              {loading ? "A carregar perfil..." : "Atualiza os teus contactos e credenciais."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="shadcn-card-content space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="block">
                <ProfileFieldLabel label="Nome" help="O teu nome deve ter entre 2 e 50 caracteres, usando apenas letras e espaços simples entre palavras. São permitidas letras com acentos." />
                <input
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  disabled={submitting || loading}
                  maxLength={50}
                  className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                    nameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                  }`}
                />
                {nameValidation ? (
                  <span className="mt-1 block text-xs text-[var(--danger)]">{nameValidation}</span>
                ) : null}
              </div>

              <div className="block">
                <ProfileFieldLabel label="Email" help="Endereço de email válido e único na plataforma. Será normalizado para minúsculas e utilizado para iniciar sessão." />
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  disabled={submitting || loading}
                  className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                    emailValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                  }`}
                />
                {emailValidation ? (
                  <span className="mt-1 block text-xs text-[var(--danger)]">{emailValidation}</span>
                ) : null}
              </div>

              <div className="block">
                <ProfileFieldLabel label="Telefone (opcional)" help="Número de telefone nacional ou internacional com 7 a 15 dígitos. Pode incluir prefixo +, espaços, parênteses, pontos e hífen." />
                <input
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  disabled={submitting || loading}
                  maxLength={30}
                  placeholder="+351 000 000 000"
                  className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                    phoneValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                  }`}
                />
                {phoneValidation ? (
                  <span className="mt-1 block text-xs text-[var(--danger)]">{phoneValidation}</span>
                ) : null}
              </div>

              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm">
                <ProfileFieldLabel label="Perfil de acesso" help="A role e o estado são definidos por um administrador e determinam as permissões e a possibilidade de iniciar sessão." />
                <p className="mt-2 font-semibold">{profile?.role ?? user?.role ?? "-"}</p>
                <p className="text-xs text-[var(--muted)]">Estado: {profile?.status ?? "-"}</p>
              </div>
            </div>

            <div className="block">
              <ProfileFieldLabel label="Descrição (opcional)" help="Texto livre para informação adicional sobre o teu perfil, com o máximo de 100 caracteres." />
              <textarea
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                disabled={submitting || loading}
                maxLength={100}
                rows={3}
                className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                  descriptionValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                }`}
              />
              {descriptionValidation ? (
                <span className="mt-1 block text-xs text-[var(--danger)]">
                  {descriptionValidation}
                </span>
              ) : null}
            </div>

            <div className="border-t border-[var(--line)] pt-5">
              <h3 className="text-sm font-semibold">Alterar password</h3>
              <div className="mt-3 grid gap-4 md:grid-cols-3">
                <div>
                  <ProfileFieldLabel label="Password atual" help="Obrigatória apenas quando pretendes alterar a password. Confirma que és o titular da conta." />
                  <input
                    type="password"
                    placeholder="Password atual"
                    value={form.currentPassword}
                    onChange={(event) => setForm({ ...form, currentPassword: event.target.value })}
                    disabled={submitting || loading}
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <div>
                  <ProfileFieldLabel label="Nova password" help="Deixe vazio para manter a password atual. Quando preenchida, deve ter pelo menos 8 caracteres." />
                  <input
                    type="password"
                    placeholder="Nova password"
                    value={form.password}
                    onChange={(event) => setForm({ ...form, password: event.target.value })}
                    disabled={submitting || loading}
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <div>
                  <ProfileFieldLabel label="Confirmar nova password" help="Repita exatamente a nova password para confirmar a alteração." />
                  <input
                    type="password"
                    placeholder="Confirmar nova password"
                    value={form.confirmPassword}
                    onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
                    disabled={submitting || loading}
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting || loading || Boolean(identityValidation)}
                className="rounded-full bg-[var(--brand)] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {submitting ? "A guardar..." : "Guardar perfil"}
              </button>
            </div>
          </form>
        </section>
      </ConsoleShell>
    </ProtectedRoute>
  );
}

function ProfileFieldLabel({ label, help }: { label: string; help: string }) {
  return (
    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
      <span>{label}</span>
      <HelpTooltip help={help} label={`Ajuda sobre ${label}`} />
    </div>
  );
}
