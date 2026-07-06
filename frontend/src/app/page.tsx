"use client";

/**
 * Dashboard adaptado ao perfil autenticado.
 * Agrega métricas operacionais e apresenta apenas a informação permitida a cada função.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { MetricCard } from "@/components/metric-card";
import { StatusPill } from "@/components/status-pill";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { useToast } from "@/components/toast";

type ServerMetrics = {
  id: number;
  name: string;
  endpointHost: string;
  agentStatus: "online" | "offline" | "degraded";
  lastSeenAt?: string | null;
  cpuPercent?: number | string | null;
  ramPercent?: number | string | null;
  diskPercent?: number | string | null;
  uptimeSeconds?: number | string | null;
  peerCount: number;
  peersOnline: number;
  rxTotal: number | string;
  txTotal: number | string;
  rxRateBps?: number | string | null;
  txRateBps?: number | string | null;
};

type ActiveSession = {
  id: number;
  userId: number;
  userName?: string | null;
  userEmail?: string | null;
  userRole?: "admin" | "manager" | "user" | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
};

type ManagerNetwork = {
  id: number;
  name: string;
  interfaceName: string;
  cidr: string;
  serverTunnelIp: string;
  status: "active" | "disabled";
};

type ManagerUser = {
  id: number;
  name: string;
  email: string;
  status?: "active" | "disabled" | "pending";
};

type ManagerUserGroup = {
  userId: number;
  groupId: number;
  user?: ManagerUser | null;
};

type ManagerGroup = {
  id: number;
  networkId: number;
  name: string;
  status: "active" | "disabled";
  userGroups?: ManagerUserGroup[];
};

type ManagerPeer = {
  id: number;
  groupId: number;
  ownerUserId?: number | null;
  ownerUser?: ManagerUser | null;
  name?: string;
  peerIp?: string;
  status: "pending" | "active" | "disabled" | "revoked" | "failed";
  rxBytes?: number | string | null;
  txBytes?: number | string | null;
  lastHandshakeAt?: string | null;
  group?: {
    id: number;
    networkId: number;
    name: string;
  } | null;
};

type UserPeerDashboardEntry = {
  id: number;
  name: string;
  peerIp: string;
  status: "pending" | "active" | "disabled" | "revoked" | "failed";
  online: boolean;
  lastHandshakeAt: string | null;
  traffic: {
    sessionRxBytes: number;
    sessionTxBytes: number;
    accumulatedRxBytes: number;
    accumulatedTxBytes: number;
  };
  network: {
    id: number;
    name: string;
    cidr: string;
    status: "active" | "disabled";
    available: boolean;
  };
  server: {
    id: number;
    name: string;
    endpointHost: string;
    available: boolean;
  };
};

type UserDashboard = {
  totals: {
    peers: number;
    peersOnline: number;
    servers: number;
    serversAvailable: number;
    sessionRxBytes: number;
    sessionTxBytes: number;
    accumulatedRxBytes: number;
    accumulatedTxBytes: number;
  };
  peers: UserPeerDashboardEntry[];
};

const emptyUserDashboard: UserDashboard = {
  totals: {
    peers: 0,
    peersOnline: 0,
    servers: 0,
    serversAvailable: 0,
    sessionRxBytes: 0,
    sessionTxBytes: 0,
    accumulatedRxBytes: 0,
    accumulatedTxBytes: 0,
  },
  peers: [],
};

type ManagerSummary = {
  networks: ManagerNetwork[];
  groups: ManagerGroup[];
  peers: ManagerPeer[];
};

type NetworkUserTraffic = {
  userId: number;
  name: string;
  email: string;
  rxBytes: number;
  txBytes: number;
  totalBytes: number;
  activePeers: number;
};

type ManagerNetworkStats = {
  network: ManagerNetwork;
  groups: ManagerGroup[];
  peers: ManagerPeer[];
  activeUsers: number;
  totalUsers: number;
  activePeers: number;
  totalPeers: number;
  rxBytes: number;
  txBytes: number;
  topUsers: NetworkUserTraffic[];
};

export default function Home() {
  const { user, isReady } = useAuth();
  const role = user?.role ?? "user";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();
  const [servers, setServers] = useState<ServerMetrics[]>([]);
  const [adminPeers, setAdminPeers] = useState<ManagerPeer[]>([]);
  const [userDashboard, setUserDashboard] = useState<UserDashboard>(emptyUserDashboard);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [managerSummary, setManagerSummary] = useState<ManagerSummary>({
    networks: [],
    groups: [],
    peers: [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline" | "degraded">("all");
  const [serverFilter, setServerFilter] = useState<number | "all">("all");
  const [showAllOnlinePeers, setShowAllOnlinePeers] = useState(false);
  const [onlinePeersPage, setOnlinePeersPage] = useState(1);

  const loadServers = useCallback(async () => {
    // O dashboard administrativo combina servidores, peers e sessões numa única leitura.
    if (role !== "admin") return;

    setLoading(true);
    setError(null);

    const [serversResult, peersResult, sessionsResult] = await Promise.all([
      protectedFetch<ServerMetrics[]>("/servers"),
      protectedFetch<ManagerPeer[]>("/peers"),
      protectedFetch<ActiveSession[]>("/sessions/active"),
    ]);

    if (
      serversResult.isSessionEnded ||
      peersResult.isSessionEnded ||
      sessionsResult.isSessionEnded
    ) {
      return;
    }

    const nextError = serversResult.error || peersResult.error || sessionsResult.error;
    if (nextError) {
      setError(nextError);
      show(nextError, "error");
    } else {
      setServers(serversResult.data ?? []);
      setAdminPeers(peersResult.data ?? []);
      setActiveSessions(sessionsResult.data ?? []);
      setLastUpdated(new Date());
    }

    setLoading(false);
  }, [protectedFetch, role, show]);

  const loadManagerSummary = useCallback(async () => {
    // O gestor recebe apenas informação relacionada com as redes que lhe foram atribuídas.
    if (role !== "manager") return;

    setLoading(true);
    setError(null);

    const [networksResult, groupsResult, peersResult] = await Promise.all([
      protectedFetch<ManagerNetwork[]>("/networks"),
      protectedFetch<ManagerGroup[]>("/groups"),
      protectedFetch<ManagerPeer[]>("/peers"),
    ]);

    if (
      networksResult.isSessionEnded ||
      groupsResult.isSessionEnded ||
      peersResult.isSessionEnded
    ) {
      return;
    }

    const nextError = networksResult.error || groupsResult.error || peersResult.error;
    if (nextError) {
      setError(nextError);
      show(nextError, "error");
    } else {
      setManagerSummary({
        networks: networksResult.data ?? [],
        groups: groupsResult.data ?? [],
        peers: peersResult.data ?? [],
      });
      setLastUpdated(new Date());
    }

    setLoading(false);
  }, [protectedFetch, role, show]);

  useEffect(() => {
    if (role !== "admin") return;
    const timeoutId = window.setTimeout(() => {
      void loadServers();
    }, 0);
    const intervalId = window.setInterval(() => {
      void loadServers();
    }, 10000);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [loadServers, role]);

  useEffect(() => {
    if (role !== "manager") return;
    const timeoutId = window.setTimeout(() => {
      void loadManagerSummary();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadManagerSummary, role]);

  const loadUserSummary = useCallback(async () => {
    // O utilizador comum consulta um resumo limitado aos seus próprios peers.
    if (role !== "user") return;

    setLoading(true);
    setError(null);

    const result = await protectedFetch<UserDashboard>("/peers/dashboard/me");

    if (result.isSessionEnded) {
      return;
    }

    if (result.error) {
      setError(result.error);
      show(result.error, "error");
    } else {
      setUserDashboard(result.data ?? emptyUserDashboard);
      setLastUpdated(new Date());
    }

    setLoading(false);
  }, [protectedFetch, role, show]);

  useEffect(() => {
    if (role !== "user") return;
    const timeoutId = window.setTimeout(() => {
      void loadUserSummary();
    }, 0);
    const intervalId = window.setInterval(() => {
      void loadUserSummary();
    }, 10000);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [loadUserSummary, role]);

  const filteredServers = useMemo(() => {
    // Os filtros do dashboard são aplicados localmente às métricas já carregadas.
    return servers.filter((server) => {
      if (statusFilter !== "all" && server.agentStatus !== statusFilter) {
        return false;
      }
      if (serverFilter !== "all" && server.id !== serverFilter) {
        return false;
      }
      return true;
    });
  }, [servers, statusFilter, serverFilter]);

  const summaryMetrics = useMemo(() => {
    if (role !== "admin") return [] as Array<{ label: string; value: string; delta: string }>;

    const totalServers = filteredServers.length;
    const onlineServers = filteredServers.filter((server) => server.agentStatus === "online").length;
    const peersOnline = filteredServers.reduce((sum, server) => sum + server.peersOnline, 0);
    const peersTotal = filteredServers.reduce((sum, server) => sum + server.peerCount, 0);
    const avgCpu = averagePercent(filteredServers.map((server) => toNumber(server.cpuPercent)));
    const avgRam = averagePercent(filteredServers.map((server) => toNumber(server.ramPercent)));
    const rxRateBps = filteredServers.reduce((sum, server) => sum + toSafeNumber(server.rxRateBps), 0);
    const txRateBps = filteredServers.reduce((sum, server) => sum + toSafeNumber(server.txRateBps), 0);

    const updatedLabel = lastUpdated
      ? `Última atualização ${lastUpdated.toLocaleTimeString("pt-PT")}`
      : "Sem dados";

    return [
      {
        label: "Servidores online",
        value: `${onlineServers}/${totalServers}`,
        delta: updatedLabel,
      },
      {
        label: "Peers online",
        value: `${peersOnline}/${peersTotal}`,
        delta: "Estado agregado",
      },
      {
        label: "CPU media",
        value: `${avgCpu.toFixed(1)}%`,
        delta: "Media de uso",
      },
      {
        label: "RAM media",
        value: `${avgRam.toFixed(1)}%`,
        delta: "Media de uso",
      },
      {
        label: "Largura de banda",
        value: `↓ ${formatBandwidth(rxRateBps)}`,
        delta: `↑ ${formatBandwidth(txRateBps)}`,
      },
    ];
  }, [filteredServers, lastUpdated, role]);

  const managerMetrics = useMemo(() => {
    if (role !== "manager") return [] as Array<{ label: string; value: string; delta: string }>;

    const activePeers = managerSummary.peers.filter((peer) => peer.status === "active").length;
    const totalTraffic = managerSummary.peers.reduce(
      (sum, peer) => sum + toSafeNumber(peer.rxBytes) + toSafeNumber(peer.txBytes),
      0,
    );
    const updatedLabel = lastUpdated
      ? `Última atualização ${lastUpdated.toLocaleTimeString("pt-PT")}`
      : loading
        ? "A carregar"
        : "Sem dados";

    return [
      {
        label: "Redes atribuídas",
        value: String(managerSummary.networks.length),
        delta: "Âmbito do manager",
      },
      {
        label: "Grupos",
        value: String(managerSummary.groups.length),
        delta: "Nas redes atribuídas",
      },
      {
        label: "Peers ativos",
        value: String(activePeers),
        delta: `${managerSummary.peers.length} peers geridos`,
      },
      {
        label: "Tráfego agregado",
        value: formatBytes(totalTraffic),
        delta: error ?? updatedLabel,
      },
    ];
  }, [error, lastUpdated, loading, managerSummary, role]);

  const managerNetworkStats = useMemo(() => {
    if (role !== "manager") return [] as ManagerNetworkStats[];

    return managerSummary.networks.map((network) => {
      const groups = managerSummary.groups.filter((group) => group.networkId === network.id);
      const groupIds = new Set(groups.map((group) => group.id));
      const peers = managerSummary.peers.filter((peer) => {
        const networkId = peer.group?.networkId;
        return networkId === network.id || groupIds.has(peer.groupId);
      });
      const totalUsersById = new Map<number, ManagerUser>();

      for (const group of groups) {
        for (const membership of group.userGroups ?? []) {
          if (membership.userId > 0 && !totalUsersById.has(membership.userId)) {
            totalUsersById.set(membership.userId, membership.user ?? {
              id: membership.userId,
              name: `Utilizador #${membership.userId}`,
              email: "",
            });
          }
        }
      }

      const trafficByUser = new Map<number, NetworkUserTraffic>();

      for (const peer of peers) {
        const userId = peer.ownerUserId ?? peer.ownerUser?.id;
        if (!userId) continue;

        const user = peer.ownerUser ?? totalUsersById.get(userId) ?? {
          id: userId,
          name: `Utilizador #${userId}`,
          email: "",
        };
        const rxBytes = toSafeNumber(peer.rxBytes);
        const txBytes = toSafeNumber(peer.txBytes);
        const current = trafficByUser.get(userId) ?? {
          userId,
          name: user.name,
          email: user.email,
          rxBytes: 0,
          txBytes: 0,
          totalBytes: 0,
          activePeers: 0,
        };

        current.rxBytes += rxBytes;
        current.txBytes += txBytes;
        current.totalBytes += rxBytes + txBytes;
        if (peer.status === "active") {
          current.activePeers += 1;
        }
        trafficByUser.set(userId, current);
      }

      const users = Array.from(totalUsersById.values());
      const hasUserStatus = users.some((entry) => entry.status);
      const activeUsers = hasUserStatus
        ? users.filter((entry) => entry.status === "active").length
        : Array.from(trafficByUser.values()).filter((entry) => entry.activePeers > 0).length;
      const rxBytes = peers.reduce((sum, peer) => sum + toSafeNumber(peer.rxBytes), 0);
      const txBytes = peers.reduce((sum, peer) => sum + toSafeNumber(peer.txBytes), 0);

      return {
        network,
        groups,
        peers,
        activeUsers,
        totalUsers: totalUsersById.size,
        activePeers: peers.filter((peer) => peer.status === "active").length,
        totalPeers: peers.length,
        rxBytes,
        txBytes,
        topUsers: Array.from(trafficByUser.values())
          .sort((first, second) => second.totalBytes - first.totalBytes)
          .slice(0, 5),
      };
    });
  }, [managerSummary, role]);

  const adminOnlinePeers = useMemo(() => {
    if (role !== "admin") return [] as ManagerPeer[];

    return adminPeers
      .filter((peer) => isPeerOnline(peer))
      .sort((first, second) => getPeerTraffic(second) - getPeerTraffic(first));
  }, [adminPeers, role]);

  const onlinePeerPageSize = 3;
  const visibleOnlinePeers = useMemo(() => {
    if (!showAllOnlinePeers) return adminOnlinePeers.slice(0, onlinePeerPageSize);

    const start = (onlinePeersPage - 1) * onlinePeerPageSize;
    return adminOnlinePeers.slice(start, start + onlinePeerPageSize);
  }, [adminOnlinePeers, onlinePeersPage, showAllOnlinePeers]);

  const onlinePeerTotalPages = Math.max(
    Math.ceil(adminOnlinePeers.length / onlinePeerPageSize),
    1,
  );

  const topTrafficPeers = useMemo(() => {
    if (role !== "admin") return [] as ManagerPeer[];

    return [...adminPeers]
      .sort((first, second) => getPeerTraffic(second) - getPeerTraffic(first))
      .slice(0, 3);
  }, [adminPeers, role]);

  if (!isReady || !user) {
    return null;
  }

  return (
    <ProtectedRoute>
    <ConsoleShell
      title="Dashboard Operacional"
      subtitle={
        role === "user"
          ? "Disponibilidade, métricas e tráfego dos teus peers."
          : "Estado agregado dos servidores, redes e peers geridos pela plataforma."
      }
    >
      {role === "admin" ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {summaryMetrics.map((metric, index) => (
            <MetricCard key={metric.label} {...metric} index={index} />
          ))}
        </section>
      ) : role === "manager" ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {managerMetrics.map((metric, index) => (
            <MetricCard key={metric.label} {...metric} index={index} />
          ))}
        </section>
      ) : null}

      {role === "admin" ? (
        <section className="grid gap-3 xl:grid-cols-3">
          <article className="shadcn-card reveal-up overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">Peers online</h2>
                <p className="text-xs text-[var(--muted)]">Por tráfego total</p>
              </div>
              {adminOnlinePeers.length > onlinePeerPageSize ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowAllOnlinePeers((current) => !current);
                    setOnlinePeersPage(1);
                  }}
                  className="rounded-full border border-[var(--line)] bg-white px-3 py-1 text-xs font-semibold"
                >
                  {showAllOnlinePeers ? "Ver top 3" : "Ver mais"}
                </button>
              ) : null}
            </div>
            <div className="px-4 py-3">
              {visibleOnlinePeers.length === 0 ? (
                <p className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                  Sem peers online neste momento.
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleOnlinePeers.map((peer) => (
                    <TrafficRow
                      key={peer.id}
                      title={peer.name ?? `Peer #${peer.id}`}
                      subtitle={`${peer.ownerUser?.name ?? (peer.ownerUserId ? `Utilizador #${peer.ownerUserId}` : "Sem utilizador")} · ${peer.peerIp ?? "-"}`}
                      rxBytes={toSafeNumber(peer.rxBytes)}
                      txBytes={toSafeNumber(peer.txBytes)}
                    />
                  ))}
                </div>
              )}
              {showAllOnlinePeers && adminOnlinePeers.length > onlinePeerPageSize ? (
                <div className="mt-3 flex items-center justify-between text-xs text-[var(--muted)]">
                  <span>
                    Página {onlinePeersPage} de {onlinePeerTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setOnlinePeersPage((current) => Math.max(current - 1, 1))}
                      disabled={onlinePeersPage <= 1}
                      className="rounded-full border border-[var(--line)] bg-white px-3 py-1 font-semibold disabled:opacity-50"
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOnlinePeersPage((current) => Math.min(current + 1, onlinePeerTotalPages))
                      }
                      disabled={onlinePeersPage >= onlinePeerTotalPages}
                      className="rounded-full border border-[var(--line)] bg-white px-3 py-1 font-semibold disabled:opacity-50"
                    >
                      Próxima
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </article>

          <article className="shadcn-card reveal-up overflow-hidden">
            <div className="border-b border-[var(--line)] px-4 py-3">
              <h2 className="text-sm font-semibold">Top 3 tráfego</h2>
              <p className="text-xs text-[var(--muted)]">RX + TX registado</p>
            </div>
            <div className="px-4 py-3">
              {topTrafficPeers.length === 0 ? (
                <p className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                  Sem tráfego registado.
                </p>
              ) : (
                <div className="space-y-2">
                  {topTrafficPeers.map((peer) => (
                    <TrafficRow
                      key={peer.id}
                      title={peer.name ?? `Peer #${peer.id}`}
                      subtitle={peer.ownerUser?.name ?? (peer.ownerUserId ? `Utilizador #${peer.ownerUserId}` : "Sem utilizador")}
                      rxBytes={toSafeNumber(peer.rxBytes)}
                      txBytes={toSafeNumber(peer.txBytes)}
                    />
                  ))}
                </div>
              )}
            </div>
          </article>

          <article className="shadcn-card reveal-up overflow-hidden">
            <div className="border-b border-[var(--line)] px-4 py-3">
              <h2 className="text-sm font-semibold">Sessões ativas</h2>
              <p className="text-xs text-[var(--muted)]">Logins na plataforma</p>
            </div>
            <div className="px-4 py-3">
              {activeSessions.length === 0 ? (
                <p className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                  Sem sessões ativas.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeSessions.slice(0, 5).map((session) => (
                    <div
                      key={session.id}
                      className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-semibold">
                          {session.userName ?? `Utilizador #${session.userId}`}
                        </p>
                        <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--muted)]">
                          {session.userRole ?? "-"}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--muted)]">
                        {session.userEmail ?? "-"} · desde {formatLastSeen(session.createdAt)}
                      </p>
                    </div>
                  ))}
                  {activeSessions.length > 5 ? (
                    <p className="text-xs text-[var(--muted)]">
                      +{activeSessions.length - 5} sessões ativas adicionais
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </article>
        </section>
      ) : null}

      {role === "admin" ? (
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Estado dos servidores</h2>
              <p className="text-sm text-[var(--muted)]">
                {loading ? "A atualizar..." : error ? error : "Atualização automática a cada 10s."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-1">
                <span>Status</span>
                <select
                  className="bg-transparent text-xs outline-none"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
                >
                  <option value="all">Todos</option>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="degraded">Degraded</option>
                </select>
              </label>
              <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-1">
                <span>Servidor</span>
                <select
                  className="bg-transparent text-xs outline-none"
                  value={serverFilter}
                  onChange={(event) => {
                    const value = event.target.value;
                    setServerFilter(value === "all" ? "all" : Number(value));
                  }}
                >
                  <option value="all">Todos</option>
                  {servers.map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.name}
                    </option>
                  ))}
                </select>
              </label>
              <div>{lastUpdated ? `Última sincronização: ${lastUpdated.toLocaleTimeString()}` : "Sem dados"}</div>
            </div>
          </div>
          <div className="shadcn-card-content overflow-x-auto">
            <table className="shadcn-table min-w-full text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-4 py-3">Servidor</th>
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">CPU</th>
                  <th className="px-4 py-3">RAM</th>
                  <th className="px-4 py-3">Disco</th>
                  <th className="px-4 py-3">Peers</th>
                  <th className="px-4 py-3">RX/TX</th>
                  <th className="px-4 py-3">Largura de banda</th>
                  <th className="px-4 py-3">Uptime</th>
                  <th className="px-4 py-3">Ultimo sync</th>
                </tr>
              </thead>
              <tbody>
                {filteredServers.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-6 text-center text-[var(--muted)]">
                      {loading ? "A carregar..." : "Nenhum servidor"}
                    </td>
                  </tr>
                ) : (
                  filteredServers.map((server) => (
                    <tr key={server.id} className="border-t border-[var(--line)] bg-white">
                      <td className="px-4 py-3">
                        <div className="font-semibold">{server.name}</div>
                        <div className="text-xs text-[var(--muted)]">{server.endpointHost}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill value={server.agentStatus} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatPercent(toNumber(server.cpuPercent))}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatPercent(toNumber(server.ramPercent))}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatPercent(toNumber(server.diskPercent))}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {server.peersOnline}/{server.peerCount}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatBytes(toNumber(server.rxTotal) ?? 0)} / {formatBytes(toNumber(server.txTotal) ?? 0)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        ↓ {formatBandwidth(toSafeNumber(server.rxRateBps))}<br />
                        ↑ {formatBandwidth(toSafeNumber(server.txRateBps))}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatDuration(toNumber(server.uptimeSeconds))}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatLastSeen(server.lastSeenAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {role === "manager" ? (
        <section className="space-y-4">
          {loading ? (
            <div className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm text-[var(--muted)]">
              A carregar redes atribuídas...
            </div>
          ) : managerNetworkStats.length === 0 ? (
            <div className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm text-[var(--muted)]">
              Não existem redes atribuídas a este manager.
            </div>
          ) : (
            managerNetworkStats.map((entry) => (
              <article key={entry.network.id} className="shadcn-card reveal-up overflow-hidden">
                <div className="shadcn-card-header flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold">{entry.network.name}</h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Interface {entry.network.interfaceName} · {entry.network.cidr} · Gateway {entry.network.serverTunnelIp}
                    </p>
                  </div>
                  <StatusPill value={entry.network.status === "active" ? "active" : "offline"} />
                </div>

                <div className="shadcn-card-content grid gap-4 xl:grid-cols-[1fr_1.1fr]">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Utilizadores ativos</p>
                      <p className="mt-2 text-2xl font-semibold">
                        {entry.activeUsers}
                        <span className="text-sm font-normal text-[var(--muted)]"> / {entry.totalUsers}</span>
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Peers ativos</p>
                      <p className="mt-2 text-2xl font-semibold">
                        {entry.activePeers}
                        <span className="text-sm font-normal text-[var(--muted)]"> / {entry.totalPeers}</span>
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Recebido</p>
                      <p className="mt-2 text-2xl font-semibold">{formatBytes(entry.rxBytes)}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Enviado</p>
                      <p className="mt-2 text-2xl font-semibold">{formatBytes(entry.txBytes)}</p>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--line)] bg-white">
                    <div className="border-b border-[var(--line)] px-4 py-3">
                      <h3 className="text-sm font-semibold">Top 5 utilizadores por tráfego</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="shadcn-table min-w-full text-sm">
                        <thead className="text-left text-xs uppercase tracking-wide text-[var(--muted)]">
                          <tr>
                            <th className="px-4 py-3">Utilizador</th>
                            <th className="px-4 py-3">RX</th>
                            <th className="px-4 py-3">TX</th>
                            <th className="px-4 py-3">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {entry.topUsers.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-4 py-5 text-center text-[var(--muted)]">
                                Sem tráfego registado nesta rede.
                              </td>
                            </tr>
                          ) : (
                            entry.topUsers.map((traffic) => (
                              <tr key={traffic.userId} className="border-t border-[var(--line)]">
                                <td className="px-4 py-3">
                                  <p className="font-semibold">{traffic.name}</p>
                                  <p className="text-xs text-[var(--muted)]">{traffic.email || `ID ${traffic.userId}`}</p>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs">{formatBytes(traffic.rxBytes)}</td>
                                <td className="px-4 py-3 font-mono text-xs">{formatBytes(traffic.txBytes)}</td>
                                <td className="px-4 py-3 font-mono text-xs">{formatBytes(traffic.totalBytes)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>
      ) : null}

      {role === "user" ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <MetricCard
            label="Os meus peers"
            value={`${userDashboard.totals.peersOnline}/${userDashboard.totals.peers}`}
            delta={lastUpdated ? `Atualizado ${lastUpdated.toLocaleTimeString("pt-PT")}` : "Sem dados"}
            index={0}
          />
          <MetricCard
            label="Servidores disponíveis"
            value={`${userDashboard.totals.serversAvailable}/${userDashboard.totals.servers}`}
            delta="Disponibilidade dos meus peers"
            index={1}
          />
          <MetricCard
            label="Tráfego acumulado"
            value={formatBytes(
              userDashboard.totals.accumulatedRxBytes +
                userDashboard.totals.accumulatedTxBytes,
            )}
            delta={`RX ${formatBytes(userDashboard.totals.accumulatedRxBytes)} · TX ${formatBytes(userDashboard.totals.accumulatedTxBytes)}`}
            index={2}
          />
          <MetricCard
            label="Sessão atual"
            value={formatBytes(
              userDashboard.totals.sessionRxBytes + userDashboard.totals.sessionTxBytes,
            )}
            delta={`RX ${formatBytes(userDashboard.totals.sessionRxBytes)} · TX ${formatBytes(userDashboard.totals.sessionTxBytes)}`}
            index={3}
          />
          <MetricCard
            label="Estado"
            value={
              userDashboard.totals.peers === 0
                ? "Sem peers"
                : userDashboard.totals.peersOnline === userDashboard.totals.peers
                  ? "Disponível"
                  : userDashboard.totals.peersOnline > 0
                    ? "Parcial"
                    : "Offline"
            }
            delta="Estado dos meus acessos"
            index={4}
          />
        </section>
      ) : null}

      {role === "user" ? (
        <section className="space-y-4">
          {loading ? (
            <div className="shadcn-card p-5 text-sm text-[var(--muted)]">
              A carregar os teus peers e servidores...
            </div>
          ) : userDashboard.peers.length === 0 ? (
            <div className="shadcn-card p-5 text-sm text-[var(--muted)]">
              Ainda não existem peers associados à tua conta.
            </div>
          ) : (
            userDashboard.peers.map((peer) => (
              <article key={peer.id} className="shadcn-card reveal-up overflow-hidden">
                <div className="shadcn-card-header flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">
                        Peer #{peer.id} · {peer.name}
                      </h2>
                      <StatusPill value={peer.online ? "online" : "offline"} />
                    </div>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {peer.peerIp} · {peer.network.name} ({peer.network.cidr})
                    </p>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    Último handshake: {formatLastSeen(peer.lastHandshakeAt)}
                  </p>
                </div>

                <div className="shadcn-card-content grid gap-4 xl:grid-cols-[1fr_1.25fr]">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <PeerMetric
                      label="Acumulado RX"
                      value={formatBytes(peer.traffic.accumulatedRxBytes)}
                    />
                    <PeerMetric
                      label="Acumulado TX"
                      value={formatBytes(peer.traffic.accumulatedTxBytes)}
                    />
                    <PeerMetric
                      label="Sessão atual RX"
                      value={formatBytes(peer.traffic.sessionRxBytes)}
                    />
                    <PeerMetric
                      label="Sessão atual TX"
                      value={formatBytes(peer.traffic.sessionTxBytes)}
                    />
                  </div>

                  <div className="rounded-lg border border-[var(--line)] bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                          Disponibilidade do acesso
                        </p>
                        <h3 className="mt-2 font-semibold">
                          Servidor {peer.server.name}
                        </h3>
                        <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                          {peer.server.endpointHost}
                        </p>
                        <p className="mt-2 text-sm text-[var(--muted)]">
                          Suporta o peer {peer.name} na rede {peer.network.name}.
                        </p>
                      </div>
                      <StatusPill value={peer.server.available ? "online" : "offline"} />
                    </div>
                    <p
                      className={`mt-4 rounded-lg px-3 py-2 text-sm font-semibold ${
                        peer.server.available && peer.network.available
                          ? "bg-[#e5f6eb] text-[#155f3d]"
                          : "bg-[#ffe4e2] text-[#952a27]"
                      }`}
                    >
                      {peer.server.available && peer.network.available
                        ? "Servidor e rede disponíveis para este peer."
                        : "O acesso deste peer está temporariamente indisponível."}
                    </p>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>
      ) : null}
    </ConsoleShell>
    </ProtectedRoute>
  );
}

function TrafficRow({
  title,
  subtitle,
  rxBytes,
  txBytes,
}: {
  title: string;
  subtitle: string;
  rxBytes: number;
  txBytes: number;
}) {
  const totalBytes = rxBytes + txBytes;

  return (
    <div className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <p className="truncate text-xs text-[var(--muted)]">{subtitle}</p>
        </div>
        <p className="shrink-0 font-mono text-xs font-semibold">
          {formatBytes(totalBytes)}
        </p>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-2 font-mono text-[11px] text-[var(--muted)]">
        <span>RX {formatBytes(rxBytes)}</span>
        <span>TX {formatBytes(txBytes)}</span>
      </div>
    </div>
  );
}

function PeerMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</p>
      <p className="mt-2 font-mono text-lg font-semibold">{value}</p>
    </div>
  );
}

function getPeerTraffic(peer: ManagerPeer) {
  return toSafeNumber(peer.rxBytes) + toSafeNumber(peer.txBytes);
}

function isPeerOnline(peer: ManagerPeer) {
  if (!peer.lastHandshakeAt) return false;

  const lastHandshake = new Date(peer.lastHandshakeAt).getTime();
  if (!Number.isFinite(lastHandshake)) return false;

  return Date.now() - lastHandshake <= 180 * 1000;
}

function averagePercent(values: Array<number | null | undefined>) {
  const filtered = values.filter((value): value is number => typeof value === "number");
  if (filtered.length === 0) return 0;
  const sum = filtered.reduce((acc, value) => acc + value, 0);
  return Math.min(100, Math.max(0, sum / filtered.length));
}

function formatPercent(value: number | null | undefined) {
  if (value === null || value === undefined) return "-";
  if (!Number.isFinite(value)) return "-";
  return `${value.toFixed(1)}%`;
}

function formatDuration(seconds: number | null | undefined) {
  if (!seconds || !Number.isFinite(seconds)) return "-";
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatBytes(value: number | string | null | undefined) {
  const numericValue = toSafeNumber(value);
  if (!numericValue) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let amount = numericValue;
  while (amount >= 1024 && idx < units.length - 1) {
    amount /= 1024;
    idx += 1;
  }
  return `${amount.toFixed(1)} ${units[idx]}`;
}

function formatBandwidth(value: number | string | null | undefined) {
  return `${formatBytes(value)}ps`;
}

function formatLastSeen(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString();
}

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toSafeNumber(value: number | string | null | undefined) {
  const numericValue = toNumber(value);
  return numericValue && numericValue > 0 ? numericValue : 0;
}
