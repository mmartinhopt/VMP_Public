/**
 * Gere atribuições de gestores e impede relações incompatíveis ou duplicadas.
 */
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Network } from "../networks/network.entity";
import { User, UserRole } from "../users/user.entity";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { EventLogsService } from "../event-logs/event-logs.service";
import { CreateUserNetworkRoleDto } from "./dto/create-user-network-role.dto";
import { UserNetworkRole, UserNetworkRoleType } from "./user-network-role.entity";

@Injectable()
export class UserNetworkRolesService {
  constructor(
    @InjectRepository(UserNetworkRole)
    private readonly userNetworkRolesRepository: Repository<UserNetworkRole>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Network)
    private readonly networksRepository: Repository<Network>,
    private readonly eventLogsService: EventLogsService,
  ) {}

  async create(createUserNetworkRoleDto: CreateUserNetworkRoleDto, actor?: JwtPayload) {
    // Apenas gestores globais podem receber responsabilidade limitada a uma rede.
    const role = createUserNetworkRoleDto.role ?? UserNetworkRoleType.MANAGER;

    const user = await this.usersRepository.findOne({
      where: { id: createUserNetworkRoleDto.userId },
    });

    if (!user) {
      throw new NotFoundException("Utilizador nao encontrado");
    }

    if (role !== UserNetworkRoleType.MANAGER) {
      throw new BadRequestException("Role de network invalida");
    }

    if (user.role !== UserRole.MANAGER) {
      throw new BadRequestException("Apenas utilizadores com role manager podem gerir redes");
    }

    const network = await this.networksRepository.findOne({
      where: { id: createUserNetworkRoleDto.networkId },
    });

    if (!network) {
      throw new NotFoundException("Rede nao encontrada");
    }

    const existing = await this.userNetworkRolesRepository.findOne({
      where: {
        userId: createUserNetworkRoleDto.userId,
        networkId: createUserNetworkRoleDto.networkId,
        role,
      },
    });

    if (existing) {
      throw new BadRequestException("Manager ja atribuido a esta rede");
    }

    const userNetworkRole = this.userNetworkRolesRepository.create({
      ...createUserNetworkRoleDto,
      role,
    });
    const savedRole = await this.userNetworkRolesRepository.save(userNetworkRole);
    await this.eventLogsService.logAudit({
      source: "network-roles",
      userId: actor?.sub ?? null,
      networkId: savedRole.networkId,
      message: actor
        ? `Utilizador ${actor.sub} atribuiu manager ${savedRole.userId} a rede ${savedRole.networkId}`
        : `Manager ${savedRole.userId} atribuido a rede ${savedRole.networkId}`,
    });

    return savedRole;
  }

  findAll() {
    return this.userNetworkRolesRepository.find({
      relations: ["user", "network", "network.server"],
      order: { userId: "ASC", networkId: "ASC" },
    });
  }

  findByUser(userId: number) {
    return this.userNetworkRolesRepository.find({
      where: { userId },
      relations: ["network", "network.server"],
      order: { networkId: "ASC" },
    });
  }

  findByNetwork(networkId: number) {
    return this.userNetworkRolesRepository.find({
      where: { networkId },
      relations: ["user"],
      order: { userId: "ASC" },
    });
  }

  async isManagerForNetwork(userId: number, networkId: number) {
    // Esta verificação centraliza a autorização reutilizada pelos módulos da rede.
    const assignment = await this.userNetworkRolesRepository.findOne({
      where: { userId, networkId, role: UserNetworkRoleType.MANAGER },
    });

    return !!assignment;
  }

  async remove(userId: number, networkId: number, actor?: JwtPayload) {
    await this.userNetworkRolesRepository.delete({
      userId,
      networkId,
      role: UserNetworkRoleType.MANAGER,
    });
    await this.eventLogsService.logAudit({
      source: "network-roles",
      userId: actor?.sub ?? null,
      networkId,
      message: actor
        ? `Utilizador ${actor.sub} removeu manager ${userId} da rede ${networkId}`
        : `Manager ${userId} removido da rede ${networkId}`,
    });

    return { deleted: true, message: "Manager removido da rede" };
  }
}
