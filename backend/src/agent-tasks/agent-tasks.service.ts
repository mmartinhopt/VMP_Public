/**
 * Consulta, pagina e repete tarefas, garantindo que o servidor pode recebê-las.
 */
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AgentTask, AgentTaskStatus } from "../agent/agent-task.entity";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { EventLogsService } from "../event-logs/event-logs.service";
import { AgentStatus, Server } from "../servers/server.entity";
import { ServerPresenceService } from "../servers/server-presence.service";

type AgentTasksQuery = {
  status?: string;
  serverId?: string;
  type?: string;
  page?: string;
  limit?: string;
  startDate?: string;
  endDate?: string;
};

@Injectable()
export class AgentTasksService {
  constructor(
    @InjectRepository(AgentTask)
    private readonly agentTasksRepository: Repository<AgentTask>,
    @InjectRepository(Server)
    private readonly serversRepository: Repository<Server>,
    private readonly eventLogsService: EventLogsService,
    private readonly serverPresenceService: ServerPresenceService,
  ) {}

  async findAll(query: AgentTasksQuery) {
    // Constrói filtros opcionais sem perder paginação nem ordenação cronológica.
    const page = this.getPositiveInteger(query.page, 1);
    const limit = Math.min(this.getPositiveInteger(query.limit, 20), 100);
    const offset = (page - 1) * limit;

    const builder = this.agentTasksRepository
      .createQueryBuilder("task")
      .leftJoinAndSelect("task.server", "server")
      .leftJoinAndSelect("task.network", "network")
      .leftJoinAndSelect("task.group", "group")
      .leftJoinAndSelect("task.peer", "peer")
      .orderBy("task.createdAt", "DESC")
      .addOrderBy("task.id", "DESC")
      .skip(offset)
      .take(limit);

    if (query.status) {
      builder.andWhere("task.status = :status", { status: query.status });
    }

    if (query.serverId) {
      const serverId = Number(query.serverId);
      if (Number.isInteger(serverId) && serverId > 0) {
        builder.andWhere("task.serverId = :serverId", { serverId });
      }
    }

    if (query.type) {
      builder.andWhere("task.type = :type", { type: query.type });
    }

    const startDate = this.getDateValue(query.startDate);
    if (startDate) {
      builder.andWhere("task.createdAt >= :startDate", { startDate });
    }

    const endDate = this.getDateValue(query.endDate);
    if (endDate) {
      builder.andWhere("task.createdAt <= :endDate", { endDate });
    }

    const [items, total] = await builder.getManyAndCount();

    return {
      items: items.map((task) => ({
        id: task.id,
        type: task.type,
        status: task.status,
        serverId: task.serverId,
        serverName: task.server?.name ?? null,
        networkId: task.networkId,
        networkName: task.network?.name ?? null,
        groupId: task.groupId,
        groupName: task.group?.name ?? null,
        peerId: task.peerId,
        peerName: task.peer?.name ?? null,
        payload: task.payload,
        result: task.result,
        error: task.error,
        requestedByUserId: task.requestedByUserId,
        createdAt: task.createdAt,
        completedAt: task.completedAt,
      })),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: number) {
    const task = await this.agentTasksRepository.findOne({ where: { id } });
    if (!task) {
      throw new NotFoundException("Task não encontrada");
    }

    return task;
  }

  async retry(id: number, actor: JwtPayload) {
    // A repetição cria uma nova tarefa e preserva a tentativa original para auditoria.
    const task = await this.agentTasksRepository.findOne({ where: { id } });

    if (!task) {
      throw new NotFoundException("Task não encontrada");
    }

    if (task.status === AgentTaskStatus.PENDING) {
      return task;
    }

    if (task.status === AgentTaskStatus.SUCCESS) {
      throw new BadRequestException("Task já foi concluída com sucesso");
    }

    await this.assertServerCanReceiveAgentTask(task.serverId);

    task.status = AgentTaskStatus.PENDING;
    task.error = null;
    task.result = null;
    task.completedAt = null;
    task.requestedByUserId = actor.sub;

    const saved = await this.agentTasksRepository.save(task);

    await this.eventLogsService.logAudit({
      source: "agent",
      userId: actor.sub,
      serverId: task.serverId,
      networkId: task.networkId ?? null,
      groupId: task.groupId ?? null,
      peerId: task.peerId ?? null,
      message: `Utilizador ${actor.sub} reexecutou task ${task.type} (${task.id})`,
    });

    return saved;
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

  private getPositiveInteger(value: string | undefined, fallback: number) {
    const numericValue = Number(value);

    return Number.isInteger(numericValue) && numericValue > 0
      ? numericValue
      : fallback;
  }

  private getDateValue(value: string | undefined) {
    if (!value) return null;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
}
