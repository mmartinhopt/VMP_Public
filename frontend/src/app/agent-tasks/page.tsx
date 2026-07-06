"use client";

/**
 * Consulta e acompanhamento das tarefas enviadas aos agents.
 * Inclui filtros, paginação, detalhe técnico, exportação e repetição de falhas.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileDown,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { exportRows, type ExportFormat } from "@/lib/export-table";
import { TableActionButton } from "@/components/table-action-button";

type AgentTaskStatus = "pending" | "success" | "failed";

type AgentTask = {
  id: number;
  type: string;
  status: AgentTaskStatus;
  serverId: number;
  serverName?: string | null;
  networkId?: number | null;
  networkName?: string | null;
  groupId?: number | null;
  groupName?: string | null;
  peerId?: number | null;
  peerName?: string | null;
  payload: Record<string, unknown>;
  result?: Record<string, unknown> | null;
  error?: string | null;
  requestedByUserId?: number | null;
  createdAt: string;
  completedAt?: string | null;
};

type AgentTasksResponse = {
  items: AgentTask[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

const statusOptions: { value: AgentTaskStatus; label: string }[] = [
  { value: "pending", label: "Pendente" },
  { value: "success", label: "Sucesso" },
  { value: "failed", label: "Falhada" },
];

const typeOptions = [
  "CREATE_NETWORK",
  "DELETE_NETWORK",
  "DISABLE_NETWORK",
  "ENABLE_NETWORK",
  "CREATE_PEER",
  "DELETE_PEER",
  "DISABLE_PEER",
  "ENABLE_PEER",
  "RELOAD_NETWORK",
  "RESTART_NETWORK",
  "SYNC_NETWORK",
];

function getStatusClass(status: AgentTaskStatus) {
  switch (status) {
    case "success":
      return "border-[#b7e0c2] bg-[#e8f8ec] text-[#216b35]";
    case "failed":
      return "border-[#f1b9b5] bg-[#ffe4e2] text-[#952a27]";
    case "pending":
      return "border-[#f1d29e] bg-[#fff2da] text-[#8b5a10]";
    default:
      return "border-gray-200 bg-gray-100 text-gray-700";
  }
}

function getStatusLabel(status: AgentTaskStatus) {
  return statusOptions.find((option) => option.value === status)?.label ?? status;
}

function normalizeAgentTasksResponse(data: unknown, fallbackLimit: number) {
  // Compatibiliza respostas paginadas e listas simples devolvidas por versões anteriores.
  if (Array.isArray(data)) {
    return {
      items: data as AgentTask[],
      total: data.length,
      totalPages: 1,
    };
  }

  if (typeof data === "object" && data !== null) {
    const payload = data as Partial<AgentTasksResponse>;
    const items = Array.isArray(payload.items) ? payload.items : [];

    return {
      items,
      total: Number(payload.total ?? items.length),
      totalPages: Math.max(Number(payload.totalPages ?? 1), 1),
    };
  }

  return {
    items: [],
    total: 0,
    totalPages: Math.max(Math.ceil(0 / fallbackLimit), 1),
  };
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("pt-PT");
}

function formatJson(value: unknown) {
  if (value === undefined || value === null) return "-";
  return JSON.stringify(value, null, 2);
}

function getEntitySummary(task: AgentTask) {
  const entities = [
    task.networkId ? `rede #${task.networkId}${task.networkName ? ` (${task.networkName})` : ""}` : null,
    task.groupId ? `grupo #${task.groupId}${task.groupName ? ` (${task.groupName})` : ""}` : null,
    task.peerId ? `peer #${task.peerId}${task.peerName ? ` (${task.peerName})` : ""}` : null,
  ].filter(Boolean);

  return entities.length > 0 ? entities.join(", ") : "-";
}

export default function AgentTasksPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [selectedTask, setSelectedTask] = useState<AgentTask | null>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [serverId, setServerId] = useState("");
  const [exportMode, setExportMode] = useState<"all" | "period">("all");
  const [exportStart, setExportStart] = useState("");
  const [exportEnd, setExportEnd] = useState("");

  const serverFilterIsValid = useMemo(() => {
    if (!serverId.trim()) return true;
    const value = Number(serverId);
    return Number.isInteger(value) && value > 0;
  }, [serverId]);

  const buildTaskParams = useCallback(
    (options?: {
      page?: number;
      limit?: number;
      includeExportPeriod?: boolean;
    }) => {
    const params = new URLSearchParams({
      page: String(options?.page ?? page),
      limit: String(options?.limit ?? limit),
    });

    if (status) params.set("status", status);
    if (type) params.set("type", type);
    if (serverId.trim()) params.set("serverId", serverId.trim());

      if (options?.includeExportPeriod && exportMode === "period") {
        if (exportStart) params.set("startDate", new Date(exportStart).toISOString());
        if (exportEnd) params.set("endDate", new Date(exportEnd).toISOString());
      }

      return params;
    },
    [exportEnd, exportMode, exportStart, limit, page, serverId, status, type],
  );

  const loadTasks = useCallback(async () => {
    // Carrega apenas a página visível, respeitando todos os filtros ativos.
    if (!isAdmin || !serverFilterIsValid) return;

    const params = buildTaskParams();
    setLoading(true);
    const result = await protectedFetch<unknown>(`/agent-tasks?${params.toString()}`);

    if (result.error) {
      show(result.error, "error");
    } else {
      const payload = normalizeAgentTasksResponse(result.data, limit);
      setTasks(payload.items);
      setTotal(payload.total);
      setTotalPages(payload.totalPages);
    }

    setLoading(false);
  }, [
    isAdmin,
    buildTaskParams,
    limit,
    protectedFetch,
    serverFilterIsValid,
    show,
  ]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadTasks();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadTasks]);

  const resetFilters = () => {
    setPage(1);
    setStatus("");
    setType("");
    setServerId("");
  };

  const fetchTasksForExport = async () => {
    // A exportação obtém o conjunto completo, não apenas a página apresentada.
    const firstParams = buildTaskParams({
      page: 1,
      limit: 100,
      includeExportPeriod: true,
    });
    const firstResult = await protectedFetch<unknown>(
      `/agent-tasks?${firstParams.toString()}`,
    );

    if (firstResult.error) {
      throw new Error(firstResult.error);
    }

    const firstPayload = normalizeAgentTasksResponse(firstResult.data, 100);
    const allItems = [...firstPayload.items];

    for (let nextPage = 2; nextPage <= firstPayload.totalPages; nextPage += 1) {
      const params = buildTaskParams({
        page: nextPage,
        limit: 100,
        includeExportPeriod: true,
      });
      const result = await protectedFetch<unknown>(
        `/agent-tasks?${params.toString()}`,
      );

      if (result.error) {
        throw new Error(result.error);
      }

      allItems.push(...normalizeAgentTasksResponse(result.data, 100).items);
    }

    return allItems;
  };

  const handleExport = async (format: ExportFormat) => {
    if (exportMode === "period" && !exportStart && !exportEnd) {
      show("Seleciona pelo menos uma data para exportar por período", "error");
      return;
    }

    setExporting(true);
    try {
      const rows = await fetchTasksForExport();
      exportRows(
        rows,
        [
          { header: "Estado", value: (task) => getStatusLabel(task.status) },
          { header: "Task", value: (task) => `${task.type} #${task.id}` },
          { header: "Servidor", value: (task) => task.serverName ?? `Servidor #${task.serverId}` },
          { header: "Entidades", value: getEntitySummary },
          { header: "Erro", value: (task) => task.error ?? "-" },
          { header: "Criada", value: (task) => formatDate(task.createdAt) },
          { header: "Concluida", value: (task) => formatDate(task.completedAt) },
        ],
        `tarefas-${exportMode === "period" ? "periodo" : "todas"}`,
        format,
      );
    } catch (error) {
      show(error instanceof Error ? error.message : "Falha ao exportar tarefas", "error");
    } finally {
      setExporting(false);
    }
  };

  const retryTask = async (task: AgentTask) => {
    // Apenas tarefas falhadas podem ser reenviadas ao agent.
    setActionLoading(task.id);
    const result = await protectedFetch(`/agent-tasks/${task.id}/retry`, {
      method: "POST",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show(`Task ${task.id} reativada`, "success");
      await loadTasks();
    }

    setActionLoading(null);
  };

  return (
    <ProtectedRoute roles={["admin"]}>
      <ConsoleShell
        title="Tarefas do Agent"
        subtitle="Fila de execução, resultados e reexecução de tarefas enviadas aos servidores."
      >
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Fila de tarefas</h2>
              <p className="text-sm text-[var(--muted)]">
                {total} tarefas encontradas, a mostrar {tasks.length} nesta página
              </p>
            </div>
            <button
              type="button"
              onClick={loadTasks}
              disabled={loading || !serverFilterIsValid}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold hover:bg-[var(--surface)] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Atualizar
            </button>
          </div>

          <div className="shadcn-card-header flex flex-col gap-3 border-t border-[var(--line)] lg:flex-row lg:items-center">
            <select
              value={status}
              onChange={(event) => {
                setPage(1);
                setStatus(event.target.value);
              }}
              className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value="">Todos os estados</option>
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              value={type}
              onChange={(event) => {
                setPage(1);
                setType(event.target.value);
              }}
              className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value="">Todos os tipos</option>
              {typeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>

            <label className="flex min-w-0 items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm">
              <span className="shrink-0 text-[var(--muted)]">Servidor</span>
              <input
                type="number"
                min={1}
                value={serverId}
                onChange={(event) => {
                  setPage(1);
                  setServerId(event.target.value);
                }}
                className="w-28 border-0 bg-transparent outline-none placeholder:text-[var(--muted)]"
                placeholder="ID"
              />
            </label>

            <select
              value={limit}
              onChange={(event) => {
                setPage(1);
                setLimit(Number(event.target.value));
              }}
              className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value={20}>20 por página</option>
              <option value={50}>50 por página</option>
              <option value={100}>100 por página</option>
            </select>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
            >
              Limpar
            </button>
          </div>

          <div className="shadcn-card-header grid gap-3 border-t border-[var(--line)] lg:grid-cols-[auto_auto_1fr_auto] lg:items-center">
            <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm">
              <FileDown className="h-4 w-4 text-[var(--muted)]" />
              <select
                value={exportMode}
                onChange={(event) => setExportMode(event.target.value as typeof exportMode)}
                className="bg-transparent text-sm outline-none"
              >
                <option value="all">Exportar tudo</option>
                <option value="period">Exportar período</option>
              </select>
            </label>

            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="datetime-local"
                value={exportStart}
                onChange={(event) => setExportStart(event.target.value)}
                disabled={exportMode !== "period"}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm disabled:opacity-50"
              />
              <input
                type="datetime-local"
                value={exportEnd}
                onChange={(event) => setExportEnd(event.target.value)}
                disabled={exportMode !== "period"}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm disabled:opacity-50"
              />
            </div>

            <p className="text-xs text-[var(--muted)]">
              A exportação respeita os filtros atuais de estado, tipo e servidor.
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleExport("pdf")}
                disabled={exporting || !serverFilterIsValid}
                className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => void handleExport("xls")}
                disabled={exporting || !serverFilterIsValid}
                className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                XLS
              </button>
            </div>
          </div>

          {!serverFilterIsValid ? (
            <div className="border-t border-[var(--line)] px-4 py-3 text-sm text-[#952a27]">
              O ID do servidor tem de ser um número inteiro positivo.
            </div>
          ) : null}

          <div className="shadcn-card-content overflow-x-auto">
            <table className="shadcn-table min-w-full text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Servidor</th>
                  <th className="px-4 py-3">Entidades</th>
                  <th className="px-4 py-3">Erro</th>
                  <th className="px-4 py-3">Criada</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[var(--muted)]">
                      A carregar tarefas...
                    </td>
                  </tr>
                ) : tasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[var(--muted)]">
                      <span className="inline-flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" />
                        Nenhuma tarefa encontrada
                      </span>
                    </td>
                  </tr>
                ) : (
                  tasks.map((task) => (
                    <tr
                      key={task.id}
                      className="border-t border-[var(--line)] bg-white hover:bg-[var(--surface)]"
                    >
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${getStatusClass(
                            task.status,
                          )}`}
                        >
                          {getStatusLabel(task.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold">{task.type}</div>
                        <div className="text-xs text-[var(--muted)]">#{task.id}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{task.serverName ?? `Servidor #${task.serverId}`}</div>
                        <div className="text-xs text-[var(--muted)]">#{task.serverId}</div>
                      </td>
                      <td className="max-w-[300px] px-4 py-3 text-xs text-[var(--muted)]">
                        {getEntitySummary(task)}
                      </td>
                      <td className="max-w-[360px] px-4 py-3 text-xs text-[#952a27]">
                        {task.error ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-xs">{formatDate(task.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <TableActionButton
                            onClick={() => setSelectedTask(task)}
                            tone="primary"
                            title="Ver detalhe"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </TableActionButton>
                          <TableActionButton
                            onClick={() => retryTask(task)}
                            disabled={task.status !== "failed" || actionLoading === task.id}
                            tone="warning"
                            title="Reexecutar"
                          >
                            <Play className="h-3.5 w-3.5" />
                          </TableActionButton>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="shadcn-card-footer flex flex-col gap-3 border-t border-[var(--line)] px-4 py-3 text-sm text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
            <span>
              Página {page} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(current - 1, 1))}
                disabled={loading || page <= 1}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 font-semibold text-[var(--foreground)] disabled:opacity-50"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(current + 1, totalPages))}
                disabled={loading || page >= totalPages}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 font-semibold text-[var(--foreground)] disabled:opacity-50"
              >
                Seguinte
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {selectedTask ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-lg border border-[var(--line)] bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
                <div>
                  <h3 className="text-lg font-semibold">Task #{selectedTask.id}</h3>
                  <p className="text-sm text-[var(--muted)]">{selectedTask.type}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTask(null)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] hover:bg-[var(--surface)]"
                  title="Fechar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[calc(90vh-82px)] space-y-4 overflow-y-auto p-5">
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-lg border border-[var(--line)] p-3">
                    <p className="text-xs text-[var(--muted)]">Estado</p>
                    <p className="mt-1 font-semibold">{getStatusLabel(selectedTask.status)}</p>
                  </div>
                  <div className="rounded-lg border border-[var(--line)] p-3">
                    <p className="text-xs text-[var(--muted)]">Criada</p>
                    <p className="mt-1 font-semibold">{formatDate(selectedTask.createdAt)}</p>
                  </div>
                  <div className="rounded-lg border border-[var(--line)] p-3">
                    <p className="text-xs text-[var(--muted)]">Concluída</p>
                    <p className="mt-1 font-semibold">{formatDate(selectedTask.completedAt)}</p>
                  </div>
                </div>

                {selectedTask.error ? (
                  <div className="rounded-lg border border-[#f1b9b5] bg-[#ffe4e2] p-3 text-sm text-[#952a27]">
                    {selectedTask.error}
                  </div>
                ) : null}

                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-sm font-semibold">Payload</h4>
                    <pre className="max-h-80 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                      {formatJson(selectedTask.payload)}
                    </pre>
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-semibold">Resultado</h4>
                    <pre className="max-h-80 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                      {formatJson(selectedTask.result)}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </ConsoleShell>
    </ProtectedRoute>
  );
}
