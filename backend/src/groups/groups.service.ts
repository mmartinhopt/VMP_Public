/**
 * Gere grupos, intervalos IPv4 e tarefas de sincronização com agents.
 * Impede sobreposições e aplica permissões ao nível da rede.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Not, Repository } from "typeorm";
import { Group } from "./group.entity";
import { Network } from "../networks/network.entity";
import { CreateGroupDto } from "./dto/create-group.dto";
import { UpdateGroupDto } from "./dto/update-group.dto";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserNetworkRolesService } from "../user-network-roles/user-network-roles.service";
import { UserNetworkRoleType } from "../user-network-roles/user-network-role.entity";
import { UserRole } from "../users/user.entity";
import { EventLogsService } from "../event-logs/event-logs.service";
import { AgentTask, AgentTaskStatus, AgentTaskType } from "../agent/agent-task.entity";
import { Peer } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { AgentStatus, Server } from "../servers/server.entity";
import { ServerPresenceService } from "../servers/server-presence.service";

@Injectable()
export class GroupsService {
  constructor(
    @InjectRepository(Group)
    private groupsRepository: Repository<Group>,
    @InjectRepository(Network)
    private networksRepository: Repository<Network>,
    @InjectRepository(AgentTask)
    private agentTasksRepository: Repository<AgentTask>,
    @InjectRepository(Server)
    private serversRepository: Repository<Server>,
    private readonly userNetworkRolesService: UserNetworkRolesService,
    private readonly eventLogsService: EventLogsService,
    private readonly serverPresenceService: ServerPresenceService,
  ) {}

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

    if (networkValue !== network) return null;

    return {
      firstUsable: prefix >= 31 ? network : network + 1,
      lastUsable: prefix >= 31 ? broadcast : broadcast - 1,
    };
  }

  private rangesOverlap(
    firstStart: number,
    firstEnd: number,
    secondStart: number,
    secondEnd: number,
  ) {
    return firstStart <= secondEnd && secondStart <= firstEnd;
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
    // Mantém o agente informado sempre que a configuração de um grupo altera a rede.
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

  private async validateIpRange(
    networkId: number,
    ipRangeStart: string,
    ipRangeEnd: string,
    ignoredGroupId?: number,
  ) {
    // O intervalo tem de pertencer à rede, excluir o servidor e não colidir com outros grupos.
    const network = await this.networksRepository.findOne({
      where: { id: networkId },
    });

    if (!network) {
      throw new NotFoundException("Rede não encontrada");
    }

    const networkRange = this.parseCidr(network.cidr);
    const startIp = this.parseIpv4(ipRangeStart);
    const endIp = this.parseIpv4(ipRangeEnd);
    const serverIp = this.parseIpv4(network.serverTunnelIp);

    if (!networkRange) {
      throw new BadRequestException("CIDR da rede é inválido");
    }

    if (startIp === null || endIp === null) {
      throw new BadRequestException("O range do grupo deve conter IPv4 válidos");
    }

    if (startIp > endIp) {
      throw new BadRequestException("O IP inicial não pode ser maior que o IP final");
    }

    if (startIp < networkRange.firstUsable || endIp > networkRange.lastUsable) {
      throw new BadRequestException("O range do grupo deve estar dentro da rede");
    }

    if (serverIp !== null && startIp <= serverIp && serverIp <= endIp) {
      throw new BadRequestException("O range do grupo não pode incluir o IP do servidor da rede");
    }

    const existingGroups = await this.groupsRepository.find({
      where: ignoredGroupId
        ? { networkId, id: Not(ignoredGroupId) }
        : { networkId },
    });

    for (const group of existingGroups) {
      const existingStart = this.parseIpv4(group.ipRangeStart);
      const existingEnd = this.parseIpv4(group.ipRangeEnd);

      if (
        existingStart !== null &&
        existingEnd !== null &&
        this.rangesOverlap(startIp, endIp, existingStart, existingEnd)
      ) {
        throw new BadRequestException(
          `O range escolhido sobrepõe-se ao grupo "${group.name}"`,
        );
      }
    }
  }

  async create(createGroupDto: CreateGroupDto, actor: JwtPayload): Promise<Group> {
    // A autorização e o intervalo são confirmados antes de criar e sincronizar o grupo.
    await this.assertCanManageNetwork(actor, createGroupDto.networkId);
    await this.validateIpRange(
      createGroupDto.networkId,
      createGroupDto.ipRangeStart,
      createGroupDto.ipRangeEnd,
    );

    const group = this.groupsRepository.create(createGroupDto);
    const savedGroup = await this.groupsRepository.save(group);
    await this.eventLogsService.logAudit({
      source: "groups",
      userId: actor.sub,
      networkId: savedGroup.networkId,
      groupId: savedGroup.id,
      message: `Utilizador ${actor.sub} criou grupo ${savedGroup.id} "${savedGroup.name}" na rede ${savedGroup.networkId}`,
    });

    return savedGroup;
  }

  async findAll(): Promise<Group[]> {
    return this.groupsRepository.find({
      relations: ["network", "network.server", "peers", "userGroups", "userGroups.user"],
    });
  }

  async findAllForActor(actor: JwtPayload): Promise<Group[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findAll();
    }

    if (actor.role === UserRole.USER) {
      return this.groupsRepository
        .createQueryBuilder("group")
        .leftJoinAndSelect("group.network", "network")
        .leftJoinAndSelect("network.server", "server")
        .leftJoinAndSelect("group.peers", "peers")
        .leftJoinAndSelect("group.userGroups", "userGroups")
        .leftJoinAndSelect("userGroups.user", "user")
        .innerJoin("group.userGroups", "actorMembership")
        .where("actorMembership.userId = :userId", { userId: actor.sub })
        .getMany();
    }

    return this.groupsRepository
      .createQueryBuilder("group")
      .leftJoinAndSelect("group.network", "network")
      .leftJoinAndSelect("network.server", "server")
      .leftJoinAndSelect("group.peers", "peers")
      .leftJoinAndSelect("group.userGroups", "userGroups")
      .leftJoinAndSelect("userGroups.user", "user")
      .innerJoin("network.userNetworkRoles", "userNetworkRole")
      .where("userNetworkRole.userId = :userId", { userId: actor.sub })
      .andWhere("userNetworkRole.role = :role", { role: UserNetworkRoleType.MANAGER })
      .getMany();
  }

  async findOne(id: number): Promise<Group | null> {
    return this.groupsRepository.findOne({
      where: { id },
      relations: ["network", "network.server", "peers", "userGroups", "userGroups.user"],
    });
  }

  async findOneForActor(id: number, actor: JwtPayload): Promise<Group | null> {
    const group = await this.findOne(id);

    if (!group) {
      throw new NotFoundException("Grupo não encontrado");
    }

    await this.assertCanViewNetwork(actor, group.networkId);
    return group;
  }

  async findByNetwork(networkId: number): Promise<Group[]> {
    return this.groupsRepository.find({
      where: { networkId },
      relations: ["peers", "userGroups"],
    });
  }

  async findByNetworkForActor(networkId: number, actor: JwtPayload): Promise<Group[]> {
    await this.assertCanViewNetwork(actor, networkId);
    return this.findByNetwork(networkId);
  }

  async update(id: number, updateGroupDto: UpdateGroupDto, actor: JwtPayload): Promise<Group | null> {
    const current = await this.findOne(id);

    if (!current) {
      throw new NotFoundException("Grupo não encontrado");
    }

    await this.assertCanManageNetwork(actor, current.networkId);

    if (updateGroupDto.networkId && updateGroupDto.networkId !== current.networkId) {
      await this.assertCanManageNetwork(actor, updateGroupDto.networkId);
    }

    await this.validateIpRange(
      updateGroupDto.networkId ?? current.networkId,
      updateGroupDto.ipRangeStart ?? current.ipRangeStart,
      updateGroupDto.ipRangeEnd ?? current.ipRangeEnd,
      id,
    );

    await this.groupsRepository.update(id, updateGroupDto as any);
    const updated = await this.findOne(id);
    await this.eventLogsService.logAudit({
      source: "groups",
      userId: actor.sub,
      networkId: updated?.networkId ?? current.networkId,
      groupId: id,
      message: `Utilizador ${actor.sub} atualizou grupo ${id} "${updated?.name ?? current.name}"`,
    });

    return updated;
  }

  async remove(id: number, actor: JwtPayload) {
    const current = await this.findOne(id);

    if (!current) {
      throw new NotFoundException("Grupo não encontrado");
    }

    await this.assertCanManageNetwork(actor, current.networkId);
    await this.eventLogsService.logAudit({
      source: "groups",
      userId: actor.sub,
      networkId: current.networkId,
      groupId: id,
      message: `Utilizador ${actor.sub} removeu grupo ${id} "${current.name}" da rede ${current.networkId}`,
    });

    for (const peer of current.peers ?? []) {
      await this.createAgentTask({
        serverId: current.network.serverId,
        networkId: current.networkId,
        groupId: id,
        peerId: peer.id,
        type: AgentTaskType.DELETE_PEER,
        requestedByUserId: actor.sub,
        data: {
          networkId: current.networkId,
          interfaceName: current.network.interfaceName,
          peerId: peer.id,
          publicKey: peer.publicKey,
        },
      });
    }

    await this.groupsRepository.manager.transaction(async (manager) => {
      await manager.delete(Peer, { groupId: id });
      await manager.delete(UserGroup, { groupId: id });
      await manager.delete(Group, { id });
    });

    return {
      deleted: true,
      message: `Grupo removido. Foram também removidos ${current.userGroups?.length ?? 0} associações de utilizadores e ${current.peers?.length ?? 0} peers associados.`,
      impact: {
        userAssignments: current.userGroups?.length ?? 0,
        peers: current.peers?.length ?? 0,
      },
    };
  }
}
