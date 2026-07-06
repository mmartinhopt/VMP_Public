"use client";

/**
 * Gestão de utilizadores e das permissões atribuídas a gestores.
 * Centraliza criação, edição, remoção e associação de gestores a redes.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { roleNames, roleOptions, type Role } from "@/lib/user-roles";
import { HelpTooltip } from "@/components/help-tooltip";
import { TableActionButton } from "@/components/table-action-button";
import {
  validateUserDescription,
  validateUserEmail,
  validateUserIdentity,
  validateUserName,
  validateUserPhone,
} from "@/lib/user-validation";

type UserStatus = "active" | "disabled" | "pending";

type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  phone?: string | null;
  description?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

type EditForm = {
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  phone: string;
  description: string;
  password: string;
  currentPassword: string;
  confirmPassword: string;
};

type UpdateUserPayload = Partial<{
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  phone: string | null;
  description: string | null;
  password: string;
}>;

type Network = {
  id: number;
  name: string;
  cidr: string;
  server?: {
    name: string;
  };
};

type UserNetworkRole = {
  userId: number;
  networkId: number;
  role: "manager";
  createdAt?: string;
  user?: User;
  network?: Network;
};

const emptyEditForm: EditForm = {
  name: "",
  email: "",
  role: "user",
  status: "active",
  phone: "",
  description: "",
  password: "",
  currentPassword: "",
  confirmPassword: "",
};

const statusNames: Record<UserStatus, string> = {
  active: "Ativo",
  disabled: "Desativado",
  pending: "Pendente",
};

const statusOptions: UserStatus[] = ["active", "pending", "disabled"];

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("pt-PT");
}

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [userNetworkRoles, setUserNetworkRoles] = useState<UserNetworkRole[]>([]);
  const [managerUserId, setManagerUserId] = useState(0);
  const [managerNetworkId, setManagerNetworkId] = useState(0);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [createForm, setCreateForm] = useState<EditForm>(emptyEditForm);
  const [editForm, setEditForm] = useState<EditForm>(emptyEditForm);
  const createNameValidation = validateUserName(createForm.name);
  const createEmailValidation = validateUserEmail(createForm.email);
  const createPhoneValidation = validateUserPhone(createForm.phone);
  const createDescriptionValidation = validateUserDescription(createForm.description);
  const createIdentityValidation = validateUserIdentity(createForm);
  const editNameValidation = validateUserName(editForm.name);
  const editEmailValidation = validateUserEmail(editForm.email);
  const editPhoneValidation = validateUserPhone(editForm.phone);
  const editDescriptionValidation = validateUserDescription(editForm.description);
  const editIdentityValidation = validateUserIdentity(editForm);

  const loadUsers = useCallback(async () => {
    // A lista é carregada apenas para administradores, conforme a proteção da página.
    if (!isAdmin) return;

    setLoading(true);
    const result = await protectedFetch<User[]>("/users");

    if (result.error) {
      show(result.error, "error");
    } else {
      setUsers(result.data ?? []);
    }

    setLoading(false);
  }, [isAdmin, protectedFetch, show]);

  const loadUserNetworkRoleData = useCallback(async () => {
    // Redes e atribuições são carregadas em conjunto para gerir permissões de gestores.
    if (!isAdmin) return;

    const [networksResult, managersResult] = await Promise.all([
      protectedFetch<Network[]>("/networks"),
      protectedFetch<UserNetworkRole[]>("/user-network-roles"),
    ]);

    if (networksResult.error) {
      show(networksResult.error, "error");
    } else {
      setNetworks(networksResult.data ?? []);
    }

    if (managersResult.error) {
      show(managersResult.error, "error");
    } else {
      setUserNetworkRoles(managersResult.data ?? []);
    }
  }, [isAdmin, protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadUsers();
      void loadUserNetworkRoleData();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadUserNetworkRoleData, loadUsers]);

  const filteredUsers = useMemo(() => {
    if (!search.trim()) return users;
    const query = search.toLowerCase();
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query) ||
        (u.phone ?? "").toLowerCase().includes(query)
    );
  }, [users, search]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!createForm.name.trim() || !createForm.email.trim() || !createForm.password.trim()) {
      show("Preencha nome, email e password", "error");
      return;
    }

    if (createIdentityValidation) {
      show(createIdentityValidation, "error");
      return;
    }

    if (createForm.password.length < 8) {
      show("A password precisa de ter pelo menos 8 caracteres", "error");
      return;
    }

    if (createForm.password !== createForm.confirmPassword) {
      show("As passwords não coincidem", "error");
      return;
    }

    setSubmitting(true);
    const result = await protectedFetch<User>("/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password.trim(),
        role: createForm.role,
        status: createForm.status,
        phone: createForm.phone.trim() || null,
        description: createForm.description.trim() || null,
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setUsers((prev) => [...prev, result.data as User]);
      setCreateForm(emptyEditForm);
      setShowCreate(false);
      show("Utilizador criado com sucesso", "success");
    }

    setSubmitting(false);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    // Constrói um pedido mínimo com os campos realmente alterados.
    e.preventDefault();
    if (!editTarget) return;

    const payload: UpdateUserPayload = {};

    if (editIdentityValidation) {
      show(editIdentityValidation, "error");
      return;
    }

    if (editForm.name.trim() !== editTarget.name) {
      payload.name = editForm.name.trim();
    }

    if (editForm.email.trim() !== editTarget.email) {
      payload.email = editForm.email.trim();
    }

    if (editForm.role !== editTarget.role) {
      payload.role = editForm.role;
    }

    if (editForm.status !== editTarget.status) {
      payload.status = editForm.status;
    }

    if (editForm.phone.trim() !== (editTarget.phone ?? "")) {
      payload.phone = editForm.phone.trim() || null;
    }

    if (editForm.description.trim() !== (editTarget.description ?? "")) {
      payload.description = editForm.description.trim() || null;
    }

    if (editForm.password.trim()) {
      if (editForm.password.length < 8) {
        show("A password precisa de ter pelo menos 8 caracteres", "error");
        return;
      }

      if (editForm.password !== editForm.confirmPassword) {
        show("As passwords não coincidem", "error");
        return;
      }

      payload.password = editForm.password.trim();
    }

    if (Object.keys(payload).length === 0) {
      show("Sem alterações para guardar", "info");
      return;
    }

    setSubmitting(true);
    const result = await protectedFetch<User>(`/users/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setUsers((prev) =>
        prev.map((u) => (u.id === result.data!.id ? result.data! : u))
      );
      setEditTarget(null);
      show("Utilizador atualizado com sucesso", "success");
    }

    setSubmitting(false);
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;

    if (deleteTarget.email === currentUser?.email) {
      show("Não podes apagar o utilizador autenticado", "error");
      return;
    }

    setSubmitting(true);
    const result = await protectedFetch(`/users/${deleteTarget.id}`, {
      method: "DELETE",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setDeleteTarget(null);
      show("Utilizador removido com sucesso", "success");
    }

    setSubmitting(false);
  };

  const handleAssignManager = async () => {
    // Uma atribuição associa um gestor a uma rede sem alterar a role global.
    if (!managerUserId || !managerNetworkId) {
      show("Selecione um manager e uma rede", "error");
      return;
    }

    setSubmitting(true);
    const result = await protectedFetch<UserNetworkRole>("/user-network-roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: managerUserId,
        networkId: managerNetworkId,
        role: "manager",
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Manager atribuído à rede", "success");
      setManagerUserId(0);
      setManagerNetworkId(0);
      await loadUserNetworkRoleData();
    }

    setSubmitting(false);
  };

  const handleRemoveManagerAssignment = async (userId: number, networkId: number) => {
    setSubmitting(true);
    const result = await protectedFetch(`/user-network-roles/${userId}/${networkId}`, {
      method: "DELETE",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Atribuição removida", "success");
      await loadUserNetworkRoleData();
    }

    setSubmitting(false);
  };

  const managerUsers = users.filter((entry) => entry.role === "manager");
  const availableNetworks = networks.filter(
    (network) =>
      !userNetworkRoles.some(
        (assignment) =>
          assignment.userId === managerUserId && assignment.networkId === network.id,
      ),
  );

  return (
    <ProtectedRoute roles={["admin"]}>
      <ConsoleShell 
        title="Utilizadores" 
        subtitle="Gestão de utilizadores, perfis de acesso e permissões por rede"
      >
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Utilizadores</h2>
              <p className="text-sm text-[var(--muted)]">
                Crie e mantenha os utilizadores autorizados a aceder ao painel
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-strong)]"
              >
                <Plus className="h-4 w-4" />
                Novo utilizador
              </button>
              <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm flex-1">
                <input
                  className="w-full border-0 bg-transparent outline-none placeholder:text-[var(--muted)]"
                  placeholder="Pesquisar por nome ou email"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="shadcn-card-content overflow-x-auto">
            <table className="shadcn-table min-w-full text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Último login</th>
                  <th className="px-4 py-3">Criado</th>
                  <th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">
                      A carregar...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">
                      Nenhum utilizador encontrado
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.id} className="border-t border-[var(--line)] bg-white hover:bg-[var(--surface)]">
                      <td className="px-4 py-3 font-mono text-xs">#{u.id}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{u.name}</p>
                        {u.phone ? <p className="text-xs text-[var(--muted)]">{u.phone}</p> : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[var(--muted)]">{u.email}</p>
                        {u.description ? (
                          <p className="mt-1 max-w-[18rem] truncate text-xs text-[var(--muted)]">
                            {u.description}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold ${
                          u.role === "admin"
                            ? "bg-purple-100 text-purple-700"
                            : u.role === "manager"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-blue-100 text-blue-700"
                        }`}>
                          {roleNames[u.role]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold ${
                          u.status === "active"
                            ? "bg-emerald-100 text-emerald-700"
                            : u.status === "pending"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-red-100 text-red-700"
                        }`}>
                          {statusNames[u.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--muted)]">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--muted)]">
                        {formatDateTime(u.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <TableActionButton
                            onClick={() => {
                              setEditTarget(u);
                              setEditForm({
                                name: u.name,
                                email: u.email,
                                role: u.role,
                                status: u.status,
                                phone: u.phone ?? "",
                                description: u.description ?? "",
                                password: "",
                                currentPassword: "",
                                confirmPassword: "",
                              });
                            }}
                            tone="primary"
                            title="Editar utilizador"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </TableActionButton>
                          <TableActionButton
                            onClick={() => setDeleteTarget(u)}
                            disabled={u.email === currentUser?.email}
                            tone="danger"
                            title="Remover utilizador"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </TableActionButton>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Managers de rede</h2>
              <p className="text-sm text-[var(--muted)]">
                Atribua gestores às redes que podem administrar
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadUserNetworkRoleData()}
              className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold hover:bg-[var(--surface)]"
            >
              Atualizar
            </button>
          </div>

          <div className="shadcn-card-content space-y-4">
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
              <select
                value={managerUserId}
                onChange={(event) => {
                  setManagerUserId(Number(event.target.value) || 0);
                  setManagerNetworkId(0);
                }}
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm"
                disabled={submitting}
              >
                <option value={0}>Selecionar manager</option>
                {managerUsers.map((manager) => (
                  <option key={manager.id} value={manager.id}>
                    {manager.name} ({manager.email})
                  </option>
                ))}
              </select>

              <select
                value={managerNetworkId}
                onChange={(event) => setManagerNetworkId(Number(event.target.value) || 0)}
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm"
                disabled={submitting || !managerUserId}
              >
                <option value={0}>Selecionar network</option>
                {availableNetworks.map((network) => (
                  <option key={network.id} value={network.id}>
                    {network.server?.name ? `${network.server.name} / ` : ""}
                    {network.name} ({network.cidr})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleAssignManager()}
                disabled={submitting || !managerUserId || !managerNetworkId}
                className="rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Atribuir
              </button>
            </div>

            {userNetworkRoles.length === 0 ? (
              <p className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                Ainda não há managers atribuídos a networks.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="shadcn-table min-w-full text-sm">
                  <thead className="text-left">
                    <tr>
                      <th className="px-4 py-3">Manager</th>
                      <th className="px-4 py-3">Network</th>
                      <th className="px-4 py-3">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {userNetworkRoles.map((assignment) => (
                      <tr
                        key={`${assignment.userId}-${assignment.networkId}-${assignment.role}`}
                        className="border-t border-[var(--line)] bg-white"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold">
                            {assignment.user?.name ?? `Utilizador #${assignment.userId}`}
                          </p>
                          <p className="text-xs text-[var(--muted)]">
                            {assignment.user?.email ?? "-"} · ID #{assignment.userId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold">
                            {assignment.network?.name ?? `Network #${assignment.networkId}`}
                          </p>
                          <p className="text-xs text-[var(--muted)]">
                            {assignment.network?.cidr ?? "-"} · ID #{assignment.networkId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <TableActionButton
                            onClick={() =>
                              void handleRemoveManagerAssignment(
                                assignment.userId,
                                assignment.networkId,
                              )
                            }
                            disabled={submitting}
                            tone="danger"
                            title="Remover atribuição"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </TableActionButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Modal de criação com validação de identidade e credenciais. */}
        {showCreate ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setShowCreate(false)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Novo utilizador
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Criar utilizador</h3>
                </div>

                <form onSubmit={handleCreateUser} className="mt-4 flex-1 space-y-4 overflow-y-auto">
                  <div>
                    <UserFieldLabel label="Nome" help="Nome completo do utilizador. Deve ter entre 2 e 50 caracteres, usando apenas letras e espaços simples entre palavras. São permitidas letras com acentos." />
                    <input
                      type="text"
                      placeholder="Nome completo"
                      value={createForm.name}
                      onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                      maxLength={50}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createNameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {createNameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{createNameValidation}</p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Email" help="Endereço de email válido e único na plataforma. Será normalizado para minúsculas e utilizado para iniciar sessão." />
                    <input
                      type="email"
                      placeholder="email@dominio.pt"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createEmailValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {createEmailValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{createEmailValidation}</p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Role" help="Define as permissões globais. Admin gere toda a plataforma; manager gere apenas os recursos autorizados; user consulta e gere os seus próprios peers." />
                    <select
                      value={createForm.role}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          role: e.target.value as Role,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    >
                      {roleOptions.map((role) => (
                        <option key={role} value={role}>
                          {roleNames[role]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <UserFieldLabel label="Estado" help="Ativo permite iniciar sessão; pendente representa uma conta ainda por validar ou ativar; desativado bloqueia o acesso à plataforma." />
                    <select
                      value={createForm.status}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          status: e.target.value as UserStatus,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    >
                      {statusOptions.map((status) => (
                        <option key={status} value={status}>
                          {statusNames[status]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <UserFieldLabel label="Telefone (opcional)" help="Número de telefone nacional ou internacional com 7 a 15 dígitos. Pode incluir prefixo +, espaços, parênteses, pontos e hífen." />
                    <input
                      type="text"
                      placeholder="+351 000 000 000"
                      value={createForm.phone}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      maxLength={30}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createPhoneValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {createPhoneValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{createPhoneValidation}</p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Descrição (opcional)" help="Texto livre para informação adicional sobre o utilizador, com o máximo de 100 caracteres." />
                    <textarea
                      value={createForm.description}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, description: e.target.value })
                      }
                      maxLength={100}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createDescriptionValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      rows={3}
                      disabled={submitting}
                    />
                    {createDescriptionValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {createDescriptionValidation}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Password" help="Password inicial obrigatória, com pelo menos 8 caracteres. Deve ser comunicada ao utilizador através de um canal seguro." />
                    <input
                      type="password"
                      placeholder="Mínimo 8 caracteres"
                      value={createForm.password}
                      onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    />
                  </div>

                  <div>
                    <UserFieldLabel label="Confirmar Password" help="Repita exatamente a password inicial para evitar erros de introdução." />
                    <input
                      type="password"
                      placeholder="Repetir password"
                      value={createForm.confirmPassword}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, confirmPassword: e.target.value })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    />
                  </div>

                  <div className="mt-6 flex flex-col gap-2">
                    <button
                      type="submit"
                      className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      disabled={submitting || Boolean(createIdentityValidation)}
                    >
                      {submitting ? "Criando..." : "Criar"}
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                      onClick={() => setShowCreate(false)}
                      disabled={submitting}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </div>
            </aside>
          </div>
        ) : null}

        {/* Modal de edição; a password permanece inalterada quando fica vazia. */}
        {editTarget ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setEditTarget(null)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Editar utilizador
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">{editTarget.name}</h3>
                </div>

                <form onSubmit={handleUpdateUser} className="mt-4 flex-1 space-y-4 overflow-y-auto">
                  <div>
                    <UserFieldLabel label="Nome" help="Nome completo do utilizador. Deve ter entre 2 e 50 caracteres, usando apenas letras e espaços simples entre palavras. São permitidas letras com acentos." />
                    <input
                      type="text"
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      maxLength={50}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editNameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {editNameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{editNameValidation}</p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Email" help="Endereço de email válido e único na plataforma. Será normalizado para minúsculas e utilizado para iniciar sessão." />
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editEmailValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {editEmailValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{editEmailValidation}</p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Role" help="Define as permissões globais. Alterar a role modifica imediatamente as áreas e operações acessíveis ao utilizador." />
                    <select
                      value={editForm.role}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          role: e.target.value as Role,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    >
                      {roleOptions.map((role) => (
                        <option key={role} value={role}>
                          {roleNames[role]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <UserFieldLabel label="Estado" help="Ativo permite iniciar sessão; pendente representa uma conta ainda por validar ou ativar; desativado bloqueia o acesso à plataforma." />
                    <select
                      value={editForm.status}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          status: e.target.value as UserStatus,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    >
                      {statusOptions.map((status) => (
                        <option key={status} value={status}>
                          {statusNames[status]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <UserFieldLabel label="Telefone (opcional)" help="Número de telefone nacional ou internacional com 7 a 15 dígitos. Pode incluir prefixo +, espaços, parênteses, pontos e hífen." />
                    <input
                      type="text"
                      value={editForm.phone}
                      onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                      maxLength={30}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editPhoneValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {editPhoneValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{editPhoneValidation}</p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Descrição (opcional)" help="Texto livre para informação adicional sobre o utilizador, com o máximo de 100 caracteres." />
                    <textarea
                      value={editForm.description}
                      onChange={(e) =>
                        setEditForm({ ...editForm, description: e.target.value })
                      }
                      maxLength={100}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editDescriptionValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      rows={3}
                      disabled={submitting}
                    />
                    {editDescriptionValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {editDescriptionValidation}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <UserFieldLabel label="Nova Password (opcional)" help="Deixe vazio para manter a password atual. Quando preenchida, a nova password deve ter pelo menos 8 caracteres." />
                    <input
                      type="password"
                      placeholder="Mínimo 8 caracteres"
                      value={editForm.password}
                      onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    />
                  </div>

                  {editForm.password && (
                    <div>
                      <UserFieldLabel label="Confirmar Password" help="Repita exatamente a nova password para confirmar a alteração." />
                      <input
                        type="password"
                        placeholder="Repetir password"
                        value={editForm.confirmPassword}
                        onChange={(e) =>
                          setEditForm({ ...editForm, confirmPassword: e.target.value })
                        }
                        className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                        disabled={submitting}
                      />
                    </div>
                  )}

                  <div className="mt-6 flex flex-col gap-2">
                    <button
                      type="submit"
                      className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      disabled={submitting || Boolean(editIdentityValidation)}
                    >
                      {submitting ? "Atualizando..." : "Guardar"}
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                      onClick={() => setEditTarget(null)}
                      disabled={submitting}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </div>
            </aside>
          </div>
        ) : null}

        {/* Confirmação explícita antes de remover definitivamente um utilizador. */}
        {deleteTarget ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setDeleteTarget(null)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Confirmação
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Remover utilizador</h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Tem a certeza que pretende remover<span className="font-semibold text-[var(--foreground)]"> {deleteTarget.name}</span>?
                  </p>
                </div>

                <div className="mt-auto flex flex-col gap-2">
                  <button
                    onClick={handleDeleteUser}
                    className="w-full rounded-full bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    disabled={submitting}
                  >
                    {submitting ? "Removendo..." : "Confirmar remoção"}
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                    onClick={() => setDeleteTarget(null)}
                    disabled={submitting}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </aside>
          </div>
        ) : null}
      </ConsoleShell>
    </ProtectedRoute>
  );
}

function UserFieldLabel({ label, help }: { label: string; help: string }) {
  return (
    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
      <span>{label}</span>
      <HelpTooltip help={help} label={`Ajuda sobre ${label}`} />
    </div>
  );
}
