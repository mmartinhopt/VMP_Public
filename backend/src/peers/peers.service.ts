/**
 * Gere peers WireGuard, endereçamento, chaves e perfis de configuração.
 * Aplica permissões por grupo e sincroniza alterações através de tarefas do agent.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Not, Repository } from "typeorm";
import { generateKeyPairSync } from "crypto";
import QRCode from "qrcode";
import { Peer } from "./peer.entity";
import { Group } from "../groups/group.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { CreatePeerDto } from "./dto/create-peer.dto";
import { UpdatePeerDto } from "./dto/update-peer.dto";
import { PeerStatus } from "./peer.entity";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserNetworkRolesService } from "../user-network-roles/user-network-roles.service";
import { UserNetworkRoleType } from "../user-network-roles/user-network-role.entity";
import { UserRole } from "../users/user.entity";
import { EventLogsService } from "../event-logs/event-logs.service";
import { AgentTask, AgentTaskStatus, AgentTaskType } from "../agent/agent-task.entity";
import { AgentStatus, Server, ServerStatus } from "../servers/server.entity";
import { ServerPresenceService } from "../servers/server-presence.service";
import { NetworkStatus } from "../networks/network.entity";

@Injectable()
export class PeersService {
  private readonly manualPrivateKeyPlaceholder =
    "XXXXXXXX-CHAVEPRIVADAAQUI-XXXXXX";

  constructor(
    @InjectRepository(Peer)
    private peersRepository: Repository<Peer>,
    @InjectRepository(Group)
    private groupsRepository: Repository<Group>,
    @InjectRepository(UserGroup)
    private userGroupsRepository: Repository<UserGroup>,
    @InjectRepository(AgentTask)
    private agentTasksRepository: Repository<AgentTask>,
    @InjectRepository(Server)
    private serversRepository: Repository<Server>,
    private readonly userNetworkRolesService: UserNetworkRolesService,
    private readonly eventLogsService: EventLogsService,
    private readonly serverPresenceService: ServerPresenceService,
  ) {}

  private async assertCanManageGroup(actor: JwtPayload, groupId: number) {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    const group = await this.groupsRepository.findOne({
      where: { id: groupId },
    });

    if (!group) {
      throw new NotFoundException("Grupo não encontrado");
    }

    if (
      actor.role === UserRole.MANAGER &&
      (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, group.networkId))
    ) {
      return;
    }

    if (actor.role === UserRole.USER) {
      const membership = await this.userGroupsRepository.findOne({
        where: { groupId, userId: actor.sub },
      });

      if (membership) {
        return;
      }
    }

    throw new ForbiddenException("Sem permissao para gerir esta rede");
  }

  private async assertCanViewGroup(actor: JwtPayload, groupId: number) {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    const group = await this.groupsRepository.findOne({
      where: { id: groupId },
    });

    if (!group) {
      throw new NotFoundException("Grupo não encontrado");
    }

    if (
      actor.role === UserRole.MANAGER &&
      (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, group.networkId))
    ) {
      return;
    }

    throw new ForbiddenException("Sem permissao para consultar esta rede");
  }

  private async assertCanViewNetwork(actor: JwtPayload, networkId: number) {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    if (
      actor.role === UserRole.MANAGER &&
      (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, networkId))
    ) {
      return;
    }

    throw new ForbiddenException("Sem permissao para consultar esta rede");
  }

  private parseIpv4(ip: string): number | null {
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

  private generateWireGuardKeyPair() {
    const { privateKey, publicKey } = generateKeyPairSync("x25519");
    const privateKeyDer = privateKey.export({ format: "der", type: "pkcs8" });
    const publicKeyDer = publicKey.export({ format: "der", type: "spki" });

    return {
      privateKey: privateKeyDer.subarray(-32).toString("base64"),
      publicKey: publicKeyDer.subarray(-32).toString("base64"),
    };
  }

  private buildConfig(peer: Peer, privateKey: string, group: Group) {
    const network = group.network;
    const endpointHost = network.server?.endpointHost;
    const allowedIps = peer.fullTunnel ? "0.0.0.0/0" : network.cidr;

    if (!endpointHost) {
      throw new BadRequestException("Servidor da rede sem endpoint configurado");
    }

    const lines = [
      "[Interface]",
      `PrivateKey = ${privateKey}`,
      `Address = ${peer.peerIp}/32`,
    ];

    if (network.dns) {
      lines.push(`DNS = ${network.dns}`);
    }

    if (network.mtu) {
      lines.push(`MTU = ${network.mtu}`);
    }

    lines.push(
      "",
      "[Peer]",
      `PublicKey = ${network.publicKey}`,
      `AllowedIPs = ${allowedIps}`,
      `Endpoint = ${endpointHost}:${network.listenPort}`,
      "PersistentKeepalive = 25",
      "",
    );

    return lines.join("\n");
  }

  private async assertPublicKeyAvailable(publicKey: string, ignoredPeerId?: number) {
    const existingPublicKey = await this.peersRepository.findOne({
      where: {
        publicKey,
        ...(ignoredPeerId ? { id: Not(ignoredPeerId) } : {}),
      },
    });

    if (existingPublicKey) {
      throw new BadRequestException("Esta chave publica ja esta associada a outro peer");
    }
  }

  private async validatePeer(
    peerData: Pick<CreatePeerDto, "groupId" | "ownerUserId" | "peerIp">,
    ignoredPeerId?: number,
  ) {
    // Confirma que o proprietário pertence ao grupo e que o endereço está livre no intervalo.
    const group = await this.groupsRepository.findOne({
      where: { id: peerData.groupId },
      relations: ["network", "network.server"],
    });

    if (!group) {
      throw new NotFoundException("Grupo não encontrado");
    }

    const membership = await this.userGroupsRepository.findOne({
      where: {
        groupId: peerData.groupId,
        userId: peerData.ownerUserId,
      },
    });

    if (!membership) {
      throw new BadRequestException("O utilizador tem de pertencer ao grupo selecionado");
    }

    const peerIp = this.parseIpv4(peerData.peerIp);
    const groupStart = this.parseIpv4(group.ipRangeStart);
    const groupEnd = this.parseIpv4(group.ipRangeEnd);

    if (peerIp === null || groupStart === null || groupEnd === null) {
      throw new BadRequestException("IP do peer ou range do grupo inválido");
    }

    if (peerIp < groupStart || peerIp > groupEnd) {
      throw new BadRequestException("IP do peer deve estar dentro do range do grupo");
    }

    const groupPeers = await this.peersRepository.find({
      where: {
        groupId: peerData.groupId,
        ...(ignoredPeerId ? { id: Not(ignoredPeerId) } : {}),
      },
      select: ["peerIp"],
    });

    const usedPeerIps = new Set(
      groupPeers
        .map((peer) => this.parseIpv4(peer.peerIp))
        .filter(
          (value): value is number =>
            value !== null && value >= groupStart && value <= groupEnd,
        ),
    );

    if (usedPeerIps.size >= groupEnd - groupStart + 1) {
      throw new BadRequestException("Grupo sem IPs disponíveis");
    }

    if (usedPeerIps.has(peerIp)) {
      throw new BadRequestException("Este IP já está atribuído a outro peer no grupo");
    }

    return group;
  }

  private async createAgentTask(payload: {
    serverId: number;
    networkId?: number | null;
    groupId?: number | null;
    peerId?: number | null;
    type: AgentTaskType;
    data: Record<string, unknown>;
    requestedByUserId?: number | null;
  }) {
    await this.assertServerCanReceiveAgentTask(payload.serverId);

    const task = this.agentTasksRepository.create({
      serverId: payload.serverId,
      networkId: payload.networkId ?? null,
      groupId: payload.groupId ?? null,
      peerId: payload.peerId ?? null,
      type: payload.type,
      status: AgentTaskStatus.PENDING,
      payload: payload.data,
      requestedByUserId: payload.requestedByUserId ?? null,
    });

    return this.agentTasksRepository.save(task);
  }

  private async assertServerCanReceiveAgentTask(serverId: number) {
    const server = await this.serversRepository.findOne({ where: { id: serverId } });
    if (server) {
      await this.serverPresenceService.refreshServerStatus(server);
    }

    if (!server || !server.agentActive || server.agentStatus === AgentStatus.OFFLINE) {
      throw new BadRequestException("Servidor offline ou agent inativo");
    }
  }

  private async assertNetworkCanReceivePeerTask(group: Group) {
    // Aceita tarefas durante a criação da rede, mas bloqueia estados operacionais inválidos.
    if (group.network.status === NetworkStatus.ACTIVE) {
      return;
    }

    const pendingNetworkTask = await this.agentTasksRepository.findOne({
      where: [
        {
          networkId: group.networkId,
          status: AgentTaskStatus.PENDING,
          type: AgentTaskType.CREATE_NETWORK,
        },
        {
          networkId: group.networkId,
          status: AgentTaskStatus.PENDING,
          type: AgentTaskType.ENABLE_NETWORK,
        },
        {
          networkId: group.networkId,
          status: AgentTaskStatus.PENDING,
          type: AgentTaskType.SYNC_NETWORK,
        },
      ],
    });

    if (pendingNetworkTask) {
      return;
    }

    throw new BadRequestException(
      "Não é possível criar ou ativar peers numa rede que ainda não foi criada/ativada no servidor",
    );
  }

  async create(createPeerDto: CreatePeerDto, actor: JwtPayload) {
    if (actor.role === UserRole.USER) {
      createPeerDto.ownerUserId = actor.sub;
    }

    await this.assertCanManageGroup(actor, createPeerDto.groupId);
    const group = await this.validatePeer(createPeerDto);
    await this.assertServerCanReceiveAgentTask(group.network.serverId);
    await this.assertNetworkCanReceivePeerTask(group);

    const providedPublicKey = createPeerDto.publicKey?.trim();
    const keys = providedPublicKey ? null : this.generateWireGuardKeyPair();
    const publicKey = providedPublicKey || keys?.publicKey;

    if (!publicKey) {
      throw new BadRequestException("Nao foi possivel gerar a chave publica do peer");
    }

    await this.assertPublicKeyAvailable(publicKey);

    const peer = this.peersRepository.create({
      groupId: createPeerDto.groupId,
      ownerUserId: createPeerDto.ownerUserId,
      name: createPeerDto.name,
      description: createPeerDto.description,
      peerIp: createPeerDto.peerIp,
      fullTunnel: createPeerDto.fullTunnel ?? false,
      publicKey,
      privateKeyEncrypted: null,
      presharedKeyEncrypted: null,
      status: PeerStatus.PENDING,
    });

    const savedPeer = await this.peersRepository.save(peer);
    await this.eventLogsService.logAudit({
      source: "peers",
      userId: actor.sub,
      groupId: savedPeer.groupId,
      peerId: savedPeer.id,
      message: `Utilizador ${actor.sub} criou peer ${savedPeer.id} "${savedPeer.name}" no grupo ${savedPeer.groupId} para utilizador ${savedPeer.ownerUserId}`,
    });

    await this.createAgentTask({
      serverId: group.network.serverId,
      networkId: group.networkId,
      groupId: savedPeer.groupId,
      peerId: savedPeer.id,
      type: AgentTaskType.CREATE_PEER,
      requestedByUserId: actor.sub,
      data: {
        networkId: group.networkId,
        interfaceName: group.network.interfaceName,
        peerId: savedPeer.id,
        publicKey: savedPeer.publicKey,
        allowedIp: `${savedPeer.peerIp}/32`,
      },
    });

    const config = this.buildConfig(
      savedPeer,
      keys?.privateKey ?? this.manualPrivateKeyPlaceholder,
      group,
    );
    const qrCodeDataUrl = await QRCode.toDataURL(config, {
      errorCorrectionLevel: "M",
      margin: 2,
      scale: 6,
    });

    return {
      peer: savedPeer,
      config,
      qrCodeDataUrl,
      configFileName: `${savedPeer.name.replace(/[^a-z0-9_-]+/gi, "_")}.conf`,
      privateKeyPlaceholderUsed: Boolean(providedPublicKey),
    };
  }

  async findAll(): Promise<Peer[]> {
    return this.peersRepository.find({
      relations: ["group", "ownerUser"],
    });
  }

  async findAllForActor(actor: JwtPayload): Promise<Peer[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findAll();
    }

    if (actor.role === UserRole.MANAGER) {
      return this.peersRepository
        .createQueryBuilder("peer")
        .leftJoinAndSelect("peer.group", "group")
        .leftJoinAndSelect("peer.ownerUser", "ownerUser")
        .leftJoin("group.network", "network")
        .innerJoin("network.userNetworkRoles", "userNetworkRole")
        .where("userNetworkRole.userId = :userId", { userId: actor.sub })
        .andWhere("userNetworkRole.role = :role", { role: UserNetworkRoleType.MANAGER })
        .getMany();
    }

    return this.findByUser(actor.sub);
  }

  async getUserDashboard(actor: JwtPayload) {
    await this.serverPresenceService.markStaleServersOffline();

    const peers = await this.peersRepository.find({
      where: { ownerUserId: actor.sub },
      relations: ["group", "group.network", "group.network.server"],
      order: { id: "ASC" },
    });
    const peerOnlineThreshold = Date.now() - 180 * 1000;

    const entries = peers.map((peer) => {
      const network = peer.group.network;
      const server = network.server;
      const serverOnline =
        server.agentActive &&
        server.agentStatus === AgentStatus.ONLINE &&
        server.serverStatus === ServerStatus.ACTIVE;
      const networkAvailable = serverOnline && network.status === NetworkStatus.ACTIVE;
      const peerOnline =
        networkAvailable &&
        peer.status === PeerStatus.ACTIVE &&
        (peer.lastHandshakeAt?.getTime() ?? 0) >= peerOnlineThreshold;

      return {
        id: peer.id,
        name: peer.name,
        peerIp: peer.peerIp,
        status: peer.status,
        online: peerOnline,
        lastHandshakeAt: peer.lastHandshakeAt,
        traffic: {
          sessionRxBytes: Number(peer.lastRxBytes ?? 0),
          sessionTxBytes: Number(peer.lastTxBytes ?? 0),
          accumulatedRxBytes: Number(peer.rxBytes ?? 0),
          accumulatedTxBytes: Number(peer.txBytes ?? 0),
        },
        network: {
          id: network.id,
          name: network.name,
          cidr: network.cidr,
          status: network.status,
          available: networkAvailable,
        },
        server: {
          id: server.id,
          name: server.name,
          endpointHost: server.endpointHost,
          available: serverOnline,
        },
      };
    });

    const serverIds = new Set(entries.map((entry) => entry.server.id));
    const availableServerIds = new Set(
      entries.filter((entry) => entry.server.available).map((entry) => entry.server.id),
    );

    return {
      totals: {
        peers: entries.length,
        peersOnline: entries.filter((entry) => entry.online).length,
        servers: serverIds.size,
        serversAvailable: availableServerIds.size,
        sessionRxBytes: entries.reduce(
          (total, entry) => total + entry.traffic.sessionRxBytes,
          0,
        ),
        sessionTxBytes: entries.reduce(
          (total, entry) => total + entry.traffic.sessionTxBytes,
          0,
        ),
        accumulatedRxBytes: entries.reduce(
          (total, entry) => total + entry.traffic.accumulatedRxBytes,
          0,
        ),
        accumulatedTxBytes: entries.reduce(
          (total, entry) => total + entry.traffic.accumulatedTxBytes,
          0,
        ),
      },
      peers: entries,
    };
  }

  async findOne(id: number): Promise<Peer | null> {
    return this.peersRepository.findOne({
      where: { id },
      relations: ["group", "ownerUser"],
    });
  }

  async findOneForActor(id: number, actor: JwtPayload): Promise<Peer | null> {
    const peer = await this.findOne(id);

    if (!peer) {
      throw new NotFoundException("Peer não encontrado");
    }

    if (actor.role === UserRole.USER && peer.ownerUserId === actor.sub) {
      return peer;
    }

    await this.assertCanViewGroup(actor, peer.groupId);
    return peer;
  }

  async findByGroup(groupId: number): Promise<Peer[]> {
    return this.peersRepository.find({
      where: { groupId },
      relations: ["ownerUser"],
    });
  }

  async findByGroupForActor(groupId: number, actor: JwtPayload): Promise<Peer[]> {
    await this.assertCanViewGroup(actor, groupId);
    return this.findByGroup(groupId);
  }

  async findByUser(ownerUserId: number): Promise<Peer[]> {
    return this.peersRepository.find({
      where: { ownerUserId },
      relations: ["group"],
    });
  }

  async findByUserForActor(ownerUserId: number, actor: JwtPayload): Promise<Peer[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findByUser(ownerUserId);
    }

    if (actor.role === UserRole.USER) {
      if (ownerUserId !== actor.sub) {
        throw new ForbiddenException("Sem permissao para consultar peers deste utilizador");
      }

      return this.findByUser(ownerUserId);
    }

    const peers = await this.findByUser(ownerUserId);
    const allowedPeers: Peer[] = [];

    for (const peer of peers) {
      const group = await this.groupsRepository.findOne({ where: { id: peer.groupId } });

      if (
        group &&
        (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, group.networkId))
      ) {
        allowedPeers.push(peer);
      }
    }

    return allowedPeers;
  }

  async findByNetwork(networkId: number): Promise<Peer[]> {
    return this.peersRepository
      .createQueryBuilder("peer")
      .leftJoinAndSelect("peer.group", "group")
      .leftJoinAndSelect("group.network", "network")
      .where("network.id = :networkId", { networkId })
      .getMany();
  }

  async findByNetworkForActor(networkId: number, actor: JwtPayload): Promise<Peer[]> {
    await this.assertCanViewNetwork(actor, networkId);
    return this.findByNetwork(networkId);
  }

  async update(
    id: number,
    updatePeerDto: UpdatePeerDto,
    actor: JwtPayload,
  ): Promise<Peer | null> {
    const current = await this.findOne(id);

    if (!current) {
      throw new NotFoundException("Peer não encontrado");
    }

    if (actor.role === UserRole.USER) {
      if (current.ownerUserId !== actor.sub) {
        throw new ForbiddenException("Sem permissao para alterar este peer");
      }

      const blockedField = [
        "groupId",
        "ownerUserId",
        "peerIp",
        "publicKey",
        "status",
      ].find((field) => updatePeerDto[field as keyof UpdatePeerDto] !== undefined);

      if (blockedField) {
        throw new ForbiddenException("Utilizadores comuns nao podem alterar campos estruturais do peer");
      }
    }

    await this.assertCanManageGroup(actor, current.groupId);

    if (updatePeerDto.groupId && updatePeerDto.groupId !== current.groupId) {
      await this.assertCanManageGroup(actor, updatePeerDto.groupId);
    }

    await this.validatePeer(
      {
        groupId: updatePeerDto.groupId ?? current.groupId,
        ownerUserId: updatePeerDto.ownerUserId ?? current.ownerUserId ?? 0,
        peerIp: updatePeerDto.peerIp ?? current.peerIp,
      },
      id,
    );

    const nextPublicKey = updatePeerDto.publicKey?.trim();

    if (nextPublicKey) {
      await this.assertPublicKeyAvailable(nextPublicKey, id);
      updatePeerDto.publicKey = nextPublicKey;
    }

    let taskGroup: Group | null = null;
    let taskType: AgentTaskType | null = null;

    if (updatePeerDto.status && updatePeerDto.status !== current.status) {
      const group = await this.groupsRepository.findOne({
        where: { id: updatePeerDto.groupId ?? current.groupId },
        relations: ["network", "network.server"],
      });

      if (group) {
        taskType =
          updatePeerDto.status === PeerStatus.DISABLED
            ? AgentTaskType.DISABLE_PEER
            : updatePeerDto.status === PeerStatus.ACTIVE
              ? AgentTaskType.ENABLE_PEER
              : null;

        if (taskType) {
          await this.assertServerCanReceiveAgentTask(group.network.serverId);
          if (taskType === AgentTaskType.ENABLE_PEER) {
            await this.assertNetworkCanReceivePeerTask(group);
          }
          taskGroup = group;
        }
      }
    }

    await this.peersRepository.update(id, updatePeerDto as any);
    const updated = await this.findOne(id);
    await this.eventLogsService.logAudit({
      source: "peers",
      userId: actor.sub,
      groupId: updated?.groupId ?? current.groupId,
      peerId: id,
      message: `Utilizador ${actor.sub} atualizou peer ${id} "${updated?.name ?? current.name}"`,
    });

    if (updated && taskGroup && taskType) {
      await this.createAgentTask({
        serverId: taskGroup.network.serverId,
        networkId: taskGroup.networkId,
        groupId: updated.groupId,
        peerId: updated.id,
        type: taskType,
        requestedByUserId: actor.sub,
        data: {
          networkId: taskGroup.networkId,
          interfaceName: taskGroup.network.interfaceName,
          peerId: updated.id,
          publicKey: updated.publicKey,
          allowedIp: `${updated.peerIp}/32`,
        },
      });
    }

    return updated;
  }

  async rotateKeys(id: number, actor: JwtPayload) {
    const peer = await this.peersRepository.findOne({
      where: { id },
      relations: ["group", "group.network", "group.network.server"],
    });

    if (!peer) {
      throw new NotFoundException("Peer não encontrado");
    }

    if (actor.role === UserRole.USER && peer.ownerUserId !== actor.sub) {
      throw new ForbiddenException("Sem permissao para alterar este peer");
    }

    await this.assertCanManageGroup(actor, peer.groupId);
    await this.assertServerCanReceiveAgentTask(peer.group.network.serverId);
    await this.assertNetworkCanReceivePeerTask(peer.group);

    const oldPublicKey = peer.publicKey;
    const keys = this.generateWireGuardKeyPair();
    // A chave privada só é exposta na resposta imediata e não fica guardada em texto simples.
    peer.publicKey = keys.publicKey;
    peer.privateKeyEncrypted = null;
    peer.presharedKeyEncrypted = null;

    const savedPeer = await this.peersRepository.save(peer);
    await this.eventLogsService.logAudit({
      source: "peers",
      userId: actor.sub,
      groupId: savedPeer.groupId,
      peerId: savedPeer.id,
      message: `Utilizador ${actor.sub} regenerou as chaves do peer ${savedPeer.id} "${savedPeer.name}"`,
    });

    await this.createAgentTask({
      serverId: peer.group.network.serverId,
      networkId: peer.group.networkId,
      groupId: peer.groupId,
      peerId: peer.id,
      type: AgentTaskType.DELETE_PEER,
      requestedByUserId: actor.sub,
      data: {
        networkId: peer.group.networkId,
        interfaceName: peer.group.network.interfaceName,
        peerId: peer.id,
        publicKey: oldPublicKey,
      },
    });

    await this.createAgentTask({
      serverId: peer.group.network.serverId,
      networkId: peer.group.networkId,
      groupId: peer.groupId,
      peerId: savedPeer.id,
      type: AgentTaskType.CREATE_PEER,
      requestedByUserId: actor.sub,
      data: {
        networkId: peer.group.networkId,
        interfaceName: peer.group.network.interfaceName,
        peerId: savedPeer.id,
        publicKey: savedPeer.publicKey,
        allowedIp: `${savedPeer.peerIp}/32`,
      },
    });

    const config = this.buildConfig(savedPeer, keys.privateKey, peer.group);
    const qrCodeDataUrl = await QRCode.toDataURL(config, {
      errorCorrectionLevel: "M",
      margin: 2,
      scale: 6,
    });

    return {
      peer: savedPeer,
      config,
      qrCodeDataUrl,
      configFileName: `${savedPeer.name.replace(/[^a-z0-9_-]+/gi, "_")}.conf`,
      privateKeyPlaceholderUsed: false,
    };
  }

  async remove(id: number, actor: JwtPayload) {
    const peer = await this.peersRepository.findOne({
      where: { id },
      relations: ["group", "group.network", "group.network.server"],
    });

    if (!peer) {
      throw new NotFoundException("Peer não encontrado");
    }

    if (actor.role === UserRole.USER && peer.ownerUserId !== actor.sub) {
      throw new ForbiddenException("Sem permissao para remover este peer");
    }

    await this.assertCanManageGroup(actor, peer.groupId);
    await this.eventLogsService.logAudit({
      source: "peers",
      userId: actor.sub,
      groupId: peer.groupId,
      peerId: id,
      message: `Utilizador ${actor.sub} removeu peer ${id} "${peer.name}" do grupo ${peer.groupId}`,
    });

    await this.createAgentTask({
      serverId: peer.group.network.serverId,
      networkId: peer.group.networkId,
      groupId: peer.groupId,
      peerId: id,
      type: AgentTaskType.DELETE_PEER,
      requestedByUserId: actor.sub,
      data: {
        networkId: peer.group.networkId,
        interfaceName: peer.group.network.interfaceName,
        peerId: id,
        publicKey: peer.publicKey,
      },
    });

    await this.peersRepository.delete(id);

    return {
      deleted: true,
      message: "Peer removido",
    };
  }
}
