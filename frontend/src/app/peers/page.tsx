"use client";

/**
 * Gestão dos peers WireGuard atribuídos a grupos e utilizadores.
 * Controla endereçamento, chaves, perfis de configuração e permissões por função.
 */
import Image from "next/image";
import { Download, Pencil, Plus, QrCode, RotateCw, Trash2, RefreshCw } from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useToast } from "@/components/toast";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { HelpTooltip } from "@/components/help-tooltip";
import { TableActionButton } from "@/components/table-action-button";

type Peer = {
  id: number;
  groupId: number;
  ownerUserId?: number | null;
  name: string;
  description?: string;
  peerIp: string;
  fullTunnel?: boolean;
  publicKey: string;
  status: "pending" | "active" | "disabled" | "revoked" | "failed";
  lastHandshakeAt?: string;
  rxBytes?: number;
  txBytes?: number;
  createdAt: string;
  ownerUser?: User | null;
};

type Group = {
  id: number;
  networkId: number;
  name: string;
  description?: string;
  ipRangeStart: string;
  ipRangeEnd: string;
  userGroups?: UserGroup[];
};

type Network = {
  id: number;
  name: string;
  cidr: string;
};

type PeerForm = {
  groupId: number;
  ownerUserId: number;
  name: string;
  description: string;
  peerIp: string;
  fullTunnel: boolean;
  publicKey: string;
};

const emptyForm: PeerForm = {
  groupId: 0,
  ownerUserId: 0,
  name: "",
  description: "",
  peerIp: "",
  fullTunnel: false,
  publicKey: "",
};

type User = {
  id: number;
  name: string;
  email: string;
};

type UserGroup = {
  userId: number;
  groupId: number;
  user?: User;
};

type CreatePeerResponse = {
  peer: Peer;
  config: string;
  qrCodeDataUrl: string;
  configFileName: string;
  privateKeyPlaceholderUsed?: boolean;
};

type PeerProfileResponse = CreatePeerResponse;

type DeletePeerResponse = {
  deleted: boolean;
  message?: string;
};

function parseIpv4(ip: string): number | null {
  // Converte IPv4 para número para validar pertença e disponibilidade no grupo.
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

function validateWireGuardPublicKey(value: string, required = false) {
  const trimmed = value.trim();

  if (!trimmed) {
    return required ? "A chave pública é obrigatória." : null;
  }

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

function validatePeerName(name: string) {
  if (!name.trim()) return "O nome do peer é obrigatório.";
  if (name.length > 20) return "O nome do peer pode ter no máximo 20 caracteres.";
  if (!/^[A-Za-z0-9_-]+$/.test(name)) {
    return "Use apenas letras, números, - e _, sem espaços.";
  }
  return null;
}

function validatePeerDescription(description: string) {
  if (description.length > 100) {
    return "A descrição pode ter no máximo 100 caracteres.";
  }
  return null;
}

export default function PeersPage() {
  const { user } = useAuth();
  const isUser = user?.role === "user";
  const canManageStructurally = user?.role === "admin" || user?.role === "manager";
  const { show } = useToast();
  const protectedFetch = useProtectedFetch();

  const [peers, setPeers] = useState<Peer[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<PeerForm>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [editingPeerId, setEditingPeerId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<PeerForm>(emptyForm);
  const [editStatus, setEditStatus] = useState<Peer["status"]>("active");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [keyRotatingPeerId, setKeyRotatingPeerId] = useState<number | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<number>(0);
  const [search, setSearch] = useState("");
  const [createdProfile, setCreatedProfile] = useState<CreatePeerResponse | null>(null);

  const selectedCreateGroup = groups.find((group) => group.id === createForm.groupId) ?? null;
  const selectedGroupMembers = selectedCreateGroup?.userGroups ?? [];
  const getUsedPeerIps = (groupId: number, ignoredPeerId?: number) => peers
    .filter((peer) => peer.groupId === groupId && peer.id !== ignoredPeerId)
    .map((peer) => peer.peerIp);
  const usedPeerIps = getUsedPeerIps(createForm.groupId);
  const getAvailablePeerIpCount = (groupId: number, ignoredPeerId?: number) => {
    // Na edição, ignora o próprio peer para não contar o seu IP como ocupado.
    const group = groups.find((entry) => entry.id === groupId);
    if (!group) return 0;

    const start = parseIpv4(group.ipRangeStart);
    const end = parseIpv4(group.ipRangeEnd);
    if (start === null || end === null) return 0;

    const used = new Set(
      getUsedPeerIps(groupId, ignoredPeerId)
        .map(parseIpv4)
        .filter(
          (value): value is number =>
            value !== null && value >= start && value <= end,
        ),
    );
    return Math.max(0, end - start + 1 - used.size);
  };
  const getPeerIpValidation = (form: PeerForm, ignoredPeerId?: number) => {
    // Garante que o endereço pertence ao intervalo do grupo e ainda não está atribuído.
    const group = groups.find((entry) => entry.id === form.groupId) ?? null;
    if (!group || !form.peerIp.trim()) return null;

    const peerIp = parseIpv4(form.peerIp);
    const start = parseIpv4(group.ipRangeStart);
    const end = parseIpv4(group.ipRangeEnd);

    if (peerIp === null || start === null || end === null) {
      return "IP do peer inválido.";
    }

    if (peerIp < start || peerIp > end) {
      return `IP deve estar entre ${group.ipRangeStart} e ${group.ipRangeEnd}.`;
    }

    if (getUsedPeerIps(form.groupId, ignoredPeerId).includes(form.peerIp.trim())) {
      return "Este IP já está atribuído a outro peer neste grupo.";
    }

    return null;
  };
  const peerIpValidation = getPeerIpValidation(createForm);
  const editPeerIpValidation = getPeerIpValidation(editForm, editingPeerId ?? undefined);
  const createNameValidation = validatePeerName(createForm.name);
  const editNameValidation = validatePeerName(editForm.name);
  const createDescriptionValidation = validatePeerDescription(createForm.description);
  const editDescriptionValidation = validatePeerDescription(editForm.description);
  const createTextValidation = createNameValidation || createDescriptionValidation;
  const editTextValidation = editNameValidation || editDescriptionValidation;
  const createAvailableIpCount = getAvailablePeerIpCount(createForm.groupId);
  const editAvailableIpCount = getAvailablePeerIpCount(
    editForm.groupId,
    editingPeerId ?? undefined,
  );
  const createGroupHasNoAvailableIps = Boolean(
    createForm.groupId && createAvailableIpCount === 0,
  );
  const editGroupHasNoAvailableIps = Boolean(
    editForm.groupId && editAvailableIpCount === 0,
  );
  const getPublicKeyValidation = (
    form: PeerForm,
    required = false,
    ignoredPeerId?: number,
  ) => {
    const formatError = validateWireGuardPublicKey(form.publicKey, required);
    if (formatError) return formatError;

    const trimmedPublicKey = form.publicKey.trim();
    if (!trimmedPublicKey) return null;

    const existingPeer = peers.find(
      (peer) => peer.publicKey === trimmedPublicKey && peer.id !== ignoredPeerId,
    );

    if (existingPeer) {
      return "Esta chave pública já está associada a outro peer.";
    }

    return null;
  };
  const publicKeyValidation = getPublicKeyValidation(createForm);
  const editPublicKeyValidation = getPublicKeyValidation(
    editForm,
    true,
    editingPeerId ?? undefined,
  );
  const selectedEditGroup = groups.find((group) => group.id === editForm.groupId) ?? null;
  const selectedEditGroupMembers = selectedEditGroup?.userGroups ?? [];

  const loadPeers = useCallback(async () => {
    setLoading(true);
    const result = await protectedFetch<Peer[]>("/peers");
    if (result.error) {
      show(result.error, "error");
    } else {
      setPeers(result.data ?? []);
    }
    setLoading(false);
  }, [protectedFetch, show]);

  const loadGroups = useCallback(async () => {
    const result = await protectedFetch<Group[]>("/groups");
    if (result.error) {
      show(result.error, "error");
    } else {
      setGroups(result.data ?? []);
    }
  }, [protectedFetch, show]);

  const loadNetworks = useCallback(async () => {
    const result = await protectedFetch<Network[]>("/networks");
    if (result.error) {
      show(result.error, "error");
    } else {
      setNetworks(result.data ?? []);
    }
  }, [protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadPeers();
      void loadGroups();
      void loadNetworks();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadPeers, loadGroups, loadNetworks]);

  const suggestNextPeerIp = (groupId: number) => {
    const group = groups.find((entry) => entry.id === groupId);
    if (!group) return "";

    const start = parseIpv4(group.ipRangeStart);
    const end = parseIpv4(group.ipRangeEnd);
    if (start === null || end === null) return "";

    const used = new Set(
      peers
        .filter((peer) => peer.groupId === groupId)
        .map((peer) => parseIpv4(peer.peerIp))
        .filter((value): value is number => value !== null),
    );

    for (let candidate = start; candidate <= end; candidate += 1) {
      if (!used.has(candidate)) return ipv4FromNumber(candidate);
    }

    return "";
  };

  const handleCreatePeer = async (e: React.FormEvent) => {
    // A resposta inclui configuração e QR code, apresentados após a criação.
    e.preventDefault();

    if (
      !createForm.groupId ||
      (!isUser && !createForm.ownerUserId) ||
      !createForm.name.trim() ||
      !createForm.peerIp.trim()
    ) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    if (peerIpValidation) {
      show(peerIpValidation, "error");
      return;
    }

    if (createGroupHasNoAvailableIps) {
      show("Grupo sem IPs disponíveis", "error");
      return;
    }

    if (createTextValidation) {
      show(createTextValidation, "error");
      return;
    }

    if (publicKeyValidation) {
      show(publicKeyValidation, "error");
      return;
    }

    setSubmitting(true);
    const result = await protectedFetch<CreatePeerResponse>("/peers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId: createForm.groupId,
        ownerUserId: isUser ? user?.id : createForm.ownerUserId,
        name: createForm.name.trim(),
        description: createForm.description.trim() || undefined,
        peerIp: createForm.peerIp.trim(),
        fullTunnel: createForm.fullTunnel,
        publicKey: createForm.publicKey.trim() || undefined,
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Peer criado com sucesso", "success");
      setCreatedProfile(result.data ?? null);
      setCreateForm(emptyForm);
      setShowCreate(false);
      await loadPeers();
    }

    setSubmitting(false);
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

  const handleDeletePeer = async (peerId: number) => {
    if (!window.confirm("Remover este peer?")) return;

    const result = await protectedFetch<DeletePeerResponse>(`/peers/${peerId}`, {
      method: "DELETE",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show(result.data?.message ?? "Peer removido", "success");
      await loadPeers();
    }
  };

  const handleEditPeer = (peer: Peer) => {
    setEditingPeerId(peer.id);
    setEditForm({
      groupId: Number(peer.groupId) || 0,
      ownerUserId: Number(peer.ownerUserId) || 0,
      name: peer.name,
      description: peer.description ?? "",
      peerIp: peer.peerIp,
      fullTunnel: peer.fullTunnel ?? false,
      publicKey: peer.publicKey,
    });
    setEditStatus(peer.status);
    setShowCreate(false);
  };

  const handleUpdatePeer = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!editingPeerId) return;

    if (
      !editForm.groupId ||
      (!isUser && !editForm.ownerUserId) ||
      !editForm.name.trim() ||
      !editForm.peerIp.trim()
    ) {
      show("Preencha todos os campos obrigatórios", "error");
      return;
    }

    if (editPeerIpValidation) {
      show(editPeerIpValidation, "error");
      return;
    }

    if (editGroupHasNoAvailableIps) {
      show("Grupo sem IPs disponíveis", "error");
      return;
    }

    if (editTextValidation) {
      show(editTextValidation, "error");
      return;
    }

    if (editPublicKeyValidation) {
      show(editPublicKeyValidation, "error");
      return;
    }

    setEditSubmitting(true);
    const result = await protectedFetch<Peer>(`/peers/${editingPeerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editForm.name.trim(),
        description: editForm.description.trim() || undefined,
        fullTunnel: editForm.fullTunnel,
        ...(canManageStructurally
          ? {
              groupId: Number(editForm.groupId),
              ownerUserId: Number(editForm.ownerUserId),
              peerIp: editForm.peerIp.trim(),
              publicKey: editForm.publicKey.trim(),
              status: editStatus,
            }
          : {}),
      }),
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Peer atualizado com sucesso", "success");
      setEditingPeerId(null);
      setEditForm(emptyForm);
      await loadPeers();
    }

    setEditSubmitting(false);
  };

  const handleRotateKeys = async (peerId: number) => {
    // A rotação invalida as chaves anteriores e devolve um novo perfil de ligação.
    setKeyRotatingPeerId(peerId);
    const result = await protectedFetch<PeerProfileResponse>(`/peers/${peerId}/rotate-keys`, {
      method: "POST",
    });

    if (result.error) {
      show(result.error, "error");
    } else {
      show("Novas chaves geradas", "success");
      setCreatedProfile(result.data ?? null);
      await loadPeers();
    }

    setKeyRotatingPeerId(null);
  };

  const filteredPeers =
    selectedGroupId && selectedGroupId > 0
      ? peers.filter((p) => p.groupId === selectedGroupId)
      : search.trim()
      ? peers.filter((p) =>
          [p.name, p.peerIp, p.description].join(" ").toLowerCase().includes(search.toLowerCase())
        )
      : peers;

  const getGroupName = (groupId: number) => {
    return groups.find((g) => g.id === groupId)?.name ?? `Group #${groupId}`;
  };

  const getOwnerName = (peer: Peer) => {
    return peer.ownerUser?.name ?? (peer.ownerUserId ? `User #${peer.ownerUserId}` : "-");
  };

  const getNetworkName = (groupId: number) => {
    const group = groups.find((g) => g.id === groupId);
    if (!group) return "-";
    return networks.find((n) => n.id === group.networkId)?.name ?? `Network #${group.networkId}`;
  };

  return (
    <ProtectedRoute roles={["admin", "manager", "user"]}>
      <ConsoleShell
        title={isUser ? "Os meus peers" : "Peers"}
        subtitle={
          isUser
            ? "Consulta e gestão dos teus próprios peers WireGuard."
            : "Gestão dos peers WireGuard associados a cada grupo."
        }
      >
        <section className="shadcn-card reveal-up overflow-hidden">
          <div className="shadcn-card-header flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Peers WireGuard</h2>
              <p className="text-sm text-[var(--muted)]">
                {isUser
                  ? "Podes alterar, remover ou regenerar chaves dos peers que já te foram atribuídos."
                  : "Crie e mantenha os peers associados aos grupos."}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              {!isUser ? (
                <button
                  onClick={() => setShowCreate(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-strong)]"
                >
                  <Plus className="h-4 w-4" />
                  Novo peer
                </button>
              ) : null}
              <button
                onClick={loadPeers}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filtros aplicados localmente à lista de peers já autorizada pelo backend. */}
          <div className="shadcn-card-header border-t border-[var(--line)] flex flex-col gap-3 sm:flex-row sm:items-center">
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(Number(e.target.value) || 0)}
              className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value={0}>Todos os grupos</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-sm flex-1">
              <input
                className="w-full border-0 bg-transparent outline-none placeholder:text-[var(--muted)]"
                placeholder="Pesquisar por nome ou IP"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>

          {/* Tabela principal com ações adequadas às permissões do utilizador. */}
          <div className="shadcn-card-content overflow-x-auto">
            <table className="shadcn-table min-w-full text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3">Grupo</th>
                  <th className="px-4 py-3">Utilizador</th>
                  <th className="px-4 py-3">Rede</th>
                  <th className="px-4 py-3">Status</th>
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
                ) : filteredPeers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">
                      Nenhum peer encontrado
                    </td>
                  </tr>
                ) : (
                  filteredPeers.map((peer) => (
                    <tr key={peer.id} className="border-t border-[var(--line)] bg-white hover:bg-[var(--surface)]">
                      <td className="px-4 py-3 font-mono text-xs">#{peer.id}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{peer.name}</p>
                        {peer.description && (
                          <p className="text-xs text-[var(--muted)]">{peer.description}</p>
                        )}
                        {peer.fullTunnel ? (
                          <span className="mt-1 inline-flex rounded-full border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--muted)]">
                            Exit Node
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{peer.peerIp}</td>
                      <td className="px-4 py-3">{getGroupName(peer.groupId)}</td>
                      <td className="px-4 py-3">{getOwnerName(peer)}</td>
                      <td className="px-4 py-3">{getNetworkName(peer.groupId)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold ${
                            peer.status === "active"
                              ? "bg-green-100 text-green-700"
                              : peer.status === "pending"
                              ? "bg-yellow-100 text-yellow-700"
                              : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {peer.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <TableActionButton
                            onClick={() => handleEditPeer(peer)}
                            tone="primary"
                            title="Editar peer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </TableActionButton>
                          <TableActionButton
                            onClick={() => void handleRotateKeys(peer.id)}
                            disabled={keyRotatingPeerId === peer.id}
                            tone="warning"
                            title="Gerar novas chaves"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </TableActionButton>
                          <TableActionButton
                            onClick={() => handleDeletePeer(peer.id)}
                            tone="danger"
                            title="Remover peer"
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

        {editingPeerId ? (
          <div className="fixed inset-0 z-40">
            <div
              className="drawer-backdrop absolute inset-0 bg-black/30"
              onClick={() => setEditingPeerId(null)}
              role="presentation"
            />
            <aside className="drawer-slide-in absolute right-0 top-0 h-full w-full max-w-md border-l border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
              <div className="flex h-full flex-col">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                    Editar peer
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Atualizar informações</h3>
                </div>

                <form onSubmit={handleUpdatePeer} className="mt-4 flex-1 space-y-4 overflow-y-auto">
                  <div>
                    <PeerFieldLabel
                      label="Grupo"
                      help="Grupo ao qual o peer ficará associado. O IP do peer tem de pertencer ao intervalo reservado deste grupo e ainda não pode estar atribuído a outro peer."
                    />
                    <select
                      value={editForm.groupId}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          groupId: Number(e.target.value) || 0,
                          ownerUserId: 0,
                          peerIp: suggestNextPeerIp(Number(e.target.value) || 0),
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={editSubmitting || !canManageStructurally}
                    >
                      <option value={0}>Selecionar grupo</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                          {getAvailablePeerIpCount(g.id, editingPeerId) === 0
                            ? " — sem IPs disponíveis"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedEditGroup ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]">
                      <p>
                        Range do grupo:{" "}
                        <span className="font-mono text-[var(--foreground)]">
                          {selectedEditGroup.ipRangeStart} - {selectedEditGroup.ipRangeEnd}
                        </span>
                      </p>
                      <p>
                        IPs em uso:{" "}
                        <span className="font-mono text-[var(--foreground)]">
                          {getUsedPeerIps(editForm.groupId, editingPeerId).length > 0
                            ? getUsedPeerIps(editForm.groupId, editingPeerId).join(", ")
                            : "nenhum"}
                        </span>
                      </p>
                      {editGroupHasNoAvailableIps ? (
                        <p className="mt-2 font-semibold text-[var(--danger)]">
                          Grupo sem IPs disponíveis
                        </p>
                      ) : (
                        <p className="mt-2">
                          IPs livres:{" "}
                          <span className="font-mono text-[var(--foreground)]">
                            {editAvailableIpCount}
                          </span>
                        </p>
                      )}
                    </div>
                  ) : null}

                  {!isUser ? (
                  <div>
                    <PeerFieldLabel
                      label="Utilizador"
                      help="Proprietário do peer. Apenas podem ser selecionados utilizadores que pertençam ao grupo escolhido."
                    />
                    <select
                      value={editForm.ownerUserId}
                      onChange={(e) =>
                        setEditForm({ ...editForm, ownerUserId: Number(e.target.value) || 0 })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={editSubmitting || !selectedEditGroup}
                    >
                      <option value={0}>Selecionar utilizador do grupo</option>
                      {selectedEditGroupMembers.map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.user?.name ?? `User #${member.userId}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  ) : null}

                  <div>
                    <PeerFieldLabel
                      label="Nome do peer"
                      help="Identificador do peer. Use até 20 caracteres, apenas letras, números, hífen (-) e underscore (_), sem espaços."
                    />
                    <input
                      type="text"
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      maxLength={20}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editNameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={editSubmitting}
                    />
                    {editNameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{editNameValidation}</p>
                    ) : null}
                  </div>

                  <label className="flex items-start gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={editForm.fullTunnel}
                      onChange={(e) =>
                        setEditForm({ ...editForm, fullTunnel: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4"
                      disabled={editSubmitting}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 font-semibold">
                        Full tunnel / Exit Node
                        <PeerHelp help="Quando ativo, todo o tráfego do dispositivo é encaminhado através desta VPN. Quando desativado, apenas o tráfego destinado à rede WireGuard utiliza o túnel." />
                      </span>
                    </span>
                  </label>

                  <div>
                    <PeerFieldLabel
                      label="IP do peer"
                      help="Endereço IPv4 atribuído ao peer. Tem de estar dentro do intervalo do grupo selecionado e não pode estar ocupado por outro peer."
                    />
                    <input
                      type="text"
                      value={editForm.peerIp}
                      onChange={(e) => setEditForm({ ...editForm, peerIp: e.target.value })}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editPeerIpValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={editSubmitting || !canManageStructurally}
                    />
                    {editPeerIpValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{editPeerIpValidation}</p>
                    ) : editForm.peerIp ? (
                      <p className="mt-1 text-xs text-emerald-600">IP disponível para este grupo.</p>
                    ) : null}
                  </div>

                  {canManageStructurally ? (
                  <div>
                    <PeerFieldLabel
                      label="Status"
                      help="Estado operacional do peer. Active permite utilização; disabled suspende-o; revoked indica revogação; pending e failed representam estados de processamento."
                    />
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as Peer["status"])}
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={editSubmitting}
                    >
                      <option value="active">active</option>
                      <option value="pending">pending</option>
                      <option value="disabled">disabled</option>
                      <option value="revoked">revoked</option>
                      <option value="failed">failed</option>
                    </select>
                  </div>
                  ) : null}

                  <div>
                    <PeerFieldLabel
                      label="Descrição (opcional)"
                      help="Texto livre para identificar a finalidade ou o dispositivo associado ao peer, com o máximo de 100 caracteres."
                    />
                    <textarea
                      value={editForm.description}
                      onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                      maxLength={100}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        editDescriptionValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      rows={2}
                      disabled={editSubmitting}
                    />
                    {editDescriptionValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {editDescriptionValidation}
                      </p>
                    ) : null}
                  </div>

                  {canManageStructurally ? (
                  <div>
                    <PeerFieldLabel
                      label="Chave pública"
                      help="Chave pública WireGuard do peer em Base64. Deve ter 44 caracteres, terminar com = e não pode estar associada a outro peer."
                    />
                    <textarea
                      value={editForm.publicKey}
                      onChange={(e) => setEditForm({ ...editForm, publicKey: e.target.value })}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[var(--brand)] ${
                        editPublicKeyValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      rows={3}
                      disabled={editSubmitting}
                    />
                    {editPublicKeyValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {editPublicKeyValidation}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        A chave pública WireGuard deve ter 44 caracteres e terminar com =.
                      </p>
                    )}
                  </div>
                  ) : null}

                  <div className="mt-6 flex flex-col gap-2">
                    <button
                      type="submit"
                      className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      disabled={
                        editSubmitting ||
                        Boolean(editPeerIpValidation) ||
                        editGroupHasNoAvailableIps ||
                        Boolean(editTextValidation) ||
                        Boolean(editPublicKeyValidation)
                      }
                    >
                      {editSubmitting ? "A guardar..." : "Guardar alterações"}
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
                      onClick={() => setEditingPeerId(null)}
                      disabled={editSubmitting}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </div>
            </aside>
          </div>
        ) : null}

        {/* Modal de criação e apresentação segura do perfil WireGuard gerado. */}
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
                    Novo peer
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Criar peer WireGuard</h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    Preencha os detalhes do novo peer.
                  </p>
                </div>

                <form onSubmit={handleCreatePeer} className="mt-4 flex-1 space-y-4 overflow-y-auto">
                  <div>
                    <PeerFieldLabel
                      label="Grupo"
                      help="Grupo ao qual o peer ficará associado. O sistema sugere automaticamente o primeiro IP livre dentro do intervalo reservado do grupo."
                    />
                    <select
                      value={createForm.groupId}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          groupId: Number(e.target.value) || 0,
                          ownerUserId: isUser ? user?.id ?? 0 : 0,
                          peerIp: suggestNextPeerIp(Number(e.target.value) || 0),
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting}
                    >
                      <option value={0}>Selecionar grupo</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                          {getAvailablePeerIpCount(g.id) === 0
                            ? " — sem IPs disponíveis"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedCreateGroup ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]">
                      <p>
                        Range do grupo:{" "}
                        <span className="font-mono text-[var(--foreground)]">
                          {selectedCreateGroup.ipRangeStart} - {selectedCreateGroup.ipRangeEnd}
                        </span>
                      </p>
                      <p>
                        IPs em uso:{" "}
                        <span className="font-mono text-[var(--foreground)]">
                          {usedPeerIps.length > 0 ? usedPeerIps.join(", ") : "nenhum"}
                        </span>
                      </p>
                      {createGroupHasNoAvailableIps ? (
                        <p className="mt-2 font-semibold text-[var(--danger)]">
                          Grupo sem IPs disponíveis
                        </p>
                      ) : (
                        <p className="mt-2">
                          IPs livres:{" "}
                          <span className="font-mono text-[var(--foreground)]">
                            {createAvailableIpCount}
                          </span>
                        </p>
                      )}
                    </div>
                  ) : null}

                  {!isUser ? (
                  <div>
                    <PeerFieldLabel
                      label="Utilizador"
                      help="Proprietário do peer. Apenas podem ser selecionados utilizadores que pertençam ao grupo escolhido."
                    />
                    <select
                      value={createForm.ownerUserId}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, ownerUserId: Number(e.target.value) || 0 })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                      disabled={submitting || !selectedCreateGroup}
                    >
                      <option value={0}>Selecionar utilizador do grupo</option>
                      {selectedGroupMembers.map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.user?.name ?? `User #${member.userId}`}
                        </option>
                      ))}
                    </select>
                    {selectedCreateGroup && selectedGroupMembers.length === 0 ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        Este grupo ainda não tem utilizadores.
                      </p>
                    ) : null}
                  </div>
                  ) : null}

                  <div>
                    <PeerFieldLabel
                      label="Nome do peer"
                      help="Identificador do peer. Use até 20 caracteres, apenas letras, números, hífen (-) e underscore (_), sem espaços."
                    />
                    <input
                      type="text"
                      placeholder="Nome do peer"
                      value={createForm.name}
                      onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                      maxLength={20}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createNameValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {createNameValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{createNameValidation}</p>
                    ) : null}
                  </div>

                  <label className="flex items-start gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={createForm.fullTunnel}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, fullTunnel: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4"
                      disabled={submitting}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 font-semibold">
                        Full tunnel / Exit Node
                        <PeerHelp help="Quando ativo, todo o tráfego do dispositivo é encaminhado através desta VPN. Quando desativado, apenas o tráfego destinado à rede WireGuard utiliza o túnel." />
                      </span>
                    </span>
                  </label>

                  <div>
                    <PeerFieldLabel
                      label="IP do peer"
                      help="Endereço IPv4 atribuído ao peer. Tem de estar dentro do intervalo do grupo selecionado e não pode estar ocupado por outro peer."
                    />
                    <input
                      type="text"
                      placeholder="Ex: 10.0.1.50"
                      value={createForm.peerIp}
                      onChange={(e) => setCreateForm({ ...createForm, peerIp: e.target.value })}
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        peerIpValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      disabled={submitting}
                    />
                    {peerIpValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">{peerIpValidation}</p>
                    ) : createForm.peerIp ? (
                      <p className="mt-1 text-xs text-emerald-600">IP disponível para este grupo.</p>
                    ) : null}
                  </div>

                  <div>
                    <PeerFieldLabel
                      label="Descrição (opcional)"
                      help="Texto livre para identificar a finalidade ou o dispositivo associado ao peer, com o máximo de 100 caracteres."
                    />
                    <textarea
                      placeholder="Descrição operacional"
                      value={createForm.description}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, description: e.target.value })
                      }
                      maxLength={100}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand)] ${
                        createDescriptionValidation
                          ? "border-[var(--danger)]"
                          : "border-[var(--line)]"
                      }`}
                      rows={2}
                      disabled={submitting}
                    />
                    {createDescriptionValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {createDescriptionValidation}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <PeerFieldLabel
                      label="Chave pública (opcional)"
                      help="Chave pública WireGuard do peer em Base64. Se ficar vazia, a plataforma gera automaticamente o par de chaves. Se preenchida, deve ter 44 caracteres, terminar com = e ser única."
                    />
                    <textarea
                      placeholder="Cole aqui a chave pública do peer, se já existir"
                      value={createForm.publicKey}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, publicKey: e.target.value })
                      }
                      className={`mt-2 w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[var(--brand)] ${
                        publicKeyValidation ? "border-[var(--danger)]" : "border-[var(--line)]"
                      }`}
                      rows={3}
                      disabled={submitting}
                    />
                    {publicKeyValidation ? (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {publicKeyValidation}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Se deixar vazio, o sistema gera o par de chaves automaticamente. Se preencher, deve ter 44 caracteres e terminar com =.
                      </p>
                    )}
                  </div>

                  <div className="mt-6 flex flex-col gap-2">
                    <button
                      type="submit"
                      className="w-full rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      disabled={
                        submitting ||
                        Boolean(peerIpValidation) ||
                        createGroupHasNoAvailableIps ||
                        Boolean(createTextValidation) ||
                        Boolean(publicKeyValidation)
                      }
                    >
                      {submitting ? "Criando..." : "Criar peer"}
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

        {createdProfile ? (
          <div className="fixed inset-0 z-50">
            <div className="drawer-backdrop absolute inset-0 bg-black/30" role="presentation" />
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--line)] bg-white p-6 shadow-[0_20px_50px_rgba(18,23,18,0.18)]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
                    Perfil criado
                  </p>
                  <h3 className="mt-2 text-xl font-semibold">Ficheiro WireGuard pronto</h3>
                  <p className="mt-2 text-sm text-[var(--muted)]">
                    {createdProfile.privateKeyPlaceholderUsed
                      ? "Foi usada a chave pública introduzida. Substitua o placeholder da PrivateKey pela chave privada correspondente antes de usar."
                      : "A chave privada só aparece nesta configuração e não foi guardada na base de dados."}
                  </p>
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-[220px_1fr]">
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                    <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      <QrCode className="h-4 w-4" />
                      QR Code
                    </p>
                    <Image
                      src={createdProfile.qrCodeDataUrl}
                      alt="QR code do perfil WireGuard"
                      width={196}
                      height={196}
                      unoptimized
                      className="w-full rounded-lg border border-[var(--line)] bg-white"
                    />
                  </div>

                  <div className="min-w-0">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      {createdProfile.configFileName}
                    </p>
                    <pre className="max-h-80 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
                      <code>{createdProfile.config}</code>
                    </pre>
                  </div>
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
      </ConsoleShell>
    </ProtectedRoute>
  );
}

function PeerFieldLabel({ label, help }: { label: string; help: string }) {
  return (
    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
      <span>{label}</span>
      <PeerHelp help={help} />
    </div>
  );
}

function PeerHelp({ help }: { help: string }) {
  return <HelpTooltip help={help} />;
}
