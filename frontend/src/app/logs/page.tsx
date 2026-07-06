"use client";

/**
 * Consulta do histórico de eventos da plataforma.
 * Normaliza respostas antigas, permite pesquisa avançada e exporta resultados filtrados.
 */
import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileDown,
  RefreshCw,
  Search,
} from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { exportRows, type ExportFormat } from "@/lib/export-table";

type EventLog = {
  id: number;
  source: string | null;
  level: string | null;
  message: string;
  userId: number | null;
  serverId: number | null;
  networkId: number | null;
  groupId: number | null;
  peerId: number | null;
  entityLabels?: {
    user?: string | null;
    server?: string | null;
    network?: string | null;
    group?: string | null;
    peer?: string | null;
  };
  createdAt: string;
};

type EventLogsResponse = {
  items: EventLog[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type LegacyEventLog = Partial<EventLog> & {
  action?: string;
  details?: string;
  entityType?: string;
  entityId?: number;
};

const levelOptions = ["info", "warn", "error"];
const sourceOptions = [
  "api",
  "auth",
  "users",
  "servers",
  "networks",
  "groups",
  "peers",
  "user-groups",
  "network-roles",
  "event-logs",
];

function getLevelClass(level: string | null) {
  switch (level) {
    case "error":
      return "border-[#f1b9b5] bg-[#ffe4e2] text-[#952a27]";
    case "warn":
      return "border-[#f1d29e] bg-[#fff2da] text-[#8b5a10]";
    case "info":
      return "border-[#b6d5f3] bg-[#deefff] text-[#1f537f]";
    default:
      return "border-gray-200 bg-gray-100 text-gray-700";
  }
}

function getRelatedEntity(log: EventLog) {
  const entities = [
    ["user", log.userId, log.entityLabels?.user],
    ["server", log.serverId, log.entityLabels?.server],
    ["network", log.networkId, log.entityLabels?.network],
    ["group", log.groupId, log.entityLabels?.group],
    ["peer", log.peerId, log.entityLabels?.peer],
  ].filter(([, value]) => value);

  if (entities.length === 0) return "-";

  return entities
    .map(([type, value, label]) => {
      const displayLabel =
        typeof label === "string"
          ? (label.match(new RegExp(`^${value} \\\\((.*)\\\\)$`))?.[1] ?? label)
          : null;

      return `${type} #${value}${displayLabel ? ` (${displayLabel})` : ""}`;
    })
    .join(", ");
}

function normalizeEventLog(log: LegacyEventLog): EventLog {
  // Preenche campos ausentes em registos produzidos por versões anteriores.
  return {
    id: Number(log.id ?? 0),
    source: log.source ?? log.entityType ?? null,
    level: log.level ?? null,
    message: log.message ?? log.details ?? log.action ?? "-",
    userId: log.userId ?? null,
    serverId: log.serverId ?? null,
    networkId: log.networkId ?? null,
    groupId: log.groupId ?? null,
    peerId: log.peerId ?? null,
    entityLabels: log.entityLabels,
    createdAt: log.createdAt ?? new Date().toISOString(),
  };
}

function normalizeEventLogsResponse(data: unknown, fallbackLimit: number) {
  // Aceita tanto o formato paginado atual como uma lista simples de eventos.
  if (Array.isArray(data)) {
    const items = data.map(normalizeEventLog);
    return {
      items,
      total: items.length,
      totalPages: 1,
    };
  }

  if (typeof data === "object" && data !== null) {
    const payload = data as Partial<EventLogsResponse>;
    const items = Array.isArray(payload.items)
      ? payload.items.map(normalizeEventLog)
      : [];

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

export default function LogsPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [logs, setLogs] = useState<EventLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [level, setLevel] = useState("");
  const [source, setSource] = useState("");
  const [exportMode, setExportMode] = useState<"all" | "period">("all");
  const [exportStart, setExportStart] = useState("");
  const [exportEnd, setExportEnd] = useState("");

  const buildLogParams = useCallback(
    (options?: {
      page?: number;
      limit?: number;
      includeExportPeriod?: boolean;
    }) => {
      const params = new URLSearchParams({
        page: String(options?.page ?? page),
        limit: String(options?.limit ?? limit),
      });

      if (level) params.set("level", level);
      if (source) params.set("source", source);
      if (search.trim()) params.set("search", search.trim());

      if (options?.includeExportPeriod && exportMode === "period") {
        if (exportStart) params.set("startDate", new Date(exportStart).toISOString());
        if (exportEnd) params.set("endDate", new Date(exportEnd).toISOString());
      }

      return params;
    },
    [exportEnd, exportMode, exportStart, level, limit, page, search, source],
  );

  const loadLogs = useCallback(async () => {
    // Mantém paginação e filtros refletidos nos parâmetros enviados à API.
    if (!isAdmin) return;

    const params = buildLogParams();
    setLoading(true);
    const result = await protectedFetch<unknown>(
      `/event-logs?${params.toString()}`,
    );

    if (result.error) {
      show(result.error, "error");
    } else {
      const payload = normalizeEventLogsResponse(result.data, limit);
      setLogs(payload.items);
      setTotal(payload.total);
      setTotalPages(payload.totalPages);
    }

    setLoading(false);
  }, [buildLogParams, isAdmin, limit, protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadLogs();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadLogs]);

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput);
  };

  const resetFilters = () => {
    setPage(1);
    setSearch("");
    setSearchInput("");
    setLevel("");
    setSource("");
  };

  const fetchLogsForExport = async () => {
    // Recolhe todos os eventos filtrados para não exportar apenas a página atual.
    const firstParams = buildLogParams({
      page: 1,
      limit: 100,
      includeExportPeriod: true,
    });
    const firstResult = await protectedFetch<unknown>(
      `/event-logs?${firstParams.toString()}`,
    );

    if (firstResult.error) {
      throw new Error(firstResult.error);
    }

    const firstPayload = normalizeEventLogsResponse(firstResult.data, 100);
    const allItems = [...firstPayload.items];

    for (let nextPage = 2; nextPage <= firstPayload.totalPages; nextPage += 1) {
      const params = buildLogParams({
        page: nextPage,
        limit: 100,
        includeExportPeriod: true,
      });
      const result = await protectedFetch<unknown>(
        `/event-logs?${params.toString()}`,
      );

      if (result.error) {
        throw new Error(result.error);
      }

      allItems.push(...normalizeEventLogsResponse(result.data, 100).items);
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
      const rows = await fetchLogsForExport();
      exportRows(
        rows,
        [
          { header: "Nivel", value: (log) => log.level ?? "-" },
          { header: "Origem", value: (log) => log.source ?? "-" },
          { header: "Entidade", value: getRelatedEntity },
          { header: "Mensagem", value: (log) => log.message },
          { header: "Data/Hora", value: (log) => new Date(log.createdAt).toLocaleString("pt-PT") },
        ],
        `logs-${exportMode === "period" ? "periodo" : "todos"}`,
        format,
      );
    } catch (error) {
      show(error instanceof Error ? error.message : "Falha ao exportar logs", "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <ProtectedRoute roles={["admin"]}>
      <ConsoleShell
        title="Registos do Sistema"
        subtitle="Consulta paginada dos eventos gravados pela API."
      >
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Eventos</h2>
              <p className="text-sm text-[var(--muted)]">
                {total} eventos encontrados, a mostrar {logs.length} nesta
                página
              </p>
            </div>
            <button
              type="button"
              onClick={loadLogs}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold hover:bg-[var(--surface)] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Atualizar
            </button>
          </div>

          <div className="shadcn-card-header flex flex-col gap-3 border-t border-[var(--line)]">
            <form
              onSubmit={applySearch}
              className="flex flex-col gap-3 lg:flex-row lg:items-center"
            >
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm">
                <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                <input
                  className="w-full border-0 bg-transparent outline-none placeholder:text-[var(--muted)]"
                  placeholder="Pesquisar na mensagem"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
              </label>

              <select
                value={level}
                onChange={(event) => {
                  setPage(1);
                  setLevel(event.target.value);
                }}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
              >
                <option value="">Todos os níveis</option>
                {levelOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>

              <select
                value={source}
                onChange={(event) => {
                  setPage(1);
                  setSource(event.target.value);
                }}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
              >
                <option value="">Todas as origens</option>
                {sourceOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>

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

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center justify-center rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white"
                >
                  Filtrar
                </button>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center justify-center rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                >
                  Limpar
                </button>
              </div>
            </form>

            <div className="grid gap-3 border-t border-[var(--line)] pt-3 lg:grid-cols-[auto_auto_1fr_auto] lg:items-center">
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
                A exportação respeita os filtros atuais de nível, origem e pesquisa.
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleExport("pdf")}
                  disabled={exporting}
                  className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport("xls")}
                  disabled={exporting}
                  className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  XLS
                </button>
              </div>
            </div>
          </div>

          <div className="shadcn-card-content overflow-x-auto">
            <table className="shadcn-table min-w-full text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-4 py-3">Nível</th>
                  <th className="px-4 py-3">Origem</th>
                  <th className="px-4 py-3">Entidade</th>
                  <th className="px-4 py-3">Mensagem</th>
                  <th className="px-4 py-3">Data/Hora</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-[var(--muted)]"
                    >
                      A carregar eventos...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-[var(--muted)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" />
                        Nenhum evento encontrado
                      </span>
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr
                      key={log.id}
                      className="border-t border-[var(--line)] bg-white hover:bg-[var(--surface)]"
                    >
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${getLevelClass(
                            log.level,
                          )}`}
                        >
                          {log.level ?? "-"}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {log.source ?? "-"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {getRelatedEntity(log)}
                      </td>
                      <td className="max-w-[560px] px-4 py-3 text-xs text-[var(--muted)]">
                        {log.message}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {new Date(log.createdAt).toLocaleString("pt-PT")}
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
                onClick={() =>
                  setPage((current) => Math.min(current + 1, totalPages))
                }
                disabled={loading || page >= totalPages}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 font-semibold text-[var(--foreground)] disabled:opacity-50"
              >
                Seguinte
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </ConsoleShell>
    </ProtectedRoute>
  );
}
