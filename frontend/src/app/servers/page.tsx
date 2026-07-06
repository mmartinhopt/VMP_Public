"use client";

/**
 * Gestão dos servidores WireGuard e dos respetivos agents.
 * Reúne métricas, instalação do agent, rotação de credenciais e edição estrutural.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2, RotateCw, Copy, Check, Download, Pencil } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ConsoleShell } from "@/components/console-shell";
import { StatusPill } from "@/components/status-pill";
import { TableActionButton } from "@/components/table-action-button";
import { ProtectedRoute } from "@/components/protected-route";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { apiUrl, readApiError } from "@/lib/api";
import { HelpTooltip } from "@/components/help-tooltip";

type BackendServer = {
  id: number;
  name: string;
  endpointHost: string;
  agentSecretHash?: string;
  agentActive: boolean;
  serverStatus: "active" | "disabled";
  agentStatus: "online" | "offline" | "degraded";
  lastSeenAt?: string | null;
  cpuPercent?: number | null;
  ramPercent?: number | null;
  diskPercent?: number | null;
  uptimeSeconds?: number | null;
  peerCount: number;
  peersOnline: number;
  rxTotal: number;
  txTotal: number;
  rxRateBps: number;
  txRateBps: number;
  networks?: Array<{ id: number }>;
  createdAt: string;
  updatedAt: string;
};

type RowServer = BackendServer;

type CreateServerResponse = {
  server: {
    id: number;
    name: string;
  };
  agent: {
    secret: string;
  };
};

type RotateAgentSecretResponse = {
  secret: string;
};

type TokenActionConfirmation = {
  type: "download-package" | "rotate-secret";
  server: RowServer;
};

function validateServerName(value: string) {
  if (!value) return null;

  if (value.length < 2 || value.length > 20) {
    return "O nome do servidor deve ter entre 2 e 20 caracteres.";
  }

  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return "Use apenas letras, números, - e _, sem espaços.";
  }

  return null;
}

export default function ServersPage() {
  const { token, user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [servers, setServers] = useState<BackendServer[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [pendingDelete, setPendingDelete] = useState<RowServer | null>(null);
  const [pendingTokenAction, setPendingTokenAction] =
    useState<TokenActionConfirmation | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [packageLoading, setPackageLoading] = useState<number | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingServer, setCreatingServer] = useState(false);
  const [secretModal, setSecretModal] = useState<{ id: number; name: string; secret: string; type: "create" | "rotate" } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [editingServerId, setEditingServerId] = useState<number | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: "",
    endpointHost: "",
  });

  const [formData, setFormData] = useState({
    name: "",
    endpointHost: "",
  });
  const createNameValidation = validateServerName(formData.name);
  const editNameValidation = validateServerName(editFormData.name);

  const loadServers = useCallback(async () => {
    // Normaliza valores opcionais para a tabela poder apresentar métricas incompletas.
    if (!isAdmin) return;

    setLoading(true);
    setError(null);

    const result = await protectedFetch<BackendServer[]>("/servers");

    if (result.isSessionEnded) {
      return;
    }

    if (result.error) {
      setError(result.error);
      show(result.error, "error");
    } else {
      setServers(result.data || []);
    }

    setLoading(false);
  }, [isAdmin, protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadServers();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadServers]);

  const filteredServers = useMemo(() => {
    if (!servers) return [];
    if (!search.trim()) {
      return servers;
    }

    const query = search.toLowerCase();
    return servers.filter((server) =>
      [server.name, server.endpointHost]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [servers, search]);

  const handleRotateSecret = async (serverId: number) => {
    // O novo secret só é apresentado nesta resposta e deve ser copiado de imediato.
    setActionLoading(serverId);
    const result = await protectedFetch<RotateAgentSecretResponse>(
      `/servers/${serverId}/agent/rotate-secret`,
      { method: "POST" }
    );

    if (result.error) {
      show(result.error, "error");
    } else {
      const rotatedServer = servers?.find((s) => s.id === serverId);
      setSecretModal({
        id: serverId,
        name: rotatedServer?.name || "Servidor",
        secret: result.data?.secret ?? "",
        type: "rotate",
      });
      void loadServers();
    }

    setActionLoading(null);
  };

  const handleConfirmTokenAction = () => {
    // As operações sensíveis exigem confirmação antes de gerar credenciais ou pacotes.
    if (!pendingTokenAction) return;

    const { type, server } = pendingTokenAction;
    setPendingTokenAction(null);

    if (type === "rotate-secret") {
      void handleRotateSecret(server.id);
      return;
    }

    void downloadAgentPackage(server.id, server.name);
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;

    setActionLoading(pendingDelete.id);
    const result = await protectedFetch(`/servers/${pendingDelete.id}`, {
      method: "DELETE",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Servidor removido", "success");
      void loadServers();
      setPendingDelete(null);
    }

    setActionLoading(null);
  };

  const handleEditServer = (server: BackendServer) => {
    setEditingServerId(server.id);
    setEditFormData({
      name: server.name,
      endpointHost: server.endpointHost,
    });
  };

  const handleUpdateServer = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!editingServerId) return;

    if (
      !editFormData.name.trim() ||
      !editFormData.endpointHost.trim()
    ) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    if (editNameValidation) {
      show(editNameValidation, "error");
      return;
    }

    setActionLoading(editingServerId);
    const result = await protectedFetch(`/servers/${editingServerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editFormData),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Servidor atualizado com sucesso", "success");
      void loadServers();
      setEditingServerId(null);
    }

    setActionLoading(null);
  };

  const handleCreateServer = async (e: React.FormEvent) => {
    // A criação devolve o token inicial necessário à instalação do agent.
    e.preventDefault();

    if (
      !formData.name.trim() ||
      !formData.endpointHost.trim()
    ) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    if (createNameValidation) {
      show(createNameValidation, "error");
      return;
    }

    setCreatingServer(true);
    const result = await protectedFetch<CreateServerResponse>("/servers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formData),
    });

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setSecretModal({
        id: result.data.server.id,
        name: result.data.server.name,
        secret: result.data.agent.secret,
        type: "create",
      });
      setFormData({
        name: "",
        endpointHost: "",
      });
      void loadServers();
    }

    setCreatingServer(false);
  };

  const downloadAgentPackage = async (serverId: number, serverName: string, secret?: string) => {
    if (!token) {
      show("Sem autenticação", "error");
      return;
    }

    setPackageLoading(serverId);

    try {
      const response = await fetch(apiUrl(`/servers/${serverId}/agent/package`), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(secret ? { secret } : {}),
        }),
      });

      if (!response.ok) {
        show(await readApiError(response), "error");
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const fileNameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const fileName = fileNameMatch?.[1] || `wg-agent-${serverId}.tar.gz`;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      show(
        secret
          ? `Pacote do agent para ${serverName} descarregado`
          : `Pacote do agent para ${serverName} descarregado com novo secret`,
        "success",
      );
    } catch {
      show("Nao foi possivel descarregar o pacote do agent", "error");
    } finally {
      setPackageLoading(null);
    }
  };

  const copySecretToClipboard = async () => {
    if (!secretModal?.secret) return;

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(secretModal.secret);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = secretModal.secret;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }

      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      show("Nao foi possivel copiar o secret", "error");
    }
  };

  const rows: RowServer[] = filteredServers;

  return (
    <ProtectedRoute roles={["admin"]}>
      <ConsoleShell title="Servidores" subtitle="Gestão dos servidores WireGuard e dos respetivos agents.">
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Servidores WireGuard</h2>
              <p className="text-sm text-[var(--muted)]">
                Clique num servidor para abrir os detalhes. Use o lápis para editar.
              </p>
            </div>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)]"
            >
              <Plus className="h-4 w-4" />
              Adicionar servidor
            </button>
          </div>

          <div className="shadcn-card-header border-t border-[var(--line)] flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="flex flex-1 items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm">
              <input
                className="w-full border-0 bg-transparent outline-none placeholder:text-[var(--muted)]"
                placeholder="Pesquisar por nome ou IP"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>

          <div className="shadcn-card-content overflow-x-auto">
            <table className="shadcn-table min-w-full text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Servidor</th>
                  <th className="px-4 py-3">Endpoint</th>
                  <th className="px-4 py-3">Redes</th>
                  <th className="px-4 py-3">Peers</th>
                  <th className="px-4 py-3">RX/TX total</th>
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">Largura de banda</th>
                  <th className="px-4 py-3">Última vez online</th>
                  <th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-6 text-center text-[var(--muted)]">
                      {loading ? "A carregar..." : error ? error : "Nenhum servidor"}
                    </td>
                  </tr>
                ) : (
                  rows.map((server) => {
                    const isSelected = selectedId === server.id;
                    const isLoading = actionLoading === server.id;
                    const isPackageLoading = packageLoading === server.id;
                    return (
                      <Fragment key={server.id}>
                        <tr
                          className="cursor-pointer border-t border-[var(--line)] bg-white transition hover:bg-[var(--surface)]"
                          onClick={() => setSelectedId(isSelected ? null : server.id)}
                          role="button"
                        >
                          <td className="px-4 py-3 font-mono text-xs">#{server.id}</td>
                          <td className="px-4 py-3 font-semibold">{server.name}</td>
                          <td className="break-all px-4 py-3 font-mono text-xs">{server.endpointHost}</td>
                          <td className="px-4 py-3 font-mono text-xs">{server.networks?.length ?? 0}</td>
                          <td className="px-4 py-3 font-mono text-xs">{server.peersOnline}/{server.peerCount}</td>
                          <td className="px-4 py-3 text-xs">
                            <div className="font-mono">↓ {formatBytes(server.rxTotal)}</div>
                            <div className="font-mono text-[var(--muted)]">↑ {formatBytes(server.txTotal)}</div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill value={server.agentStatus} />
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <div className="font-mono font-semibold">↓ {formatBandwidth(server.rxRateBps)}</div>
                            <div className="font-mono text-[var(--muted)]">↑ {formatBandwidth(server.txRateBps)}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{formatLastSeen(server.lastSeenAt)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                              <TableActionButton
                                tone="primary"
                                onClick={() => handleEditServer(server)}
                                disabled={isLoading || isPackageLoading}
                                title="Editar servidor"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </TableActionButton>
                              <TableActionButton
                                tone="success"
                                onClick={() =>
                                  setPendingTokenAction({ type: "download-package", server })
                                }
                                disabled={isLoading || isPackageLoading}
                                title="Descarregar pacote de instalação do agent"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </TableActionButton>
                              <TableActionButton
                                tone="warning"
                                onClick={() =>
                                  setPendingTokenAction({ type: "rotate-secret", server })
                                }
                                disabled={isLoading || isPackageLoading}
                                title="Regenerar secret do agent"
                              >
                                <RotateCw className="h-3.5 w-3.5" />
                              </TableActionButton>
                              <TableActionButton
                                tone="danger"
                                onClick={() => setPendingDelete(server)}
                                disabled={isLoading || isPackageLoading}
                                title="Remover servidor"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </TableActionButton>
                            </div>
                          </td>
                        </tr>
                        {isSelected ? (
                          <tr className="border-t border-[var(--line)] bg-[var(--surface)]">
                            <td className="px-4 py-4" colSpan={10}>
                              <div className="space-y-4">
                                  <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Nome</p>
                                      <p className="mt-1 font-semibold">{server.name}</p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Endpoint</p>
                                      <p className="mt-1 font-mono text-xs">{server.endpointHost}</p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Agent Status</p>
                                      <div className="mt-1">
                                        <StatusPill value={server.agentStatus} />
                                      </div>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                                        Última vez online
                                      </p>
                                      <p className="mt-1 font-mono text-xs">
                                        {formatLastSeen(server.lastSeenAt)}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Peers Ativos</p>
                                      <p className="mt-1 font-semibold">
                                        {server.peersOnline}/{server.peerCount}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Uptime</p>
                                      <p className="mt-1 font-semibold">
                                        {server.uptimeSeconds
                                          ? Math.floor(server.uptimeSeconds / 86400) + "d"
                                          : "--"}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">CPU</p>
                                      <p className="mt-1 font-semibold">
                                        {server.cpuPercent !== null ? `${server.cpuPercent}%` : "--"}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">RAM</p>
                                      <p className="mt-1 font-semibold">
                                        {server.ramPercent !== null ? `${server.ramPercent}%` : "--"}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Disco</p>
                                      <p className="mt-1 font-semibold">
                                        {server.diskPercent !== null ? `${server.diskPercent}%` : "--"}
                                      </p>
                                    </div>
                                    <div className="sm:col-span-2">
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">RX/TX</p>
                                      <p className="mt-1 text-xs">
                                        ↓{formatBytes(server.rxTotal)} / ↑ {formatBytes(server.txTotal)}
                                      </p>
                                    </div>
                                    <div className="sm:col-span-2">
                                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                                        Largura de banda atual
                                      </p>
                                      <p className="mt-1 text-xs">
                                        ↓{formatBandwidth(server.rxRateBps)} / ↑ {formatBandwidth(server.txRateBps)}
                                      </p>
                                    </div>
                                  </div>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {editingServerId ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setEditingServerId(null)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Editar servidor
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">{editFormData.name}</h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Altere o identificador e o endpoint público do servidor WireGuard.
                  </p>
                </div>

                <form
                  onSubmit={handleUpdateServer}
                  className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto"
                >
                  <div>
                    <ServerFieldLabel
                      label="Nome"
                      help="Identificador do servidor na plataforma. Deve ter entre 2 e 20 caracteres e usar apenas letras, números, hífen (-) e underscore (_), sem espaços."
                    />
                    <input
                      type="text"
                      value={editFormData.name}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, name: e.target.value })
                      }
                      maxLength={20}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editNameValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      disabled={actionLoading === editingServerId}
                    />
                    {editNameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {editNameValidation}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <ServerFieldLabel
                      label="IP/Host"
                      help="Endpoint público usado pelos peers para alcançar este servidor. Introduza um IPv4 público ou um domínio válido com pelo menos um registo DNS do tipo A que resolva para um IPv4 público. Não inclua protocolo, porta ou caminho."
                    />
                    <input
                      type="text"
                      value={editFormData.endpointHost}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, endpointHost: e.target.value })
                      }
                      className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={actionLoading === editingServerId}
                    />
                  </div>

                  <div className="mt-auto flex flex-col gap-2 pt-4">
                    <button
                      type="submit"
                      className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      disabled={
                        actionLoading === editingServerId || Boolean(editNameValidation)
                      }
                    >
                      {actionLoading === editingServerId
                        ? "A guardar..."
                        : "Guardar alterações"}
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                      onClick={() => setEditingServerId(null)}
                      disabled={actionLoading === editingServerId}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </div>
            </aside>
          </div>
        ) : null}

        {pendingDelete ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setPendingDelete(null)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Confirmação
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Remover servidor</h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Tem a certeza que pretende remover o servidor
                    <span className="font-semibold text-[var(--foreground)]"> {pendingDelete.name}</span>?
                  </p>
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    Esta ação remove o servidor da plataforma e não pode ser revertida.
                  </p>
                </div>

                <div className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm">
                  <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Resumo</p>
                  <p className="mt-2 font-semibold">{pendingDelete.name}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Endpoint: {pendingDelete.endpointHost}
                  </p>
                </div>

                <div className="mt-auto flex flex-col gap-2">
                  <button
                    type="button"
                    className="w-full rounded-full bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    onClick={handleDelete}
                    disabled={actionLoading !== null}
                  >
                    {actionLoading ? "Removendo..." : "Confirmar remoção"}
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                    onClick={() => setPendingDelete(null)}
                    disabled={actionLoading !== null}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </aside>
          </div>
        ) : null}

        {pendingTokenAction ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setPendingTokenAction(null)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Confirmação
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">
                    {pendingTokenAction.type === "download-package"
                      ? "Descarregar novo pacote"
                      : "Gerar novo token"}
                  </h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Ao gerar um novo token, o agent instalado neste servidor perde
                    automaticamente a ligação. Será necessário configurar novamente o
                    servidor com o novo secret ou instalar o novo pacote para voltar a
                    comunicar.
                  </p>
                </div>

                <div className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm">
                  <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Servidor</p>
                  <p className="mt-2 font-semibold">{pendingTokenAction.server.name}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Endpoint: {pendingTokenAction.server.endpointHost}
                  </p>
                </div>

                <div className="mt-auto flex flex-col gap-2">
                  <button
                    type="button"
                    className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    onClick={handleConfirmTokenAction}
                    disabled={actionLoading !== null || packageLoading !== null}
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                    onClick={() => setPendingTokenAction(null)}
                    disabled={actionLoading !== null || packageLoading !== null}
                  >
                    Não
                  </button>
                </div>
              </div>
            </aside>
          </div>
        ) : null}

        {showCreateModal && !secretModal ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setShowCreateModal(false)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Novo servidor
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Adicionar servidor</h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Preencha os detalhes do novo servidor WireGuard.
                  </p>
                </div>

                <form onSubmit={handleCreateServer} className="mt-4 flex-1 space-y-4 overflow-y-auto">
                  <div>
                    <ServerFieldLabel
                      label="Nome do servidor"
                      help="Identificador do servidor na plataforma. Deve ter entre 2 e 20 caracteres e usar apenas letras, números, hífen (-) e underscore (_), sem espaços."
                    />
                    <input
                      type="text"
                      placeholder="Servidor_Lisboa"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      maxLength={20}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createNameValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      disabled={creatingServer}
                    />
                    {createNameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {createNameValidation}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <ServerFieldLabel
                      label="Host do endpoint"
                      help="Endpoint público usado pelos peers para alcançar este servidor. Introduza um IPv4 público ou um domínio válido com pelo menos um registo DNS do tipo A que resolva para um IPv4 público. Não inclua protocolo, porta ou caminho."
                    />
                    <input
                      type="text"
                      placeholder="Endereço IP ou hostname"
                      value={formData.endpointHost}
                      onChange={(e) => setFormData({ ...formData, endpointHost: e.target.value })}
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={creatingServer}
                    />
                  </div>

                  <div className="mt-6 flex flex-col gap-2">
                    <button
                      type="submit"
                      className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      disabled={creatingServer || Boolean(createNameValidation)}
                    >
                      {creatingServer ? "Criando..." : "Criar servidor"}
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                      onClick={() => setShowCreateModal(false)}
                      disabled={creatingServer}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </div>
            </aside>
          </div>
        ) : null}

        {secretModal ? (
          <div className="fixed inset-0 z-50">
            <div className="drawer-backdrop absolute inset-0 bg-black/30" role="presentation" />
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
                    {secretModal.type === "create" ? "✓ Servidor criado" : "✓ Secret regenerado"}
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">
                    {secretModal.type === "create"
                      ? "Servidor adicionado com sucesso"
                      : "Novo secret gerado"}
                  </h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    {secretModal.type === "create" ? (
                      <>
                        O servidor <span className="font-semibold">{secretModal.name}</span> foi
                        criado. Copie o secret abaixo e guarde num local seguro.
                      </>
                    ) : (
                      <>
                        Um novo secret foi gerado para{" "}
                        <span className="font-semibold">{secretModal.name}</span>. Copie-o e guarde
                        num local seguro.
                      </>
                    )}
                  </p>
                </div>

                <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Secret do Agent</p>
                  <div className="mt-3 flex items-center gap-2">
                    <code className="flex-1 break-all rounded-lg border border-[var(--line)] bg-white px-3 py-2 font-mono text-xs">
                      {secretModal.secret}
                    </code>
                    <button
                      type="button"
                      onClick={copySecretToClipboard}
                      className="flex items-center justify-center rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-[var(--brand)] hover:bg-[var(--brand-soft)]"
                      title="Copiar para clipboard"
                    >
                      {copiedSecret ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-[var(--line)] bg-yellow-50 p-4">
                  <p className="text-xs font-semibold text-yellow-800 uppercase tracking-wide">
                    ⚠ Importante
                  </p>
                  <p className="mt-2 text-xs text-yellow-700">
                    Este secret será mostrado apenas uma vez. Guarde-o num local seguro. Não será
                    possível recuperá-lo mais tarde.
                  </p>
                </div>

                <div className="mt-6 flex flex-col gap-2">
                  <button
                    type="button"
                    className="w-full rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    onClick={() =>
                      downloadAgentPackage(secretModal.id, secretModal.name, secretModal.secret)
                    }
                    disabled={packageLoading === secretModal.id}
                  >
                    {packageLoading === secretModal.id
                      ? "A preparar pacote..."
                      : "Descarregar pacote de instalação"}
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white"
                    onClick={() => {
                      setSecretModal(null);
                      setShowCreateModal(false);
                    }}
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </ConsoleShell>
    </ProtectedRoute>
  );
}

function ServerFieldLabel({ label, help }: { label: string; help: string }) {
  return (
    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
      <span>{label}</span>
      <HelpTooltip help={help} label={`Ajuda sobre ${label}`} />
    </div>
  );
}

function formatLastSeen(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("pt-PT");
}

function formatBytes(value: number | null | undefined) {
  return formatUnit(value, ["B", "KB", "MB", "GB", "TB"]);
}

function formatBandwidth(value: number | null | undefined) {
  return `${formatUnit(value, ["B", "KB", "MB", "GB"])}ps`;
}

function formatUnit(value: number | null | undefined, units: string[]) {
  let nextValue = Number(value ?? 0);
  if (!Number.isFinite(nextValue) || nextValue < 0) nextValue = 0;

  let unitIndex = 0;
  while (nextValue >= 1024 && unitIndex < units.length - 1) {
    nextValue /= 1024;
    unitIndex += 1;
  }

  const precision = nextValue >= 10 || unitIndex === 0 ? 0 : 1;
  return `${nextValue.toFixed(precision)} ${units[unitIndex]}`;
}
