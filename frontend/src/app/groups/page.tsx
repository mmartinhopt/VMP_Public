"use client";

/**
 * Gestão dos grupos de endereçamento dentro de cada rede.
 * Valida intervalos IP, associa utilizadores e resume os peers pertencentes ao grupo.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpDown, ChevronDown, ChevronRight, Pencil, Plus, Trash2, RefreshCw, UserPlus } from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { StatusPill } from "@/components/status-pill";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { HelpTooltip } from "@/components/help-tooltip";
import { TableActionButton } from "@/components/table-action-button";

type Group = {
  id: number;
  networkId: number;
  name: string;
  description?: string;
  ipRangeStart: string;
  ipRangeEnd: string;
  status: "active" | "disabled";
  createdAt: string;
  updatedAt: string;
  peers?: { id: number; name: string }[];
  userGroups?: UserGroup[];
};

type Network = {
  id: number;
  serverId: number;
  name: string;
  interfaceName: string;
  cidr: string;
  serverTunnelIp: string;
  server?: {
    id: number;
    name: string;
    endpointHost: string;
  };
};

type GroupForm = {
  networkId: number;
  name: string;
  description: string;
  ipRangeStart: string;
  ipRangeEnd: string;
};

type User = {
  id: number;
  name: string;
  email: string;
  role?: "admin" | "manager" | "user";
};

type UserGroup = {
  userId: number;
  groupId: number;
  user?: User;
};

type MemberForm = {
  userId: number;
};

const emptyGroupForm: GroupForm = {
  networkId: 0,
  name: "",
  description: "",
  ipRangeStart: "",
  ipRangeEnd: "",
};

const emptyMemberForm: MemberForm = {
  userId: 0,
};

type IpRangeValidation = {
  error: string | null;
  firstUsable?: string;
  lastUsable?: string;
  usedRanges: string[];
};

type SortKey = "id" | "name" | "network" | "server" | "users" | "peers";
type SortDirection = "asc" | "desc";

function parseIpv4(ip: string): number | null {
  // Converte IPv4 para número para permitir comparações e cálculos de intervalos.
  const parts = ip.trim().split(".");

  if (parts.length !== 4) return null;

  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;

    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;

    value = (value << 8) + octet;
  }

  return value >>> 0;
}

function ipv4FromNumber(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join(".");
}

function parseCidr(cidr: string) {
  // Calcula os limites utilizáveis da rede sem depender de bibliotecas externas.
  const [networkIp, prefixRaw] = cidr.trim().split("/");
  const prefix = Number(prefixRaw);
  const networkValue = parseIpv4(networkIp ?? "");

  if (
    networkValue === null ||
    !Number.isInteger(prefix) ||
    prefix < 0 ||
    prefix > 32
  ) {
    return null;
  }

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (networkValue & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;

  if (networkValue !== network) return null;

  return {
    firstUsable: prefix >= 31 ? network : network + 1,
    lastUsable: prefix >= 31 ? broadcast : broadcast - 1,
  };
}

function rangesOverlap(start: number, end: number, otherStart: number, otherEnd: number) {
  // Impede que dois grupos da mesma rede reservem os mesmos endereços.
  return start <= otherEnd && otherStart <= end;
}

function getGroupTextValidation(form: Pick<GroupForm, "name" | "description">) {
  if (!form.name.trim()) return "O nome do grupo é obrigatório.";
  if (form.name.length > 50) return "O nome do grupo não pode exceder 50 caracteres.";
  if (!/^[A-Za-z0-9._-]+$/.test(form.name)) {
    return "O nome só pode conter letras, números e os caracteres especiais -, _ e .; não são permitidos espaços.";
  }
  if (form.description.length > 100) {
    return "A descrição não pode exceder 100 caracteres.";
  }
  return null;
}

export default function GroupsPage() {
  const { user } = useAuth();
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [showCreateDrawer, setShowCreateDrawer] = useState(false);
  const [createForm, setCreateForm] = useState<GroupForm>(emptyGroupForm);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<GroupForm>(emptyGroupForm);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [expandedGroupId, setExpandedGroupId] = useState<number | null>(null);
  const [memberForms, setMemberForms] = useState<Record<number, MemberForm>>({});
  const [memberSubmitting, setMemberSubmitting] = useState(false);
  const [search, setSearch] = useState("");
  const [serverFilter, setServerFilter] = useState<number>(0);
  const [networkFilter, setNetworkFilter] = useState<number>(0);
  const [sortKey, setSortKey] = useState<SortKey>("network");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const getIpRangeValidation = (
    form: GroupForm,
    ignoredGroupId?: number,
  ): IpRangeValidation => {
    const selectedNetwork =
      networks.find((network) => network.id === form.networkId) ?? null;

    if (!selectedNetwork) return { error: null, usedRanges: [] };

    const networkRange = parseCidr(selectedNetwork.cidr);
    const serverIp = parseIpv4(selectedNetwork.serverTunnelIp);
    const startIp = form.ipRangeStart.trim()
      ? parseIpv4(form.ipRangeStart)
      : null;
    const endIp = form.ipRangeEnd.trim()
      ? parseIpv4(form.ipRangeEnd)
      : null;
    const usedGroups = groups.filter(
      (group) => group.networkId === selectedNetwork.id && group.id !== ignoredGroupId,
    );
    const usedRanges = usedGroups.map(
      (group) => `${group.name}: ${group.ipRangeStart} - ${group.ipRangeEnd}`,
    );

    if (!networkRange) {
      return { error: "CIDR da rede inválido.", usedRanges };
    }

    const base = {
      firstUsable: ipv4FromNumber(networkRange.firstUsable),
      lastUsable: ipv4FromNumber(networkRange.lastUsable),
      usedRanges,
    };

    if (!form.ipRangeStart.trim() && !form.ipRangeEnd.trim()) {
      return { error: null, ...base };
    }

    if (form.ipRangeStart.trim() && startIp === null) {
      return { error: "IP inicial inválido.", ...base };
    }

    if (form.ipRangeEnd.trim() && endIp === null) {
      return { error: "IP final inválido.", ...base };
    }

    if (startIp !== null) {
      if (startIp < networkRange.firstUsable || startIp > networkRange.lastUsable) {
        return {
          error: `O IP inicial tem de estar entre ${base.firstUsable} e ${base.lastUsable}.`,
          ...base,
        };
      }

      if (serverIp !== null && startIp === serverIp) {
        return {
          error: `O IP inicial não pode ser o IP do servidor (${selectedNetwork.serverTunnelIp}).`,
          ...base,
        };
      }

      for (const group of usedGroups) {
        const usedStart = parseIpv4(group.ipRangeStart);
        const usedEnd = parseIpv4(group.ipRangeEnd);

        if (usedStart !== null && usedEnd !== null && usedStart <= startIp && startIp <= usedEnd) {
          return {
            error: `O IP inicial já pertence ao grupo "${group.name}" (${group.ipRangeStart} - ${group.ipRangeEnd}).`,
            ...base,
          };
        }
      }
    }

    if (endIp !== null) {
      if (endIp < networkRange.firstUsable || endIp > networkRange.lastUsable) {
        return {
          error: `O IP final tem de estar entre ${base.firstUsable} e ${base.lastUsable}.`,
          ...base,
        };
      }

      if (serverIp !== null && endIp === serverIp) {
        return {
          error: `O IP final não pode ser o IP do servidor (${selectedNetwork.serverTunnelIp}).`,
          ...base,
        };
      }

      for (const group of usedGroups) {
        const usedStart = parseIpv4(group.ipRangeStart);
        const usedEnd = parseIpv4(group.ipRangeEnd);

        if (usedStart !== null && usedEnd !== null && usedStart <= endIp && endIp <= usedEnd) {
          return {
            error: `O IP final já pertence ao grupo "${group.name}" (${group.ipRangeStart} - ${group.ipRangeEnd}).`,
            ...base,
          };
        }
      }
    }

    if (startIp !== null && endIp !== null) {
      if (startIp > endIp) {
        return { error: "O IP inicial não pode ser maior que o IP final.", ...base };
      }

      if (serverIp !== null && startIp <= serverIp && serverIp <= endIp) {
        return {
          error: `O range não pode incluir o IP do servidor (${selectedNetwork.serverTunnelIp}).`,
          ...base,
        };
      }

      for (const group of usedGroups) {
        const usedStart = parseIpv4(group.ipRangeStart);
        const usedEnd = parseIpv4(group.ipRangeEnd);

        if (
          usedStart !== null &&
          usedEnd !== null &&
          rangesOverlap(startIp, endIp, usedStart, usedEnd)
        ) {
          return {
            error: `O range sobrepõe-se ao grupo "${group.name}" (${group.ipRangeStart} - ${group.ipRangeEnd}).`,
            ...base,
          };
        }
      }
    }

    return { error: null, ...base };
  };
  const selectedNetwork =
    networks.find((network) => network.id === createForm.networkId) ?? null;
  const editSelectedNetwork =
    networks.find((network) => network.id === editForm.networkId) ?? null;
  const groupIpValidation = getIpRangeValidation(createForm);
  const editIpValidation = getIpRangeValidation(editForm, editingGroupId ?? undefined);

  const loadGroups = useCallback(async () => {
    // O backend já limita os grupos de acordo com as permissões do utilizador.
    setLoading(true);
    const result = await protectedFetch<Group[]>("/groups");
    if (result.error) {
      show(result.error, "error");
    } else {
      setGroups(result.data ?? []);
    }
    setLoading(false);
  }, [protectedFetch, show]);

  const loadNetworks = useCallback(async () => {
    const result = await protectedFetch<Network[]>("/networks");
    if (result.error) {
      show(result.error, "error");
    } else {
      setNetworks(result.data ?? []);
    }
  }, [protectedFetch, show]);

  const loadUsers = useCallback(async () => {
    const result = await protectedFetch<User[]>("/users");
    if (result.error) {
      show(result.error, "error");
    } else {
      setUsers(result.data ?? []);
    }
  }, [protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadGroups();
      void loadNetworks();
      void loadUsers();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadGroups, loadNetworks, loadUsers]);

  const handleCreateGroup = async () => {
    if (!createForm.networkId || !createForm.name || !createForm.ipRangeStart || !createForm.ipRangeEnd) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    const textValidation = getGroupTextValidation(createForm);
    if (textValidation) {
      show(textValidation, "error");
      return;
    }

    if (groupIpValidation.error) {
      show(groupIpValidation.error, "error");
      return;
    }

    setCreateSubmitting(true);
    const result = await protectedFetch<Group>("/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(createForm),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Grupo criado com sucesso", "success");
      setCreateForm(emptyGroupForm);
      setShowCreateDrawer(false);
      await loadGroups();
    }
    setCreateSubmitting(false);
  };

  const handleDeleteGroup = async (group: Group) => {
    const userCount = group.userGroups?.length ?? 0;
    const peerCount = group.peers?.length ?? 0;
    const message = [
      `Apagar o grupo "${group.name}"?`,
      "",
      `O backend vai também apagar automaticamente ${userCount} associação(ões) de utilizadores e ${peerCount} peer(s) associados a este grupo.`,
      "",
      "Esta ação não pode ser revertida.",
    ].join("\n");

    if (!confirm(message)) return;

    const result = await protectedFetch<{ message?: string }>(`/groups/${group.id}`, {
      method: "DELETE",
    });
    if (result.error) {
      show(result.error, "error");
    } else {
      show(result.data?.message ?? "Grupo apagado com sucesso", "success");
      await loadGroups();
    }
  };

  const handleEditGroup = (group: Group) => {
    setEditingGroupId(group.id);
    setEditForm({
      networkId: group.networkId,
      name: group.name,
      description: group.description ?? "",
      ipRangeStart: group.ipRangeStart,
      ipRangeEnd: group.ipRangeEnd,
    });
    setShowCreateDrawer(false);
  };

  const handleUpdateGroup = async () => {
    if (!editingGroupId) return;

    if (!editForm.networkId || !editForm.name || !editForm.ipRangeStart || !editForm.ipRangeEnd) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    const textValidation = getGroupTextValidation(editForm);
    if (textValidation) {
      show(textValidation, "error");
      return;
    }

    if (editIpValidation.error) {
      show(editIpValidation.error, "error");
      return;
    }

    setEditSubmitting(true);
    const result = await protectedFetch<Group>(`/groups/${editingGroupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editForm),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Grupo atualizado com sucesso", "success");
      setEditingGroupId(null);
      setEditForm(emptyGroupForm);
      await loadGroups();
    }

    setEditSubmitting(false);
  };

  const getGroupMembers = (group: Group) => group.userGroups ?? [];

  const getMemberForm = (groupId: number) => memberForms[groupId] ?? emptyMemberForm;

  const setMemberForm = (groupId: number, form: MemberForm) => {
    setMemberForms((current) => ({
      ...current,
      [groupId]: form,
    }));
  };

  const getAvailableUsers = (group: Group) => {
    const memberIds = new Set(getGroupMembers(group).map((member) => member.userId));
    return users.filter((entry) => !memberIds.has(entry.id));
  };

  const handleAddMember = async (group: Group) => {
    // A associação é guardada separadamente para manter grupos e utilizadores desacoplados.
    const form = getMemberForm(group.id);

    if (!form.userId) {
      show("Selecione um utilizador", "error");
      return;
    }

    setMemberSubmitting(true);
    const result = await protectedFetch<UserGroup>("/user-groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId: group.id,
        userId: form.userId,
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Utilizador adicionado ao grupo", "success");
      setMemberForm(group.id, emptyMemberForm);
      await loadGroups();
    }

    setMemberSubmitting(false);
  };

  const handleRemoveMember = async (groupId: number, userId: number) => {
    if (!window.confirm("Remover este utilizador do grupo?")) return;

    setMemberSubmitting(true);
    const result = await protectedFetch(`/user-groups/${userId}/${groupId}`, {
      method: "DELETE",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Utilizador removido do grupo", "success");
      await loadGroups();
    }

    setMemberSubmitting(false);
  };

  const servers = useMemo(() => {
    const byId = new Map<number, { id: number; name: string }>();
    networks.forEach((network) => {
      byId.set(network.server?.id ?? network.serverId, {
        id: network.server?.id ?? network.serverId,
        name: network.server?.name ?? `Servidor #${network.serverId}`,
      });
    });
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, "pt"));
  }, [networks]);

  const visibleNetworks = useMemo(
    () =>
      networks
        .filter((network) => serverFilter === 0 || network.serverId === serverFilter)
        .sort((a, b) => a.name.localeCompare(b.name, "pt")),
    [networks, serverFilter],
  );

  const getNetwork = (networkId: number) =>
    networks.find((network) => network.id === networkId);

  const getServerName = (networkId: number) => {
    const network = getNetwork(networkId);
    return network?.server?.name ?? (network ? `Servidor #${network.serverId}` : "-");
  };

  const normalizedSearch = search.trim().toLowerCase();
  const sortMultiplier = sortDirection === "asc" ? 1 : -1;
  const filteredGroups = groups
      .filter((group) => {
        const network = getNetwork(group.networkId);
        const serverName = getServerName(group.networkId);
        const matchesSearch =
          !normalizedSearch ||
          group.name.toLowerCase().includes(normalizedSearch) ||
          network?.name.toLowerCase().includes(normalizedSearch) ||
          serverName.toLowerCase().includes(normalizedSearch) ||
          group.ipRangeStart.includes(normalizedSearch) ||
          group.ipRangeEnd.includes(normalizedSearch);
        const matchesServer = serverFilter === 0 || network?.serverId === serverFilter;
        const matchesNetwork = networkFilter === 0 || group.networkId === networkFilter;
        return matchesSearch && matchesServer && matchesNetwork;
      })
      .sort((a, b) => {
        const aNetwork = getNetwork(a.networkId)?.name ?? "";
        const bNetwork = getNetwork(b.networkId)?.name ?? "";
        const aServer = getServerName(a.networkId);
        const bServer = getServerName(b.networkId);
        const values: Record<SortKey, [string | number, string | number]> = {
          id: [a.id, b.id],
          name: [a.name, b.name],
          network: [aNetwork, bNetwork],
          server: [aServer, bServer],
          users: [a.userGroups?.length ?? 0, b.userGroups?.length ?? 0],
          peers: [a.peers?.length ?? 0, b.peers?.length ?? 0],
        };
        const [first, second] = values[sortKey];
        const comparison =
          typeof first === "number" && typeof second === "number"
            ? first - second
            : String(first).localeCompare(String(second), "pt");

        if (comparison !== 0) return comparison * sortMultiplier;
        return a.name.localeCompare(b.name, "pt");
      });

  const changeSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDirection("asc");
  };

  const getNetworkLabel = (network: Network) => {
    const serverName = network.server?.name ?? `Servidor #${network.serverId}`;
    return `${serverName} / ${network.name} (${network.cidr})`;
  };

  if (!user) return null;

  return (
    <ProtectedRoute roles={["admin", "manager"]}>
      <ConsoleShell
        title="Grupos"
        subtitle="Organização dos grupos de acesso dentro das redes WireGuard."
      >
        <div className="space-y-6">
          <section className="shadcn-card reveal-up overflow-hidden">
            <div className="shadcn-card-header flex flex-col gap-3">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Grupos de acesso</h2>
                  <p className="text-sm text-[var(--muted)]">
                    Clique num grupo para gerir os respetivos utilizadores.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={loadGroups}
                    className="inline-flex items-center justify-center rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm font-semibold transition hover:bg-[var(--brand-soft)]"
                    title="Atualizar grupos"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      setEditingGroupId(null);
                      setEditForm(emptyGroupForm);
                      setShowCreateDrawer(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)]"
                  >
                    <Plus className="h-4 w-4" />
                    Novo grupo
                  </button>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Pesquisar grupo, rede ou servidor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm placeholder-[var(--muted)]"
              />
              <select
                value={serverFilter}
                onChange={(e) => {
                  const nextServerId = Number(e.target.value);
                  setServerFilter(nextServerId);
                  if (
                    networkFilter !== 0 &&
                    networks.find((network) => network.id === networkFilter)?.serverId !== nextServerId
                  ) {
                    setNetworkFilter(0);
                  }
                }}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
              >
                <option value={0}>Todos os servidores</option>
                {servers.map((server) => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
              </select>
              <select
                value={networkFilter}
                onChange={(e) => setNetworkFilter(Number(e.target.value))}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
              >
                <option value={0}>Todas as redes</option>
                {visibleNetworks.map((network) => (
                  <option key={network.id} value={network.id}>
                    {network.name} ({network.cidr})
                  </option>
                ))}
              </select>
            </div>

            </div>
            <div className="shadcn-card-content overflow-x-auto">
              <table className="shadcn-table min-w-full text-sm">
                <thead className="text-left">
                  <tr>
                    <SortableHeader label="ID" sortKey="id" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Grupo" sortKey="name" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Rede" sortKey="network" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Servidor" sortKey="server" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Utilizadores" sortKey="users" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Peers" sortKey="peers" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">A carregar...</td>
                    </tr>
                  ) : filteredGroups.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">Nenhum grupo encontrado</td>
                    </tr>
                  ) : filteredGroups.map((group) => {
                    const isExpanded = expandedGroupId === group.id;
                    const members = getGroupMembers(group);
                    const memberForm = getMemberForm(group.id);
                    const availableUsers = getAvailableUsers(group);

                    return (
                      <Fragment key={group.id}>
                        <tr className="border-t border-[var(--line)] bg-white transition hover:bg-[var(--brand-soft)]">
                          <td className="font-mono text-xs">#{group.id}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setExpandedGroupId(isExpanded ? null : group.id)}
                              className="flex items-center gap-2 text-left"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 text-[var(--muted)]" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
                              )}
                              <span>
                                <span className="block font-semibold">{group.name}</span>
                                <span className="text-xs text-[var(--muted)]">
                                  {group.ipRangeStart} - {group.ipRangeEnd}
                                </span>
                              </span>
                            </button>
                          </td>
                          <td>
                            <p className="font-semibold">{getNetwork(group.networkId)?.name ?? "-"}</p>
                            <p className="font-mono text-xs text-[var(--muted)]">
                              {getNetwork(group.networkId)?.cidr ?? "-"}
                            </p>
                          </td>
                          <td className="font-semibold">{getServerName(group.networkId)}</td>
                          <td className="font-mono text-xs">{members.length}</td>
                          <td className="font-mono text-xs">{group.peers?.length ?? 0}</td>
                          <td>
                            <StatusPill value={group.status === "active" ? "active" : "offline"} />
                          </td>
                          <td>
                            <div className="flex items-center gap-2">
                              <TableActionButton
                                onClick={() => handleEditGroup(group)}
                                tone="primary"
                                title="Editar grupo"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </TableActionButton>
                              <TableActionButton
                                onClick={() => handleDeleteGroup(group)}
                                tone="danger"
                                title="Apagar grupo"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </TableActionButton>
                            </div>
                          </td>
                        </tr>
                        {isExpanded ? (
                          <tr className="border-b border-[var(--line)] bg-[var(--surface)]">
                            <td colSpan={8} className="px-6 py-4">
                              <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
                                <div>
                                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                                    Utilizadores do grupo
                                  </p>
                                  {members.length === 0 ? (
                                    <p className="mt-2 text-sm text-[var(--muted)]">
                                      Sem utilizadores atribuídos.
                                    </p>
                                  ) : (
                                    <div className="mt-2 space-y-2">
                                      {members.map((member) => (
                                        <div
                                          key={`${member.userId}-${member.groupId}`}
                                          className="flex flex-col gap-2 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                                        >
                                          <div>
                                            <p className="font-semibold">
                                              {member.user?.name ?? `Utilizador #${member.userId}`}
                                            </p>
                                            <p className="text-xs text-[var(--muted)]">
                                              {member.user
                                                ? `${member.user.email} · ID #${member.userId} · ${member.user.role ?? "user"}`
                                                : "-"}
                                            </p>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <TableActionButton
                                              onClick={() => void handleRemoveMember(group.id, member.userId)}
                                              disabled={memberSubmitting}
                                              tone="danger"
                                              title="Remover do grupo"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </TableActionButton>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <div>
                                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                                    Adicionar utilizador
                                  </p>
                                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                                    <select
                                      value={memberForm.userId}
                                      onChange={(event) =>
                                        setMemberForm(group.id, {
                                          ...memberForm,
                                          userId: Number(event.target.value) || 0,
                                        })
                                      }
                                      disabled={memberSubmitting}
                                      className="rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm"
                                    >
                                      <option value={0}>Selecionar utilizador</option>
                                      {availableUsers.map((entry) => (
                                        <option key={entry.id} value={entry.id}>
                                          {entry.name} ({entry.email}) · {entry.role ?? "user"}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => void handleAddMember(group)}
                                      disabled={memberSubmitting || availableUsers.length === 0}
                                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                                    >
                                      <UserPlus className="h-4 w-4" />
                                      Adicionar
                                    </button>
                                  </div>
                                  {availableUsers.length === 0 ? (
                                    <p className="mt-2 text-xs text-[var(--muted)]">
                                      Todos os utilizadores já estão neste grupo.
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {editingGroupId ? (
            <div className="fixed inset-0 z-40">
              <div
                className="drawer-backdrop absolute inset-0 bg-black/30"
                onClick={() => {
                  setEditingGroupId(null);
                  setEditForm(emptyGroupForm);
                }}
                role="presentation"
              />
              <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-2xl border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
                <div className="flex h-full flex-col">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                      Editar grupo
                    </p>
                    <h3 className="mt-2 text-xl font-semibold">{editForm.name}</h3>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      Altere a rede, os detalhes e o intervalo reservado aos peers.
                    </p>
                  </div>
                  <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
                <div>
                  <FieldLabel
                    label="Rede"
                    help="Rede WireGuard à qual o grupo ficará associado. O grupo pertence também ao servidor dessa rede, e o intervalo de IPs definido abaixo tem de estar dentro do respetivo CIDR."
                  />
                  <select
                    value={editForm.networkId}
                    onChange={(e) =>
                      setEditForm({ ...editForm, networkId: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                    disabled={editSubmitting}
                  >
                    <option value={0}>Selecione uma rede</option>
                    {networks.map((network) => (
                      <option key={network.id} value={network.id}>
                        {getNetworkLabel(network)}
                      </option>
                    ))}
                  </select>
                </div>

                {editSelectedNetwork ? (
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Servidor</p>
                        <p className="font-semibold">
                          {editSelectedNetwork.server?.name ?? `Servidor #${editSelectedNetwork.serverId}`}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Rede</p>
                        <p className="font-semibold">{editSelectedNetwork.name}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">CIDR</p>
                        <p className="font-mono text-xs">{editSelectedNetwork.cidr}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">IP do servidor</p>
                        <p className="font-mono text-xs">{editSelectedNetwork.serverTunnelIp}</p>
                      </div>
                    </div>
                    {editIpValidation.firstUsable && editIpValidation.lastUsable ? (
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        IPs disponíveis da rede:{" "}
                        <span className="font-mono text-[var(--foreground)]">
                          {editIpValidation.firstUsable} - {editIpValidation.lastUsable}
                        </span>
                      </p>
                    ) : null}
                    {editIpValidation.usedRanges.length > 0 ? (
                      <div className="mt-2 text-xs text-[var(--muted)]">
                        <p className="font-semibold text-[var(--foreground)]">Ranges já atribuídos</p>
                        {editIpValidation.usedRanges.map((range) => (
                          <p key={range} className="font-mono">
                            {range}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <FieldLabel
                    label="Nome"
                    help="Máximo de 50 caracteres, sem espaços. São permitidas letras, números e apenas os caracteres especiais -, _ e ."
                  />
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    maxLength={50}
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                    disabled={editSubmitting}
                  />
                </div>

                <div>
                  <FieldLabel
                    label="Descrição (opcional)"
                    help="Texto livre com o máximo de 100 caracteres."
                  />
                  <textarea
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    maxLength={100}
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                    rows={3}
                    disabled={editSubmitting}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <FieldLabel
                      label="IP Inicial"
                      help="Primeiro endereço IPv4 que poderá ser atribuído aos peers deste grupo. Tem de ser um IP utilizável da rede selecionada, não pode ser o IP do servidor e não pode pertencer ao intervalo de outro grupo."
                    />
                    <input
                      type="text"
                      value={editForm.ipRangeStart}
                      onChange={(e) => setEditForm({ ...editForm, ipRangeStart: e.target.value })}
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        editIpValidation.error && editForm.ipRangeStart
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      disabled={editSubmitting}
                    />
                  </div>
                  <div>
                    <FieldLabel
                      label="IP Final"
                      help="Último endereço IPv4 que poderá ser atribuído aos peers deste grupo. Tem de ser igual ou posterior ao IP inicial, estar dentro da rede selecionada e não sobrepor intervalos de outros grupos."
                    />
                    <input
                      type="text"
                      value={editForm.ipRangeEnd}
                      onChange={(e) => setEditForm({ ...editForm, ipRangeEnd: e.target.value })}
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        editIpValidation.error && editForm.ipRangeEnd
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      disabled={editSubmitting}
                    />
                  </div>
                </div>

                {editIpValidation.error ? (
                  <p className="text-xs text-[var(--danger)]">{editIpValidation.error}</p>
                ) : editForm.ipRangeStart && editForm.ipRangeEnd && editSelectedNetwork ? (
                  <p className="text-xs text-emerald-600">
                    Range válido para a rede selecionada.
                  </p>
                ) : null}

                <div className="flex gap-2">
                  <button
                    onClick={handleUpdateGroup}
                    disabled={editSubmitting}
                    className="flex-1 rounded-lg bg-[var(--brand)] px-4 py-2 text-white font-medium disabled:opacity-50"
                  >
                    {editSubmitting ? "A guardar..." : "Guardar alterações"}
                  </button>
                  <button
                    onClick={() => {
                      setEditingGroupId(null);
                      setEditForm(emptyGroupForm);
                    }}
                    disabled={editSubmitting}
                    className="flex-1 rounded-lg border border-[var(--line)] px-4 py-2 font-medium"
                  >
                    Cancelar
                  </button>
                </div>
                  </div>
                </div>
              </aside>
            </div>
          ) : null}

          {/* Painel lateral para criar um grupo sem abandonar a listagem. */}
          {showCreateDrawer && (
            <div className="fixed inset-0 z-40">
              <div
                className="drawer-backdrop absolute inset-0 bg-black/30"
                onClick={() => setShowCreateDrawer(false)}
                role="presentation"
              />
              <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-2xl border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
                <div className="flex h-full flex-col">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                      Novo grupo
                    </p>
                    <h3 className="mt-2 text-xl font-semibold">Criar grupo WireGuard</h3>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      Escolha a rede e reserve o intervalo que será usado pelos peers.
                    </p>
                  </div>
                  <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
                <div>
                  <FieldLabel
                    label="Rede"
                    help="Rede WireGuard à qual o grupo ficará associado. O grupo pertence também ao servidor dessa rede, e o intervalo de IPs definido abaixo tem de estar dentro do respetivo CIDR."
                  />
                  <select
                    value={createForm.networkId}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, networkId: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                  >
                    <option value={0}>Selecione uma rede</option>
                    {networks.map((network) => (
                      <option key={network.id} value={network.id}>
                        {getNetworkLabel(network)}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedNetwork ? (
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Servidor</p>
                        <p className="font-semibold">
                          {selectedNetwork.server?.name ?? `Servidor #${selectedNetwork.serverId}`}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Rede</p>
                        <p className="font-semibold">{selectedNetwork.name}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">CIDR</p>
                        <p className="font-mono text-xs">{selectedNetwork.cidr}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">IP do servidor</p>
                        <p className="font-mono text-xs">{selectedNetwork.serverTunnelIp}</p>
                      </div>
                    </div>
                    {groupIpValidation.firstUsable && groupIpValidation.lastUsable ? (
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        IPs disponíveis da rede:{" "}
                        <span className="font-mono text-[var(--foreground)]">
                          {groupIpValidation.firstUsable} - {groupIpValidation.lastUsable}
                        </span>
                      </p>
                    ) : null}
                    {groupIpValidation.usedRanges.length > 0 ? (
                      <div className="mt-2 text-xs text-[var(--muted)]">
                        <p className="font-semibold text-[var(--foreground)]">Ranges já atribuídos</p>
                        {groupIpValidation.usedRanges.map((range) => (
                          <p key={range} className="font-mono">
                            {range}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <FieldLabel
                    label="Nome"
                    help="Máximo de 50 caracteres, sem espaços. São permitidas letras, números e apenas os caracteres especiais -, _ e ."
                  />
                  <input
                    type="text"
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    maxLength={50}
                    placeholder="Nome do grupo"
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                  />
                </div>

                <div>
                  <FieldLabel
                    label="Descrição (opcional)"
                    help="Texto livre com o máximo de 100 caracteres."
                  />
                  <textarea
                    value={createForm.description}
                    onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                    maxLength={100}
                    placeholder="Descrição do grupo"
                    className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                    rows={3}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <FieldLabel
                      label="IP Inicial"
                      help="Primeiro endereço IPv4 que poderá ser atribuído aos peers deste grupo. Tem de ser um IP utilizável da rede selecionada, não pode ser o IP do servidor e não pode pertencer ao intervalo de outro grupo."
                    />
                    <input
                      type="text"
                      value={createForm.ipRangeStart}
                      onChange={(e) => setCreateForm({ ...createForm, ipRangeStart: e.target.value })}
                      placeholder="10.10.1.10"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        groupIpValidation.error && createForm.ipRangeStart
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                    />
                  </div>
                  <div>
                    <FieldLabel
                      label="IP Final"
                      help="Último endereço IPv4 que poderá ser atribuído aos peers deste grupo. Tem de ser igual ou posterior ao IP inicial, estar dentro da rede selecionada e não sobrepor intervalos de outros grupos."
                    />
                    <input
                      type="text"
                      value={createForm.ipRangeEnd}
                      onChange={(e) => setCreateForm({ ...createForm, ipRangeEnd: e.target.value })}
                      placeholder="10.10.1.49"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        groupIpValidation.error && createForm.ipRangeEnd
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                    />
                  </div>
                </div>

                {groupIpValidation.error ? (
                  <p className="text-xs text-[var(--danger)]">{groupIpValidation.error}</p>
                ) : createForm.ipRangeStart && createForm.ipRangeEnd && selectedNetwork ? (
                  <p className="text-xs text-emerald-600">
                    Range válido para a rede selecionada.
                  </p>
                ) : null}

                <div className="flex gap-2">
                  <button
                    onClick={handleCreateGroup}
                    disabled={createSubmitting}
                    className="flex-1 rounded-lg bg-[var(--brand)] px-4 py-2 text-white font-medium disabled:opacity-50"
                  >
                    {createSubmitting ? "Criando..." : "Criar Grupo"}
                  </button>
                  <button
                    onClick={() => setShowCreateDrawer(false)}
                    className="flex-1 rounded-lg border border-[var(--line)] px-4 py-2 font-medium"
                  >
                    Cancelar
                  </button>
                </div>
                  </div>
                </div>
              </aside>
            </div>
          )}
        </div>
      </ConsoleShell>
    </ProtectedRoute>
  );
}

function SortableHeader({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  direction: SortDirection;
  onSort: (key: SortKey) => void;
}) {
  const active = activeKey === sortKey;

  return (
    <th>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1.5 text-left transition hover:text-[var(--foreground)]"
        title={`Ordenar por ${label.toLowerCase()}`}
      >
        {label}
        <ArrowUpDown className={`h-3.5 w-3.5 ${active ? "text-[var(--brand)]" : ""}`} />
        {active ? (
          <span className="sr-only">
            {direction === "asc" ? "ascendente" : "descendente"}
          </span>
        ) : null}
      </button>
    </th>
  );
}

function FieldLabel({ label, help }: { label: string; help: string }) {
  return (
    <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
      <span>{label}</span>
      <HelpTooltip help={help} label={`Ajuda sobre ${label}`} />
    </div>
  );
}
