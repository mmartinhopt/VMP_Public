/**
 * Gere redes WireGuard, endereçamento, chaves e tarefas enviadas aos agents.
 * Protege a capacidade de cada servidor e as permissões dos gestores.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Not, QueryFailedError, Repository } from "typeorm";
import { generateKeyPairSync } from "crypto";
import { Network, NetworkStatus } from "./network.entity";
import { AgentStatus, Server } from "../servers/server.entity";
import { ServerPresenceService } from "../servers/server-presence.service";
import { Group } from "../groups/group.entity";
import { CreateNetworkDto } from "./dto/create-network.dto";
import { UpdateNetworkDto } from "./dto/update-network.dto";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserNetworkRolesService } from "../user-network-roles/user-network-roles.service";
import { UserNetworkRoleType } from "../user-network-roles/user-network-role.entity";
import { UserRole } from "../users/user.entity";
import { EventLogsService } from "../event-logs/event-logs.service";
import { Peer } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { UserNetworkRole } from "../user-network-roles/user-network-role.entity";
import { AgentTask, AgentTaskStatus, AgentTaskType } from "../agent/agent-task.entity";

@Injectable()
export class NetworksService {
  private readonly manualPrivateKeyPlaceholder =
    "XXXXXXXX-CHAVEPRIVADAAQUI-XXXXXX";

  constructor(
    @InjectRepository(Network)
    private readonly networkRepository: Repository<Network>,
    @InjectRepository(Server)
    private readonly serverRepository: Repository<Server>,
    @InjectRepository(Group)
    private readonly groupRepository: Repository<Group>,
    @InjectRepository(AgentTask)
    private readonly agentTasksRepository: Repository<AgentTask>,
    private readonly userNetworkRolesService: UserNetworkRolesService,
    private readonly eventLogsService: EventLogsService,
    private readonly serverPresenceService: ServerPresenceService,
  ) {}

  private readonly managerBlockedFields = [
    "cidr",
    "interfaceName",
    "listenPort",
    "publicKey",
    "serverTunnelIp",
    "status",
  ] as const;

  private async assertCanManageNetwork(actor: JwtPayload, networkId: number) {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    if (
      actor.role === UserRole.MANAGER &&
      (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, networkId))
    ) {
      return;
    }

    throw new ForbiddenException("Sem permissao para gerir esta rede");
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
    // A representação numérica permite comparar endereços e limites sem ambiguidades.
    const parts = ip.trim().split(".");

    if (parts.length !== 4) {
      return null;
    }

    let value = 0;
    for (const part of parts) {
      if (!/^\d{1,3}$/.test(part)) {
        return null;
      }

      const octet = Number(part);
      if (octet < 0 || octet > 255) {
        return null;
      }

      value = (value << 8) + octet;
    }

    return value >>> 0;
  }

  private parseCidr(cidr: string) {
    const [networkIp, prefixRaw] = cidr.trim().split("/");
    const prefix = Number(prefixRaw);
    const networkValue = this.parseIpv4(networkIp);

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

    if (networkValue !== network) {
      return null;
    }

    const firstUsable = prefix >= 31 ? network : network + 1;
    const lastUsable = prefix >= 31 ? broadcast : broadcast - 1;

    return { network, broadcast, firstUsable, lastUsable };
  }

  private validateServerIpInsideNetwork(cidr: string, serverTunnelIp: string) {
    const parsedCidr = this.parseCidr(cidr);
    const parsedServerIp = this.parseIpv4(serverTunnelIp);

    if (!parsedCidr) {
      throw new BadRequestException("CIDR deve ser uma rede válida (ex: 10.10.0.0/24)");
    }

    if (parsedServerIp === null) {
      throw new BadRequestException("IP do servidor deve ser um IPv4 válido");
    }

    if (
      parsedServerIp < parsedCidr.firstUsable ||
      parsedServerIp > parsedCidr.lastUsable
    ) {
      throw new BadRequestException("IP do servidor deve estar dentro dos IPs utilizáveis da rede CIDR");
    }
  }

  private normalizeAndValidateDns(dns?: string | null) {
    const trimmed = dns?.trim();

    if (!trimmed) {
      return null;
    }

    const servers = trimmed
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);

    if (servers.length === 0) {
      return null;
    }

    const invalid = servers.find((entry) => this.parseIpv4(entry) === null);

    if (invalid) {
      throw new BadRequestException(
        `DNS invalido: ${invalid}. Use apenas enderecos IPv4 separados por virgulas`,
      );
    }

    return servers.join(", ");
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

  private getCidrPrefix(cidr: string) {
    return cidr.split("/")[1] ?? "32";
  }

  private buildNetworkConfig(network: Network, privateKey: string) {
    const lines = [
      "[Interface]",
      `PrivateKey = ${privateKey}`,
      `Address = ${network.serverTunnelIp}/${this.getCidrPrefix(network.cidr)}`,
      `ListenPort = ${network.listenPort}`,
    ];

    if (network.dns) {
      lines.push(`DNS = ${network.dns}`);
    }

    if (network.mtu) {
      lines.push(`MTU = ${network.mtu}`);
    }

    lines.push("");

    return lines.join("\n");
  }

  private async assertPublicKeyAvailable(publicKey: string, ignoredNetworkId?: number) {
    const existingNetwork = await this.networkRepository.findOne({
      where: {
        publicKey,
        ...(ignoredNetworkId ? { id: Not(ignoredNetworkId) } : {}),
      },
    });

    if (existingNetwork) {
      throw new BadRequestException("Esta chave publica ja esta associada a outra rede");
    }
  }

  private async assertServerNetworkSlotsAvailable(
    serverId: number,
    interfaceName: string,
    listenPort: number,
    ignoredNetworkId?: number,
  ) {
    // Cada interface e porta de escuta só pode servir uma rede no mesmo servidor.
    const normalizedInterfaceName = interfaceName.trim();
    const ignoredFilter = ignoredNetworkId ? { id: Not(ignoredNetworkId) } : {};

    const existingInterface = await this.networkRepository.findOne({
      where: {
        ...ignoredFilter,
        serverId,
        interfaceName: normalizedInterfaceName,
      },
    });

    if (existingInterface) {
      throw new BadRequestException(
        `Ja existe uma rede no servidor com a interface ${normalizedInterfaceName}`,
      );
    }

    const existingPort = await this.networkRepository.findOne({
      where: {
        ...ignoredFilter,
        serverId,
        listenPort,
      },
    });

    if (existingPort) {
      throw new BadRequestException(
        `Ja existe uma rede no servidor a usar a porta ${listenPort}`,
      );
    }
  }

  private isNetworkSlotConstraintError(error: unknown) {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as {
      code?: string;
      errno?: number;
      message?: string;
    };
    const message = driverError.message ?? error.message;

    return (
      driverError.code === "ER_DUP_ENTRY" &&
      driverError.errno === 1062 &&
      /uq_networks_(interface|listen_port|cidr)/.test(message)
    );
  }

  private throwNetworkSlotConstraintError(error: unknown): never {
    if (!this.isNetworkSlotConstraintError(error)) {
      throw error;
    }

    const message =
      error instanceof Error ? error.message : "";

    if (message.includes("uq_networks_listen_port")) {
      throw new BadRequestException(
        "Ja existe uma rede neste servidor com a mesma porta de escuta",
      );
    }

    if (message.includes("uq_networks_interface")) {
      throw new BadRequestException(
        "Ja existe uma rede neste servidor com a mesma interface",
      );
    }

    throw new BadRequestException(
      "Ja existe uma rede neste servidor com o mesmo CIDR",
    );
  }

  private async assertServerCidrAvailable(
    serverId: number,
    cidr: string,
    ignoredNetworkId?: number,
  ) {
    const nextRange = this.parseCidr(cidr);

    if (!nextRange) {
      throw new BadRequestException("CIDR deve ser uma rede válida (ex: 10.10.0.0/24)");
    }

    const serverNetworks = await this.networkRepository.find({
      where: {
        serverId,
        ...(ignoredNetworkId ? { id: Not(ignoredNetworkId) } : {}),
      },
    });

    const overlappingNetwork = serverNetworks.find((network) => {
      const existingRange = this.parseCidr(network.cidr);

      if (!existingRange) {
        return false;
      }

      return (
        nextRange.network <= existingRange.broadcast &&
        existingRange.network <= nextRange.broadcast
      );
    });

    if (overlappingNetwork) {
      throw new BadRequestException(
        `A rede ${cidr} sobrepoe-se à rede ${overlappingNetwork.cidr} no mesmo servidor`,
      );
    }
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
    // A tarefa descreve o estado pretendido; o agente confirma depois a aplicação real.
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
    const server = await this.serverRepository.findOne({ where: { id: serverId } });
    if (server) {
      await this.serverPresenceService.refreshServerStatus(server);
    }

    if (!server || !server.agentActive || server.agentStatus === AgentStatus.OFFLINE) {
      throw new BadRequestException("Servidor offline ou agent inativo");
    }
  }

  async create(createNetworkDto: CreateNetworkDto, actor?: JwtPayload) {
    // A topologia é validada por completo antes de ser persistida e enviada ao agente.
    const server = await this.serverRepository.findOne({
      where: { id: createNetworkDto.serverId },
    });

    if (!server) {
      throw new NotFoundException("Servidor não encontrado");
    }

    await this.assertServerCanReceiveAgentTask(server.id);

    this.validateServerIpInsideNetwork(
      createNetworkDto.cidr,
      createNetworkDto.serverTunnelIp,
    );

    createNetworkDto.interfaceName = createNetworkDto.interfaceName.trim();
    await this.assertServerNetworkSlotsAvailable(
      createNetworkDto.serverId,
      createNetworkDto.interfaceName,
      createNetworkDto.listenPort,
    );
    await this.assertServerCidrAvailable(
      createNetworkDto.serverId,
      createNetworkDto.cidr,
    );

    createNetworkDto.dns = this.normalizeAndValidateDns(createNetworkDto.dns) ?? undefined;

    const providedPublicKey = createNetworkDto.publicKey?.trim();
    const keys = providedPublicKey ? null : this.generateWireGuardKeyPair();
    const publicKey = providedPublicKey || keys?.publicKey;

    if (!publicKey) {
      throw new BadRequestException("Nao foi possivel gerar a chave publica da rede");
    }

    await this.assertPublicKeyAvailable(publicKey);

    const network = this.networkRepository.create({
      ...createNetworkDto,
      publicKey,
      status: NetworkStatus.DISABLED,
    });

    if (providedPublicKey && !keys?.privateKey) {
      throw new BadRequestException("Chave publica manual nao suporta provisao automatica");
    }

    let savedNetwork: Network;
    try {
      savedNetwork = await this.networkRepository.save(network);
    } catch (error) {
      this.throwNetworkSlotConstraintError(error);
    }
    await this.eventLogsService.logAudit({
      source: "networks",
      userId: actor?.sub ?? null,
      serverId: savedNetwork.serverId,
      networkId: savedNetwork.id,
      message: actor
        ? `Utilizador ${actor.sub} criou rede ${savedNetwork.id} "${savedNetwork.name}" no servidor ${savedNetwork.serverId}`
        : `Rede ${savedNetwork.id} "${savedNetwork.name}" foi criada no servidor ${savedNetwork.serverId}`,
    });

    const config = this.buildNetworkConfig(
      savedNetwork,
      keys?.privateKey ?? this.manualPrivateKeyPlaceholder,
    );

    if (!keys?.privateKey) {
      throw new BadRequestException("Chave privada nao disponivel para o agente");
    }

    await this.createAgentTask({
      serverId: server.id,
      networkId: savedNetwork.id,
      type: AgentTaskType.CREATE_NETWORK,
      requestedByUserId: actor?.sub ?? null,
      data: {
        networkId: savedNetwork.id,
        interfaceName: savedNetwork.interfaceName,
        networkCidr: savedNetwork.cidr,
        interfaceAddress: savedNetwork.serverTunnelIp,
        listenPort: savedNetwork.listenPort,
        privateKey: keys.privateKey,
        mtu: savedNetwork.mtu ?? undefined,
        peers: [],
      },
    });

    return {
      network: savedNetwork,
      config,
      configFileName: `${savedNetwork.interfaceName}.conf`,
      privateKeyPlaceholderUsed: Boolean(providedPublicKey),
    };
  }

  async findAll(): Promise<Network[]> {
    return this.networkRepository.find({
      relations: ["server", "groups", "groups.peers", "userNetworkRoles", "userNetworkRoles.user"],
    });
  }

  async findAllForActor(actor: JwtPayload): Promise<Network[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findAll();
    }

    if (actor.role === UserRole.MANAGER) {
      return this.networkRepository
        .createQueryBuilder("network")
        .leftJoinAndSelect("network.server", "server")
        .leftJoinAndSelect("network.groups", "groups")
        .leftJoinAndSelect("groups.peers", "peers")
        .leftJoinAndSelect("network.userNetworkRoles", "userNetworkRoles")
        .leftJoinAndSelect("userNetworkRoles.user", "managerUser")
        .innerJoin("network.userNetworkRoles", "actorManager")
        .where("actorManager.userId = :userId", { userId: actor.sub })
        .andWhere("actorManager.role = :role", { role: UserNetworkRoleType.MANAGER })
        .getMany();
    }

    return [];
  }

  async findOne(id: number): Promise<Network> {
    const network = await this.networkRepository.findOne({
      where: { id },
      relations: ["server", "groups"],
    });

    if (!network) {
      throw new NotFoundException("Rede não encontrada");
    }

    return network;
  }

  async findOneForActor(id: number, actor: JwtPayload): Promise<Network> {
    await this.assertCanViewNetwork(actor, id);
    return this.findOne(id);
  }

  async findByServer(serverId: number): Promise<Network[]> {
    return this.networkRepository.find({
      where: { serverId },
      relations: ["groups"],
    });
  }

  async findByServerForActor(serverId: number, actor: JwtPayload): Promise<Network[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findByServer(serverId);
    }

    if (actor.role !== UserRole.MANAGER) {
      return [];
    }

    return this.networkRepository
      .createQueryBuilder("network")
      .leftJoinAndSelect("network.groups", "groups")
      .innerJoin("network.userNetworkRoles", "userNetworkRole")
      .where("network.serverId = :serverId", { serverId })
      .andWhere("userNetworkRole.userId = :userId", { userId: actor.sub })
      .andWhere("userNetworkRole.role = :role", { role: UserNetworkRoleType.MANAGER })
      .getMany();
  }

  async update(
    id: number,
    updateNetworkDto: UpdateNetworkDto,
    actor: JwtPayload,
  ): Promise<Network> {
    const current = await this.findOne(id);

    await this.assertCanManageNetwork(actor, id);

    if (actor.role === UserRole.MANAGER) {
      const blockedField = this.managerBlockedFields.find(
        (field) => updateNetworkDto[field] !== undefined,
      );

      if (blockedField) {
        throw new ForbiddenException("Managers nao podem alterar campos estruturais da rede");
      }
    }

    const cidr = updateNetworkDto.cidr ?? current.cidr;
    const serverTunnelIp = updateNetworkDto.serverTunnelIp ?? current.serverTunnelIp;
    const interfaceName = updateNetworkDto.interfaceName?.trim() ?? current.interfaceName;
    const listenPort = updateNetworkDto.listenPort ?? current.listenPort;
    const nextPublicKey = updateNetworkDto.publicKey?.trim();

    this.validateServerIpInsideNetwork(cidr, serverTunnelIp);
    await this.assertServerNetworkSlotsAvailable(
      current.serverId,
      interfaceName,
      listenPort,
      id,
    );
    await this.assertServerCidrAvailable(current.serverId, cidr, id);

    if (updateNetworkDto.interfaceName) {
      updateNetworkDto.interfaceName = interfaceName;
    }

    if (updateNetworkDto.dns !== undefined) {
      updateNetworkDto.dns = (this.normalizeAndValidateDns(updateNetworkDto.dns) ?? null) as any;
    }

    if (nextPublicKey) {
      await this.assertPublicKeyAvailable(nextPublicKey, id);
      updateNetworkDto.publicKey = nextPublicKey;
    }

    try {
      await this.networkRepository.update(id, updateNetworkDto as any);
    } catch (error) {
      this.throwNetworkSlotConstraintError(error);
    }
    const updated = await this.findOne(id);
    await this.eventLogsService.logAudit({
      source: "networks",
      userId: actor.sub,
      serverId: updated.serverId,
      networkId: updated.id,
      message: `Utilizador ${actor.sub} atualizou rede ${updated.id} "${updated.name}"`,
    });

    return updated;
  }

  async remove(id: number, actor?: JwtPayload) {
    const network = await this.findOne(id);
    await this.eventLogsService.logAudit({
      source: "networks",
      userId: actor?.sub ?? null,
      serverId: network.server?.id ?? null,
      networkId: id,
      message: actor
        ? `Utilizador ${actor.sub} removeu rede ${id} "${network.name}" do servidor ${network.serverId}`
        : `Rede ${id} "${network.name}" foi removida`,
    });

    await this.createAgentTask({
      serverId: network.serverId,
      networkId: id,
      type: AgentTaskType.DELETE_NETWORK,
      requestedByUserId: actor?.sub ?? null,
      data: {
        networkId: id,
        interfaceName: network.interfaceName,
      },
    });

    await this.networkRepository.manager.transaction(async (manager) => {
      const groups = await manager.find(Group, { where: { networkId: id } });
      const groupIds = groups.map((group) => group.id);
      let peerCount = 0;
      let userGroupCount = 0;

      if (groupIds.length > 0) {
        peerCount = await manager.count(Peer, { where: { groupId: In(groupIds) } });
        userGroupCount = await manager.count(UserGroup, { where: { groupId: In(groupIds) } });
        await manager.delete(Peer, { groupId: In(groupIds) });
        await manager.delete(UserGroup, { groupId: In(groupIds) });
        await manager.delete(Group, { id: In(groupIds) });
      }

      const managerCount = await manager.count(UserNetworkRole, { where: { networkId: id } });
      await manager.delete(UserNetworkRole, { networkId: id });
      await manager.delete(Network, { id });

      network.groups = groups;
      (network as Network & { deletedPeerCount?: number }).deletedPeerCount = peerCount;
      (network as Network & { deletedUserGroupCount?: number }).deletedUserGroupCount = userGroupCount;
      (network as Network & { deletedManagerCount?: number }).deletedManagerCount = managerCount;
    });

    const deletedPeerCount = (network as Network & { deletedPeerCount?: number }).deletedPeerCount ?? 0;
    const deletedUserGroupCount =
      (network as Network & { deletedUserGroupCount?: number }).deletedUserGroupCount ?? 0;
    const deletedManagerCount =
      (network as Network & { deletedManagerCount?: number }).deletedManagerCount ?? 0;

    return {
      deleted: true,
      message: `Rede removida. Foram também removidos ${network.groups?.length ?? 0} grupos, ${deletedUserGroupCount} associações de utilizadores, ${deletedPeerCount} peers e ${deletedManagerCount} managers associados.`,
      impact: {
        groups: network.groups?.length ?? 0,
        userAssignments: deletedUserGroupCount,
        peers: deletedPeerCount,
        managers: deletedManagerCount,
      },
    };
  }

  async disable(id: number, actor: JwtPayload) {
    const network = await this.findOne(id);
    await this.assertCanManageNetwork(actor, id);

    if (network.status === NetworkStatus.DISABLED) {
      return network;
    }

    await this.createAgentTask({
      serverId: network.serverId,
      networkId: id,
      type: AgentTaskType.DISABLE_NETWORK,
      requestedByUserId: actor.sub,
      data: {
        networkId: id,
        interfaceName: network.interfaceName,
      },
    });

    await this.eventLogsService.logAudit({
      source: "networks",
      userId: actor.sub,
      serverId: network.serverId,
      networkId: id,
      message: `Utilizador ${actor.sub} pediu desativacao da rede ${id} "${network.name}"`,
    });

    return network;
  }

  async enable(id: number, actor: JwtPayload) {
    const network = await this.findOne(id);
    await this.assertCanManageNetwork(actor, id);

    if (network.status === NetworkStatus.ACTIVE) {
      return network;
    }

    await this.createAgentTask({
      serverId: network.serverId,
      networkId: id,
      type: AgentTaskType.ENABLE_NETWORK,
      requestedByUserId: actor.sub,
      data: {
        networkId: id,
        interfaceName: network.interfaceName,
      },
    });

    await this.eventLogsService.logAudit({
      source: "networks",
      userId: actor.sub,
      serverId: network.serverId,
      networkId: id,
      message: `Utilizador ${actor.sub} pediu ativacao da rede ${id} "${network.name}"`,
    });

    return network;
  }
}
