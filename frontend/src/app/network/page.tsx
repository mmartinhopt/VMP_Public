"use client";

/**
 * Gestão das redes WireGuard e respetiva configuração estrutural.
 * Valida CIDR, chaves, DNS e permissões antes de criar ou alterar uma rede.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpDown, ChevronDown, ChevronRight, Plus, Trash2, RefreshCw, UserPlus, Download, Pencil, Power, PowerOff } from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { StatusPill } from "@/components/status-pill";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { HelpTooltip } from "@/components/help-tooltip";
import { TableActionButton } from "@/components/table-action-button";

type Network = {
  id: number;
  serverId: number;
  server?: Server;
  name: string;
  interfaceName: string;
  cidr: string;
  serverTunnelIp: string;
  listenPort: number;
  publicKey: string;
  dns?: string;
  mtu?: number;
  status: "active" | "disabled";
  createdAt: string;
  updatedAt: string;
  groups?: { id: number; name: string; peers?: { id: number }[] }[];
  userNetworkRoles?: UserNetworkRole[];
};

type Server = {
  id: number;
  name: string;
  endpointHost: string;
};

type User = {
  id: number;
  name: string;
  email: string;
  role: "admin" | "manager" | "user";
};

type UserNetworkRole = {
  userId: number;
  networkId: number;
  role: "manager";
  user?: User;
};

type NetworkForm = {
  serverId: number;
  name: string;
  interfaceName: string;
  cidr: string;
  serverTunnelIp: string;
  listenPort: number;
  publicKey: string;
  dns?: string;
  mtu?: number;
};

type CreateNetworkResponse = {
  network: Network;
  config: string;
  configFileName: string;
  privateKeyPlaceholderUsed?: boolean;
};

const emptyNetworkForm: NetworkForm = {
  serverId: 0,
  name: "",
  interfaceName: "",
  cidr: "",
  serverTunnelIp: "",
  listenPort: 51820,
  publicKey: "",
};

type CidrInfo = {
  networkValue: number;
  broadcastValue: number;
  networkAddress: string;
  broadcastAddress: string;
  firstUsable: string;
  lastUsable: string;
  usableCount: number;
  containsUsableIp: (ip: string) => boolean;
};

type SortKey = "id" | "name" | "server" | "cidr" | "groups" | "peers" | "status";
type SortDirection = "asc" | "desc";

function parseIpv4(ip: string): number | null {
  // Representa o IPv4 como número para validar rede, broadcast e sobreposições.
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

function getCidrInfo(cidr: string): { info: CidrInfo | null; error: string | null } {
  // Decompõe o CIDR e calcula os endereços estruturais usados nos formulários.
  if (!cidr.trim()) return { info: null, error: null };

  const [networkIp, prefixRaw] = cidr.trim().split("/");
  const prefix = Number(prefixRaw);
  const networkValue = parseIpv4(networkIp ?? "");

  if (
    networkValue === null ||
    !Number.isInteger(prefix) ||
    prefix < 0 ||
    prefix > 32
  ) {
    return { info: null, error: "Use o formato 10.10.0.0/24." };
  }

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (networkValue & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;

  if (networkValue !== network) {
    return {
      info: null,
      error: `O endereço da rede para /${prefix} deve ser ${ipv4FromNumber(network)}.`,
    };
  }

  const firstUsable = prefix >= 31 ? network : network + 1;
  const lastUsable = prefix >= 31 ? broadcast : broadcast - 1;
  const usableCount =
    prefix === 32 ? 1 : prefix === 31 ? 2 : Math.max(0, 2 ** (32 - prefix) - 2);

  return {
    info: {
      networkValue: network,
      broadcastValue: broadcast,
      networkAddress: ipv4FromNumber(network),
      broadcastAddress: ipv4FromNumber(broadcast),
      firstUsable: ipv4FromNumber(firstUsable),
      lastUsable: ipv4FromNumber(lastUsable),
      usableCount,
      containsUsableIp: (ip: string) => {
        const value = parseIpv4(ip);
        return value !== null && value >= firstUsable && value <= lastUsable;
      },
    },
    error: null,
  };
}

function networkToForm(network: Network): NetworkForm {
  // Converte uma entidade persistida no formato controlado pelo formulário de edição.
  return {
    serverId: network.serverId,
    name: network.name,
    interfaceName: network.interfaceName,
    cidr: network.cidr,
    serverTunnelIp: network.serverTunnelIp,
    listenPort: network.listenPort,
    publicKey: network.publicKey,
    dns: network.dns ?? undefined,
    mtu: network.mtu ?? undefined,
  };
}

function validateWireGuardPublicKey(value: string) {
  const trimmed = value.trim();

  if (!trimmed) return null;

  if (trimmed.length !== 44) {
    return "A chave pública WireGuard deve ter 44 caracteres.";
  }

  if (!trimmed.endsWith("=")) {
    return "A chave pública WireGuard deve terminar com =.";
  }

  if (!/^[A-Za-z0-9+/]{43}=$/.test(trimmed)) {
    return "A chave pública WireGuard deve estar em Base64 válido.";
  }

  return null;
}

function validateNetworkName(value: string) {
  if (!value) return null;

  if (value.length > 20) {
    return "O nome da rede pode ter no máximo 20 caracteres.";
  }

  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return "Use apenas letras, números, - e _, sem espaços.";
  }

  return null;
}

function validateDnsIps(value?: string) {
  const trimmed = value?.trim();

  if (!trimmed) return null;

  const entries = trimmed
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const invalid = entries.find((entry) => parseIpv4(entry) === null);

  return invalid
    ? `DNS inválido: ${invalid}. Use apenas endereços IPv4 separados por vírgulas.`
    : null;
}

function validateMtu(value?: number) {
  if (value === undefined) return null;

  if (!Number.isInteger(value) || value < 68 || value > 65535) {
    return "O MTU tem de ser um número inteiro entre 68 e 65535.";
  }

  return null;
}

export default function NetworkPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isManager = user?.role === "manager";
  const canEditNetwork = isAdmin || isManager;
  const canEditStructuralFields = isAdmin;
  const canManageNetworkStatus = isAdmin || user?.role === "manager";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [loading, setLoading] = useState(false);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [servers, setServers] = useState<Server[]>([]);
  const [managerUsers, setManagerUsers] = useState<User[]>([]);
  const [managerForms, setManagerForms] = useState<Record<number, number>>({});
  const [managerSubmittingNetworkId, setManagerSubmittingNetworkId] = useState<number | null>(null);
  const [statusSubmittingNetworkId, setStatusSubmittingNetworkId] = useState<number | null>(null);
  const [showCreateDrawer, setShowCreateDrawer] = useState(false);
  const [createForm, setCreateForm] = useState<NetworkForm>(emptyNetworkForm);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [editTarget, setEditTarget] = useState<Network | null>(null);
  const [editForm, setEditForm] = useState<NetworkForm>(emptyNetworkForm);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [createdProfile, setCreatedProfile] = useState<CreateNetworkResponse | null>(null);
  const [search, setSearch] = useState("");
  const [serverFilter, setServerFilter] = useState<number>(0);
  const [expandedNetworkId, setExpandedNetworkId] = useState<number | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("server");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const cidrValidation = useMemo(() => getCidrInfo(createForm.cidr), [createForm.cidr]);
  const nameValidation = useMemo(() => validateNetworkName(createForm.name), [createForm.name]);
  const serverIpValidation = useMemo(() => {
    if (!createForm.serverTunnelIp.trim()) return null;
    if (!cidrValidation.info) return null;
    if (cidrValidation.info.containsUsableIp(createForm.serverTunnelIp)) return null;

    return `O IP do servidor tem de estar entre ${cidrValidation.info.firstUsable} e ${cidrValidation.info.lastUsable}.`;
  }, [cidrValidation.info, createForm.serverTunnelIp]);
  const publicKeyValidation = useMemo(
    () => validateWireGuardPublicKey(createForm.publicKey),
    [createForm.publicKey],
  );
  const dnsValidation = useMemo(() => validateDnsIps(createForm.dns), [createForm.dns]);
  const mtuValidation = useMemo(() => validateMtu(createForm.mtu), [createForm.mtu]);
  const interfaceValidation = useMemo(() => {
    const interfaceName = createForm.interfaceName.trim();

    if (!interfaceName) return null;

    if (!/^wg(?:0|[1-9]\d{0,2})$/.test(interfaceName)) {
      return "Use wg seguido de um número entre 0 e 999, por exemplo wg0 ou wg25.";
    }

    if (
      createForm.serverId &&
      networks.some(
        (network) =>
          network.serverId === createForm.serverId &&
          network.interfaceName === interfaceName,
      )
    ) {
      return `A interface ${interfaceName} já existe neste servidor.`;
    }

    return null;
  }, [createForm.interfaceName, createForm.serverId, networks]);
  const listenPortValidation = useMemo(() => {
    if (!createForm.serverId || !createForm.listenPort) return null;

    if (createForm.listenPort < 1 || createForm.listenPort > 65535) {
      return "A porta tem de estar entre 1 e 65535.";
    }

    if (
      networks.some(
        (network) =>
          network.serverId === createForm.serverId &&
          network.listenPort === createForm.listenPort,
      )
    ) {
      return `A porta ${createForm.listenPort} já está em uso neste servidor.`;
    }

    return null;
  }, [createForm.listenPort, createForm.serverId, networks]);
  const cidrOverlapValidation = useMemo(() => {
    if (!createForm.serverId || !cidrValidation.info) return null;

    const nextInfo = cidrValidation.info;
    const overlappingNetwork = networks.find((network) => {
      if (network.serverId !== createForm.serverId) return false;

      const existingInfo = getCidrInfo(network.cidr).info;
      if (!existingInfo) return false;

      return (
        nextInfo.networkValue <= existingInfo.broadcastValue &&
        existingInfo.networkValue <= nextInfo.broadcastValue
      );
    });

    return overlappingNetwork
      ? `A rede ${createForm.cidr} sobrepõe-se à rede ${overlappingNetwork.cidr} neste servidor.`
      : null;
  }, [cidrValidation.info, createForm.cidr, createForm.serverId, networks]);
  const editCidrValidation = useMemo(() => getCidrInfo(editForm.cidr), [editForm.cidr]);
  const editNameValidation = useMemo(() => validateNetworkName(editForm.name), [editForm.name]);
  const editServerIpValidation = useMemo(() => {
    if (!editForm.serverTunnelIp.trim()) return null;
    if (!editCidrValidation.info) return null;
    if (editCidrValidation.info.containsUsableIp(editForm.serverTunnelIp)) return null;

    return `O IP do servidor tem de estar entre ${editCidrValidation.info.firstUsable} e ${editCidrValidation.info.lastUsable}.`;
  }, [editCidrValidation.info, editForm.serverTunnelIp]);
  const editPublicKeyValidation = useMemo(
    () => validateWireGuardPublicKey(editForm.publicKey),
    [editForm.publicKey],
  );
  const editDnsValidation = useMemo(() => validateDnsIps(editForm.dns), [editForm.dns]);
  const editMtuValidation = useMemo(() => validateMtu(editForm.mtu), [editForm.mtu]);
  const editInterfaceValidation = useMemo(() => {
    const interfaceName = editForm.interfaceName.trim();

    if (!interfaceName) return null;

    if (!/^wg(?:0|[1-9]\d{0,2})$/.test(interfaceName)) {
      return "Use wg seguido de um número entre 0 e 999, por exemplo wg0 ou wg25.";
    }

    if (
      editTarget &&
      editForm.serverId &&
      networks.some(
        (network) =>
          network.id !== editTarget.id &&
          network.serverId === editForm.serverId &&
          network.interfaceName === interfaceName,
      )
    ) {
      return `A interface ${interfaceName} já existe neste servidor.`;
    }

    return null;
  }, [editForm.interfaceName, editForm.serverId, editTarget, networks]);
  const editListenPortValidation = useMemo(() => {
    if (!editTarget || !editForm.serverId || !editForm.listenPort) return null;

    if (editForm.listenPort < 1 || editForm.listenPort > 65535) {
      return "A porta tem de estar entre 1 e 65535.";
    }

    if (
      networks.some(
        (network) =>
          network.id !== editTarget.id &&
          network.serverId === editForm.serverId &&
          network.listenPort === editForm.listenPort,
      )
    ) {
      return `A porta ${editForm.listenPort} já está em uso neste servidor.`;
    }

    return null;
  }, [editForm.listenPort, editForm.serverId, editTarget, networks]);
  const editCidrOverlapValidation = useMemo(() => {
    if (!editTarget || !editForm.serverId || !editCidrValidation.info) return null;

    const nextInfo = editCidrValidation.info;
    const overlappingNetwork = networks.find((network) => {
      if (network.id === editTarget.id || network.serverId !== editForm.serverId) return false;

      const existingInfo = getCidrInfo(network.cidr).info;
      if (!existingInfo) return false;

      return (
        nextInfo.networkValue <= existingInfo.broadcastValue &&
        existingInfo.networkValue <= nextInfo.broadcastValue
      );
    });

    return overlappingNetwork
      ? `A rede ${editForm.cidr} sobrepõe-se à rede ${overlappingNetwork.cidr} neste servidor.`
      : null;
  }, [editCidrValidation.info, editForm.cidr, editForm.serverId, editTarget, networks]);
  const createHasValidationErrors = Boolean(
    nameValidation ||
      cidrValidation.error ||
      cidrOverlapValidation ||
      serverIpValidation ||
      interfaceValidation ||
      listenPortValidation ||
      publicKeyValidation ||
      dnsValidation ||
      mtuValidation,
  );
  const editHasValidationErrors = Boolean(
    editNameValidation ||
      editCidrValidation.error ||
      editCidrOverlapValidation ||
      editServerIpValidation ||
      editInterfaceValidation ||
      editListenPortValidation ||
      editPublicKeyValidation ||
      editDnsValidation ||
      editMtuValidation,
  );

  const loadNetworks = useCallback(async () => {
    setLoading(true);
    const result = await protectedFetch<Network[]>("/networks");
    if (result.error) {
      show(result.error, "error");
    } else {
      setNetworks(result.data ?? []);
    }
    setLoading(false);
  }, [protectedFetch, show]);

  const loadServers = useCallback(async () => {
    if (!isAdmin) {
      setServers([]);
      return;
    }

    const result = await protectedFetch<Server[]>("/servers");
    if (result.error) {
      show(result.error, "error");
    } else {
      setServers(result.data ?? []);
    }
  }, [isAdmin, protectedFetch, show]);

  const loadManagers = useCallback(async () => {
    // Apenas administradores necessitam da lista usada para atribuir gestores.
    if (!isAdmin) {
      setManagerUsers([]);
      return;
    }

    const result = await protectedFetch<User[]>("/users?roles=manager");
    if (result.error) {
      show(result.error, "error");
    } else {
      setManagerUsers(result.data ?? []);
    }
  }, [isAdmin, protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadNetworks();
      void loadServers();
      void loadManagers();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadManagers, loadNetworks, loadServers]);

  const handleCreateNetwork = async () => {
    // A criação só avança quando configuração, servidor e endereçamento são coerentes.
    if (
      !createForm.serverId ||
      !createForm.name ||
      !createForm.interfaceName ||
      !createForm.cidr ||
      !createForm.serverTunnelIp
    ) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    if (nameValidation) {
      show(nameValidation, "error");
      return;
    }

    if (cidrValidation.error) {
      show(cidrValidation.error, "error");
      return;
    }

    if (!cidrValidation.info) {
      show("Introduza uma rede CIDR válida", "error");
      return;
    }

    if (cidrOverlapValidation) {
      show(cidrOverlapValidation, "error");
      return;
    }

    if (serverIpValidation) {
      show(serverIpValidation, "error");
      return;
    }

    if (interfaceValidation) {
      show(interfaceValidation, "error");
      return;
    }

    if (listenPortValidation) {
      show(listenPortValidation, "error");
      return;
    }

    if (publicKeyValidation) {
      show(publicKeyValidation, "error");
      return;
    }

    if (dnsValidation) {
      show(dnsValidation, "error");
      return;
    }

    if (mtuValidation) {
      show(mtuValidation, "error");
      return;
    }

    setCreateSubmitting(true);
    const result = await protectedFetch<CreateNetworkResponse>("/networks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...createForm,
        publicKey: createForm.publicKey.trim() || undefined,
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Rede criada; task de ativação enviada ao agent", "success");
      setCreatedProfile(result.data ?? null);
      setCreateForm(emptyNetworkForm);
      setShowCreateDrawer(false);
      await loadNetworks();
    }
    setCreateSubmitting(false);
  };

  const openEditDrawer = (network: Network) => {
    setEditTarget(network);
    setEditForm(networkToForm(network));
  };

  const handleUpdateNetwork = async () => {
    if (!editTarget) return;

    if (
      !editForm.name ||
      !editForm.interfaceName ||
      !editForm.cidr ||
      !editForm.serverTunnelIp
    ) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    if (editNameValidation) {
      show(editNameValidation, "error");
      return;
    }

    if (editCidrValidation.error) {
      show(editCidrValidation.error, "error");
      return;
    }

    if (!editCidrValidation.info) {
      show("Introduza uma rede CIDR válida", "error");
      return;
    }

    if (editCidrOverlapValidation) {
      show(editCidrOverlapValidation, "error");
      return;
    }

    if (editServerIpValidation) {
      show(editServerIpValidation, "error");
      return;
    }

    if (editInterfaceValidation) {
      show(editInterfaceValidation, "error");
      return;
    }

    if (editListenPortValidation) {
      show(editListenPortValidation, "error");
      return;
    }

    if (editPublicKeyValidation) {
      show(editPublicKeyValidation, "error");
      return;
    }

    if (editDnsValidation) {
      show(editDnsValidation, "error");
      return;
    }

    if (editMtuValidation) {
      show(editMtuValidation, "error");
      return;
    }

    setEditSubmitting(true);
    const payload = isAdmin
      ? {
          name: editForm.name,
          interfaceName: editForm.interfaceName.trim(),
          cidr: editForm.cidr,
          serverTunnelIp: editForm.serverTunnelIp,
          listenPort: editForm.listenPort,
          publicKey: editForm.publicKey.trim(),
          dns: editForm.dns || undefined,
          mtu: editForm.mtu,
        }
      : {
          name: editForm.name,
          dns: editForm.dns || undefined,
          mtu: editForm.mtu,
        };

    const result = await protectedFetch<Network>(`/networks/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Rede atualizada com sucesso", "success");
      setEditTarget(null);
      await loadNetworks();
    }

    setEditSubmitting(false);
  };

  const downloadConfig = () => {
    if (!createdProfile) return;

    const blob = new Blob([createdProfile.config], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = createdProfile.configFileName;
    anchor.click();
    window.URL.revokeObjectURL(url);
  };

  const handleDeleteNetwork = async (network: Network) => {
    const groupCount = network.groups?.length ?? 0;
    const managerCount = getNetworkManagers(network).length;
    const message = [
      `Apagar a rede "${network.name}"?`,
      "",
      `O backend vai também apagar automaticamente ${groupCount} grupo(s), os utilizadores associados a esses grupos, os peers associados e ${managerCount} manager(s) associados a esta rede.`,
      "",
      "Esta ação não pode ser revertida.",
    ].join("\n");

    if (!confirm(message)) return;

    const result = await protectedFetch<{ message?: string }>(`/networks/${network.id}`, {
      method: "DELETE",
    });
    if (result.error) {
      show(result.error, "error");
    } else {
      show(result.data?.message ?? "Rede apagada com sucesso", "success");
      await loadNetworks();
    }
  };

  const handleToggleNetworkStatus = async (network: Network) => {
    // Ativar e desativar usam endpoints distintos para tornar a intenção explícita.
    if (!isAdmin && network.status !== "active") {
      show("Managers apenas podem desativar redes. A ativação fica reservada a administradores.", "error");
      return;
    }

    const nextAction = network.status === "active" ? "disable" : "enable";
    const message =
      network.status === "active"
        ? "Desativar esta rede no servidor?"
        : "Ativar esta rede no servidor?";

    if (!confirm(message)) return;

    setStatusSubmittingNetworkId(network.id);
    const result = await protectedFetch<Network>(`/networks/${network.id}/${nextAction}`, {
      method: "PATCH",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show(
        network.status === "active"
          ? "Task para desativar rede criada"
          : "Task para ativar rede criada",
        "success",
      );
      await loadNetworks();
    }

    setStatusSubmittingNetworkId(null);
  };

  const getNetworkManagers = (network: Network) =>
    (network.userNetworkRoles ?? []).filter((assignment) => assignment.role === "manager");

  const getAvailableManagers = (network: Network) => {
    const assignedUserIds = new Set(getNetworkManagers(network).map((assignment) => assignment.userId));
    return managerUsers.filter((manager) => !assignedUserIds.has(manager.id));
  };

  const getManagerFormValue = (networkId: number) => managerForms[networkId] ?? 0;

  const setManagerFormValue = (networkId: number, userId: number) => {
    setManagerForms((current) => ({
      ...current,
      [networkId]: userId,
    }));
  };

  const handleAssignManager = async (network: Network) => {
    const userId = getManagerFormValue(network.id);

    if (!userId) {
      show("Selecione um manager", "error");
      return;
    }

    setManagerSubmittingNetworkId(network.id);
    const result = await protectedFetch<UserNetworkRole>("/user-network-roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId,
        networkId: network.id,
        role: "manager",
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Manager adicionado à rede", "success");
      setManagerFormValue(network.id, 0);
      await loadNetworks();
    }

    setManagerSubmittingNetworkId(null);
  };

  const handleRemoveManager = async (networkId: number, userId: number) => {
    setManagerSubmittingNetworkId(networkId);
    const result = await protectedFetch(`/user-network-roles/${userId}/${networkId}`, {
      method: "DELETE",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Manager removido da rede", "success");
      await loadNetworks();
    }

    setManagerSubmittingNetworkId(null);
  };

  const getServerName = (network: Network) => {
    return network.server?.name ?? servers.find((s) => s.id === network.serverId)?.name ?? "-";
  };

  const getPeerCount = (network: Network) =>
    (network.groups ?? []).reduce((total, group) => total + (group.peers?.length ?? 0), 0);

  const normalizedSearch = search.trim().toLowerCase();
  const sortMultiplier = sortDirection === "asc" ? 1 : -1;
  const filteredNetworks = networks
    .filter((network) => {
      const matchesSearch =
        !normalizedSearch ||
        network.name.toLowerCase().includes(normalizedSearch) ||
        network.interfaceName.toLowerCase().includes(normalizedSearch) ||
        network.cidr.includes(normalizedSearch) ||
        getServerName(network).toLowerCase().includes(normalizedSearch);
      const matchesServer = serverFilter === 0 || network.serverId === serverFilter;
      return matchesSearch && matchesServer;
    })
    .sort((a, b) => {
      const values: Record<SortKey, [string | number, string | number]> = {
        id: [a.id, b.id],
        name: [a.name, b.name],
        server: [getServerName(a), getServerName(b)],
        cidr: [a.cidr, b.cidr],
        groups: [a.groups?.length ?? 0, b.groups?.length ?? 0],
        peers: [getPeerCount(a), getPeerCount(b)],
        status: [a.status, b.status],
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

  if (!user) return null;

  return (
    <ProtectedRoute roles={["admin", "manager"]}>
      <ConsoleShell
        title="Redes WireGuard"
        subtitle="Configuração das interfaces WireGuard em cada servidor."
      >
        <div className="space-y-6">
          <section className="shadcn-card reveal-up overflow-hidden">
            <div className="shadcn-card-header flex flex-col gap-3">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Redes WireGuard</h2>
                  <p className="text-sm text-[var(--muted)]">
                    Clique numa rede para abrir os detalhes e gerir os managers.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={loadNetworks}
                    className="inline-flex items-center justify-center rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm font-semibold transition hover:bg-[var(--brand-soft)]"
                    title="Atualizar redes"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  {isAdmin ? (
                    <button
                      onClick={() => setShowCreateDrawer(true)}
                      className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)]"
                    >
                      <Plus className="h-4 w-4" />
                      Nova rede
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Pesquisar rede, interface, CIDR ou servidor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm placeholder-[var(--muted)]"
              />
              {isAdmin ? (
                <select
                  value={serverFilter}
                  onChange={(e) => setServerFilter(Number(e.target.value))}
                  className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
                >
                  <option value={0}>Todos os servidores</option>
                  {servers.map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            </div>
            <div className="shadcn-card-content overflow-x-auto">
              <table className="shadcn-table min-w-full text-sm">
                <thead className="text-left">
                  <tr>
                    <SortableHeader label="ID" sortKey="id" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Rede" sortKey="name" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Servidor" sortKey="server" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="CIDR" sortKey="cidr" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Grupos" sortKey="groups" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Peers" sortKey="peers" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <SortableHeader label="Estado" sortKey="status" activeKey={sortKey} direction={sortDirection} onSort={changeSort} />
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">A carregar...</td>
                    </tr>
                  ) : filteredNetworks.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">Nenhuma rede encontrada</td>
                    </tr>
                  ) : filteredNetworks.map((network) => {
                    const isExpanded = expandedNetworkId === network.id;
                    const assignedManagers = getNetworkManagers(network);
                    const availableManagers = getAvailableManagers(network);
                    const selectedManagerId = getManagerFormValue(network.id);
                    const isManagerSubmitting = managerSubmittingNetworkId === network.id;
                    const isStatusSubmitting = statusSubmittingNetworkId === network.id;

                    return (
                      <Fragment key={network.id}>
                        <tr className="border-t border-[var(--line)] bg-white transition hover:bg-[var(--brand-soft)]">
                          <td className="font-mono text-xs">#{network.id}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setExpandedNetworkId(isExpanded ? null : network.id)}
                              className="flex items-center gap-2 text-left"
                            >
                              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                              <span>
                                <span className="block font-semibold">{network.name}</span>
                                <span className="font-mono text-xs text-[var(--muted)]">{network.interfaceName}</span>
                              </span>
                            </button>
                          </td>
                          <td className="font-semibold">{getServerName(network)}</td>
                          <td className="font-mono text-xs">{network.cidr}</td>
                          <td className="font-mono text-xs">{network.groups?.length ?? 0}</td>
                          <td className="font-mono text-xs">{getPeerCount(network)}</td>
                          <td><StatusPill value={network.status === "active" ? "active" : "offline"} /></td>
                          <td>
                            <div className="flex items-center gap-2">
                              {canEditNetwork ? (
                                <TableActionButton onClick={() => openEditDrawer(network)} title="Editar rede" tone="primary">
                                  <Pencil className="h-3.5 w-3.5" />
                                </TableActionButton>
                              ) : null}
                              {canManageNetworkStatus && (isAdmin || network.status === "active") ? (
                                <TableActionButton
                                  onClick={() => void handleToggleNetworkStatus(network)}
                                  disabled={isStatusSubmitting}
                                  title={network.status === "active" ? "Desativar" : "Ativar"}
                                  tone={network.status === "active" ? "warning" : "success"}
                                >
                                  {network.status === "active" ? <PowerOff className="h-3.5 w-3.5" /> : <Power className="h-3.5 w-3.5" />}
                                </TableActionButton>
                              ) : null}
                              {isAdmin ? (
                                <TableActionButton onClick={() => handleDeleteNetwork(network)} title="Apagar rede" tone="danger">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </TableActionButton>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        {isExpanded ? (
                          <tr className="border-t border-[var(--line)] bg-[var(--surface)]">
                            <td colSpan={8} className="px-4 py-4">
                              <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <Detail label="IP do servidor" value={network.serverTunnelIp} mono />
                                  <Detail label="Porta" value={String(network.listenPort)} mono />
                                  <Detail label="DNS" value={network.dns || "-"} mono />
                                  <Detail label="MTU" value={network.mtu ? String(network.mtu) : "-"} mono />
                                  <div className="sm:col-span-2">
                                    <Detail label="Chave pública" value={network.publicKey} mono />
                                  </div>
                                </div>
                                {isAdmin ? (
                                  <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Managers da rede</p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      {assignedManagers.length === 0 ? (
                                        <span className="text-sm text-[var(--muted)]">Sem managers atribuídos.</span>
                                      ) : assignedManagers.map((assignment) => (
                                        <span key={`${assignment.userId}-${assignment.networkId}`} className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-3 py-1 text-xs">
                                          {assignment.user?.name ?? `Utilizador #${assignment.userId}`}
                                          <TableActionButton onClick={() => void handleRemoveManager(network.id, assignment.userId)} disabled={isManagerSubmitting} title="Remover manager" tone="danger">
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </TableActionButton>
                                        </span>
                                      ))}
                                    </div>
                                    <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                                      <select value={selectedManagerId} onChange={(event) => setManagerFormValue(network.id, Number(event.target.value) || 0)} disabled={isManagerSubmitting || availableManagers.length === 0} className="rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm">
                                        <option value={0}>Selecionar manager</option>
                                        {availableManagers.map((manager) => <option key={manager.id} value={manager.id}>{manager.name} ({manager.email})</option>)}
                                      </select>
                                      <button type="button" onClick={() => void handleAssignManager(network)} disabled={isManagerSubmitting || !selectedManagerId || availableManagers.length === 0} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                                        <UserPlus className="h-4 w-4" /> Adicionar
                                      </button>
                                    </div>
                                  </div>
                                ) : null}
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

          {/* Painel lateral para criar uma rede sem abandonar a listagem. */}
          {showCreateDrawer && isAdmin && (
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
                      Nova rede
                    </p>
                    <h3 className="mt-2 text-xl font-semibold">Criar rede WireGuard</h3>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      Configure a interface, o bloco CIDR e os detalhes da rede.
                    </p>
                  </div>

                  <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel
                      label="Servidor"
                      help="Servidor WireGuard onde a rede será criada. A interface, a porta e o CIDR têm de ser únicos dentro deste servidor."
                    />
                    <select
                      value={createForm.serverId}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, serverId: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2"
                    >
                      <option value={0}>Selecione um servidor</option>
                      {servers.map((server) => (
                        <option key={server.id} value={server.id}>
                          {server.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel
                      label="Nome"
                      help="Identificador legível da rede. Use até 20 caracteres, apenas letras, números, hífen (-) e underscore (_), sem espaços."
                    />
                    <input
                      type="text"
                      value={createForm.name}
                      onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                      placeholder="Rede_01"
                      maxLength={20}
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        nameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                    />
                    {nameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{nameValidation}</p>
                    ) : (
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Até 20 caracteres: letras, números, - e _.
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel
                      label="Interface"
                      help="Nome da interface WireGuard no servidor. Tem de começar por wg e terminar com um número entre 0 e 999, sem espaços ou caracteres especiais. Exemplos: wg0, wg12, wg999."
                    />
                    <input
                      type="text"
                      value={createForm.interfaceName}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, interfaceName: e.target.value })
                      }
                      placeholder="wg0"
                      maxLength={5}
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        interfaceValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                    />
                    {interfaceValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{interfaceValidation}</p>
                    ) : null}
                  </div>
                  <div>
                    <FieldLabel
                      label="CIDR"
                      help="Define o bloco de endereços IPv4 da rede e o seu tamanho. O valor antes de / é o endereço inicial da rede e o prefixo indica quantos bits identificam a rede. Exemplo: 10.10.1.0/24 disponibiliza normalmente os IPs 10.10.1.1 a 10.10.1.254."
                    />
                    <input
                      type="text"
                      value={createForm.cidr}
                      onChange={(e) => setCreateForm({ ...createForm, cidr: e.target.value })}
                      placeholder="10.10.1.0/24"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        cidrValidation.error || cidrOverlapValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                    />
                    {cidrValidation.error ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{cidrValidation.error}</p>
                    ) : cidrOverlapValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {cidrOverlapValidation}
                      </p>
                    ) : cidrValidation.info ? (
                      <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]">
                        <p>
                          IPs utilizáveis:{" "}
                          <span className="font-mono text-[var(--foreground)]">
                            {cidrValidation.info.firstUsable} - {cidrValidation.info.lastUsable}
                          </span>{" "}
                          ({cidrValidation.info.usableCount} IPs)
                        </p>
                        <p>
                          Rede completa:{" "}
                          <span className="font-mono text-[var(--foreground)]">
                            {cidrValidation.info.networkAddress} - {cidrValidation.info.broadcastAddress}
                          </span>
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel
                      label="IP do Servidor"
                      help="Endereço IPv4 que a interface WireGuard do servidor utilizará dentro do CIDR definido. Tem de ser um dos IPs utilizáveis dessa rede."
                    />
                    <input
                      type="text"
                      value={createForm.serverTunnelIp}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, serverTunnelIp: e.target.value })
                      }
                      placeholder="10.10.1.1"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        serverIpValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                    />
                    {serverIpValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{serverIpValidation}</p>
                    ) : createForm.serverTunnelIp && cidrValidation.info ? (
                      <p className="mt-1 text-xs text-emerald-600">
                        IP do servidor dentro da rede.
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <FieldLabel
                      label="Porta"
                      help="Porta UDP onde esta interface WireGuard ficará à escuta. Use um valor entre 1 e 65535 que não esteja associado a outra rede no mesmo servidor."
                    />
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={createForm.listenPort}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, listenPort: Number(e.target.value) })
                      }
                      placeholder="51820"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        listenPortValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                    />
                    {listenPortValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {listenPortValidation}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div>
                  <FieldLabel
                    label="Chave pública (opcional)"
                    help="Chave pública WireGuard em Base64, com 44 caracteres e terminada em =. Se ficar vazia, a plataforma gera automaticamente um novo par de chaves."
                  />
                  <input
                    type="text"
                    value={createForm.publicKey}
                    onChange={(e) => setCreateForm({ ...createForm, publicKey: e.target.value })}
                    placeholder="Cole a chave pública se já existir"
                    className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs ${
                      publicKeyValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                    }`}
                  />
                  {publicKeyValidation ? (
                    <p className="mt-1 text-xs text-[var(--danger)]">{publicKeyValidation}</p>
                  ) : (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Se deixar vazio, o sistema gera o par de chaves da rede automaticamente.
                    </p>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel
                      label="DNS (opcional)"
                      help="Um ou mais servidores DNS IPv4 enviados aos peers. Podem ser públicos ou internos; se usar vários, separe-os por vírgulas."
                    />
                    <input
                      type="text"
                      value={createForm.dns || ""}
                      onChange={(e) => setCreateForm({ ...createForm, dns: e.target.value })}
                      placeholder="8.8.8.8, 1.1.1.1"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        dnsValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                    />
                    {dnsValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{dnsValidation}</p>
                    ) : null}
                  </div>
                  <div>
                    <FieldLabel
                      label="MTU (opcional)"
                      help="Tamanho máximo dos pacotes na interface WireGuard. Use um número inteiro entre 68 e 65535. O valor 1420 é habitualmente adequado."
                    />
                    <input
                      type="number"
                      min={68}
                      max={65535}
                      value={createForm.mtu || ""}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, mtu: e.target.value ? Number(e.target.value) : undefined })
                      }
                      placeholder="1420"
                      className={`w-full rounded-lg border bg-white px-3 py-2 ${
                        mtuValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                    />
                    {mtuValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{mtuValidation}</p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={handleCreateNetwork}
                    disabled={createSubmitting || createHasValidationErrors}
                    className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {createSubmitting ? "Criando..." : "Criar Rede"}
                  </button>
                  <button
                    onClick={() => setShowCreateDrawer(false)}
                    disabled={createSubmitting}
                    className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
                </div>
              </aside>
            </div>
          )}

          {editTarget && canEditNetwork ? (
            <div className="fixed inset-0 z-40">
              <div
                className="drawer-backdrop absolute inset-0 bg-black/30"
                onClick={() => setEditTarget(null)}
                role="presentation"
              />
              <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-2xl border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
                <div className="flex h-full flex-col">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                      Editar rede
                    </p>
                    <h3 className="mt-2 text-xl font-semibold">{editTarget.name}</h3>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      Altere a interface, o bloco CIDR e os detalhes da rede.
                    </p>
                  </div>

                  <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <FieldLabel
                          label="Servidor"
                          help="Servidor WireGuard onde esta rede está configurada. Não pode ser alterado depois da criação."
                        />
                        <select
                          value={editForm.serverId}
                          disabled
                          className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--muted)]"
                        >
                          {!servers.some((server) => server.id === editForm.serverId) ? (
                            <option value={editForm.serverId}>
                              {editTarget.server?.name ?? `Servidor #${editForm.serverId}`}
                            </option>
                          ) : null}
                          {servers.map((server) => (
                            <option key={server.id} value={server.id}>
                              {server.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <FieldLabel
                          label="Nome"
                          help="Identificador legível da rede. Use até 20 caracteres, apenas letras, números, hífen (-) e underscore (_), sem espaços."
                        />
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                          placeholder="Rede_01"
                          maxLength={20}
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editNameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting || !canEditStructuralFields}
                        />
                        {editNameValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editNameValidation}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs text-[var(--muted)]">
                            Até 20 caracteres: letras, números, - e _.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <FieldLabel
                          label="Interface"
                          help="Nome da interface WireGuard no servidor. Tem de começar por wg e terminar com um número entre 0 e 999, sem espaços ou caracteres especiais. Exemplos: wg0, wg12, wg999."
                        />
                        <input
                          type="text"
                          value={editForm.interfaceName}
                          onChange={(e) =>
                            setEditForm({ ...editForm, interfaceName: e.target.value })
                          }
                          placeholder="wg0"
                          maxLength={5}
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editInterfaceValidation
                              ? "border-[var(--danger)]"
                              : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting || !canEditStructuralFields}
                        />
                        {editInterfaceValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editInterfaceValidation}
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <FieldLabel
                          label="CIDR"
                          help="Define o bloco de endereços IPv4 da rede e o seu tamanho. O valor antes de / é o endereço inicial da rede e o prefixo indica quantos bits identificam a rede. Exemplo: 10.10.1.0/24 disponibiliza normalmente os IPs 10.10.1.1 a 10.10.1.254."
                        />
                        <input
                          type="text"
                          value={editForm.cidr}
                          onChange={(e) => setEditForm({ ...editForm, cidr: e.target.value })}
                          placeholder="10.10.1.0/24"
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editCidrValidation.error || editCidrOverlapValidation
                              ? "border-[var(--danger)]"
                              : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting || !canEditStructuralFields}
                        />
                        {editCidrValidation.error ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editCidrValidation.error}
                          </p>
                        ) : editCidrOverlapValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editCidrOverlapValidation}
                          </p>
                        ) : editCidrValidation.info ? (
                          <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]">
                            <p>
                              IPs utilizáveis:{" "}
                              <span className="font-mono text-[var(--foreground)]">
                                {editCidrValidation.info.firstUsable} - {editCidrValidation.info.lastUsable}
                              </span>{" "}
                              ({editCidrValidation.info.usableCount} IPs)
                            </p>
                            <p>
                              Rede completa:{" "}
                              <span className="font-mono text-[var(--foreground)]">
                                {editCidrValidation.info.networkAddress} - {editCidrValidation.info.broadcastAddress}
                              </span>
                            </p>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <FieldLabel
                          label="IP do Servidor"
                          help="Endereço IPv4 utilizado pela interface WireGuard do servidor dentro do CIDR definido. Tem de ser um dos IPs utilizáveis dessa rede."
                        />
                        <input
                          type="text"
                          value={editForm.serverTunnelIp}
                          onChange={(e) =>
                            setEditForm({ ...editForm, serverTunnelIp: e.target.value })
                          }
                          placeholder="10.10.1.1"
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editServerIpValidation
                              ? "border-[var(--danger)]"
                              : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting || !canEditStructuralFields}
                        />
                        {editServerIpValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editServerIpValidation}
                          </p>
                        ) : editForm.serverTunnelIp && editCidrValidation.info ? (
                          <p className="mt-1 text-xs text-emerald-600">
                            IP do servidor dentro da rede.
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <FieldLabel
                          label="Porta"
                          help="Porta UDP onde esta interface WireGuard fica à escuta. Use um valor entre 1 e 65535 que não esteja associado a outra rede no mesmo servidor."
                        />
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={editForm.listenPort}
                          onChange={(e) =>
                            setEditForm({ ...editForm, listenPort: Number(e.target.value) })
                          }
                          placeholder="51820"
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editListenPortValidation
                              ? "border-[var(--danger)]"
                              : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting || !canEditStructuralFields}
                        />
                        {editListenPortValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editListenPortValidation}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div>
                      <FieldLabel
                        label="Chave pública"
                        help="Chave pública WireGuard em Base64, com 44 caracteres e terminada em =. Alterá-la exige que a chave correspondente seja atualizada onde for utilizada."
                      />
                      <input
                        type="text"
                        value={editForm.publicKey}
                        onChange={(e) => setEditForm({ ...editForm, publicKey: e.target.value })}
                        placeholder="Chave pública WireGuard"
                        className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs ${
                          editPublicKeyValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                        }`}
                        disabled={editSubmitting || !canEditStructuralFields}
                      />
                      {editPublicKeyValidation ? (
                        <p className="mt-1 text-xs text-[var(--danger)]">
                          {editPublicKeyValidation}
                        </p>
                      ) : null}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <FieldLabel
                          label="DNS (opcional)"
                          help="Um ou mais servidores DNS IPv4 enviados aos peers. Podem ser públicos ou internos; se usar vários, separe-os por vírgulas."
                        />
                        <input
                          type="text"
                          value={editForm.dns || ""}
                          onChange={(e) => setEditForm({ ...editForm, dns: e.target.value })}
                          placeholder="8.8.8.8, 1.1.1.1"
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editDnsValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting}
                        />
                        {editDnsValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editDnsValidation}
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <FieldLabel
                          label="MTU (opcional)"
                          help="Tamanho máximo dos pacotes na interface WireGuard. Use um número inteiro entre 68 e 65535. O valor 1420 é habitualmente adequado."
                        />
                        <input
                          type="number"
                          min={68}
                          max={65535}
                          value={editForm.mtu || ""}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              mtu: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                          placeholder="1420"
                          className={`w-full rounded-lg border bg-white px-3 py-2 ${
                            editMtuValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                          }`}
                          disabled={editSubmitting}
                        />
                        {editMtuValidation ? (
                          <p className="mt-1 text-xs text-[var(--danger)]">
                            {editMtuValidation}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleUpdateNetwork}
                        disabled={editSubmitting || editHasValidationErrors}
                        className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {editSubmitting ? "A guardar..." : "Guardar alterações"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditTarget(null)}
                        disabled={editSubmitting}
                        className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          ) : null}

          {createdProfile ? (
            <div className="fixed inset-0 z-50">
              <div className="drawer-backdrop absolute inset-0 bg-black/30" role="presentation" />
              <div className="absolute inset-0 flex items-center justify-center p-4">
                <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
                      Perfil da rede
                    </p>
                    <h3 className="mt-2 text-xl font-semibold">Ficheiro WireGuard pronto</h3>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      {createdProfile.privateKeyPlaceholderUsed
                        ? "Foi usada a chave pública introduzida. Substitua o placeholder da PrivateKey pela chave privada correspondente antes de aplicar no servidor."
                        : "A chave privada só aparece nesta configuração e não foi guardada na base de dados."}
                    </p>
                  </div>

                  <div className="mt-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      {createdProfile.configFileName}
                    </p>
                    <pre className="max-h-96 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                      <code>{createdProfile.config}</code>
                    </pre>
                  </div>

                  <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={downloadConfig}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white"
                    >
                      <Download className="h-4 w-4" />
                      Descarregar .conf
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatedProfile(null)}
                      className="flex-1 rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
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
  return (
    <th>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1.5 text-left transition hover:text-[var(--foreground)]"
        title={`Ordenar por ${label.toLowerCase()}`}
      >
        {label}
        <ArrowUpDown className={`h-3.5 w-3.5 ${activeKey === sortKey ? "text-[var(--brand)]" : ""}`} />
        {activeKey === sortKey ? (
          <span className="sr-only">{direction === "asc" ? "ascendente" : "descendente"}</span>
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

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</p>
      <p className={`mt-1 break-all text-sm ${mono ? "font-mono text-xs" : "font-semibold"}`}>{value}</p>
    </div>
  );
}
