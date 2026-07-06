/**
 * Gere membros dos grupos e aplica as permissões herdadas da respetiva rede.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { UserGroup } from "./user-group.entity";
import { CreateUserGroupDto } from "./dto/create-user-group.dto";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { Group } from "../groups/group.entity";
import { UserNetworkRolesService } from "../user-network-roles/user-network-roles.service";
import { UserNetworkRoleType } from "../user-network-roles/user-network-role.entity";
import { UserRole } from "../users/user.entity";
import { EventLogsService } from "../event-logs/event-logs.service";

@Injectable()
export class UserGroupsService {
  constructor(
    @InjectRepository(UserGroup)
    private userGroupsRepository: Repository<UserGroup>,
    @InjectRepository(Group)
    private groupsRepository: Repository<Group>,
    private readonly userNetworkRolesService: UserNetworkRolesService,
    private readonly eventLogsService: EventLogsService,
  ) {}

  private async assertCanManageGroup(actor: JwtPayload, groupId: number) {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    const group = await this.groupsRepository.findOne({ where: { id: groupId } });

    if (!group) {
      throw new NotFoundException("Grupo não encontrado");
    }

    if (
      actor.role === UserRole.MANAGER &&
      (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, group.networkId))
    ) {
      return;
    }

    throw new ForbiddenException("Sem permissao para gerir esta rede");
  }

  private async assertCanViewGroup(actor: JwtPayload, groupId: number) {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    const group = await this.groupsRepository.findOne({ where: { id: groupId } });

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

  async create(
    createUserGroupDto: CreateUserGroupDto,
    actor: JwtPayload,
  ): Promise<UserGroup> {
    // A associação herda a autorização da rede a que o grupo pertence.
    await this.assertCanManageGroup(actor, createUserGroupDto.groupId);

    const existing = await this.userGroupsRepository.findOne({
      where: {
        userId: createUserGroupDto.userId,
        groupId: createUserGroupDto.groupId,
      },
    });

    if (existing) {
      throw new BadRequestException("Utilizador já pertence a este grupo");
    }

    const userGroup = this.userGroupsRepository.create(createUserGroupDto);
    const savedUserGroup = await this.userGroupsRepository.save(userGroup);
    await this.eventLogsService.logAudit({
      source: "user-groups",
      userId: actor.sub,
      groupId: savedUserGroup.groupId,
      message: `Utilizador ${actor.sub} adicionou utilizador ${savedUserGroup.userId} ao grupo ${savedUserGroup.groupId}`,
    });

    return savedUserGroup;
  }

  async findAll(): Promise<UserGroup[]> {
    return this.userGroupsRepository.find({
      relations: ["group", "user"],
    });
  }

  async findAllForActor(actor: JwtPayload): Promise<UserGroup[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findAll();
    }

    if (actor.role === UserRole.USER) {
      return this.findByUser(actor.sub);
    }

    return this.userGroupsRepository
      .createQueryBuilder("userGroup")
      .leftJoinAndSelect("userGroup.group", "group")
      .leftJoinAndSelect("userGroup.user", "user")
      .innerJoin("group.network", "network")
      .innerJoin("network.userNetworkRoles", "userNetworkRole")
      .where("userNetworkRole.userId = :userId", { userId: actor.sub })
      .andWhere("userNetworkRole.role = :role", { role: UserNetworkRoleType.MANAGER })
      .getMany();
  }

  async findByUser(userId: number): Promise<UserGroup[]> {
    return this.userGroupsRepository.find({
      where: { userId },
      relations: ["group", "user"],
    });
  }

  async findByUserForActor(userId: number, actor: JwtPayload): Promise<UserGroup[]> {
    if (actor.role === UserRole.ADMIN) {
      return this.findByUser(userId);
    }

    if (actor.role === UserRole.USER) {
      if (userId !== actor.sub) {
        throw new ForbiddenException("Sem permissao para consultar grupos deste utilizador");
      }

      return this.findByUser(userId);
    }

    const memberships = await this.findByUser(userId);
    const allowedMemberships: UserGroup[] = [];

    for (const membership of memberships) {
      const group = await this.groupsRepository.findOne({ where: { id: membership.groupId } });

      if (
        group &&
        (await this.userNetworkRolesService.isManagerForNetwork(actor.sub, group.networkId))
      ) {
        allowedMemberships.push(membership);
      }
    }

    return allowedMemberships;
  }

  async findByGroup(groupId: number): Promise<UserGroup[]> {
    return this.userGroupsRepository.find({
      where: { groupId },
      relations: ["user", "group"],
    });
  }

  async findByGroupForActor(groupId: number, actor: JwtPayload): Promise<UserGroup[]> {
    await this.assertCanViewGroup(actor, groupId);
    return this.findByGroup(groupId);
  }

  async findOne(userId: number, groupId: number): Promise<UserGroup | null> {
    return this.userGroupsRepository.findOne({
      where: { userId, groupId },
      relations: ["group", "user"],
    });
  }

  async findOneForActor(
    userId: number,
    groupId: number,
    actor: JwtPayload,
  ): Promise<UserGroup | null> {
    if (actor.role === UserRole.USER) {
      if (userId !== actor.sub) {
        throw new ForbiddenException("Sem permissao para consultar este grupo");
      }

      return this.findOne(userId, groupId);
    }

    await this.assertCanViewGroup(actor, groupId);
    return this.findOne(userId, groupId);
  }

  async isUserMember(userId: number, groupId: number): Promise<boolean> {
    const userGroup = await this.findOne(userId, groupId);
    return !!userGroup;
  }

  async remove(userId: number, groupId: number, actor: JwtPayload) {
    // A remoção é auditada mesmo sendo uma relação composta sem identificador próprio.
    await this.assertCanManageGroup(actor, groupId);
    await this.userGroupsRepository.delete({ userId, groupId });
    await this.eventLogsService.logAudit({
      source: "user-groups",
      userId: actor.sub,
      groupId,
      message: `Utilizador ${actor.sub} removeu utilizador ${userId} do grupo ${groupId}`,
    });

    return { deleted: true, message: "Utilizador removido do grupo" };
  }
}
