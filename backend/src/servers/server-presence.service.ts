/**
 * Atualiza periodicamente a presença dos servidores a partir do último contacto do agent.
 */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AgentTask, AgentTaskStatus } from "../agent/agent-task.entity";
import { AgentStatus, Server } from "./server.entity";

const AGENT_OFFLINE_AFTER_MS = 60_000;
const PRESENCE_SWEEP_INTERVAL_MS = 10_000;

@Injectable()
export class ServerPresenceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ServerPresenceService.name);
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(Server)
    private readonly serversRepository: Repository<Server>,
    @InjectRepository(AgentTask)
    private readonly agentTasksRepository: Repository<AgentTask>,
  ) {}

  onModuleInit() {
    this.sweepTimer = setInterval(() => {
      void this.markStaleServersOffline().catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Falha ao atualizar presença dos servidores: ${message}`);
      });
    }, PRESENCE_SWEEP_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  async markStaleServersOffline() {
    // A ausência prolongada de sincronização transforma presença incerta num estado offline.
    const cutoff = this.getOfflineCutoff();
    const staleServerIds = await this.serversRepository
      .createQueryBuilder("server")
      .select("server.id", "id")
      .where("server.agentStatus != :offline", { offline: AgentStatus.OFFLINE })
      .andWhere("(server.lastSeenAt IS NULL OR server.lastSeenAt < :cutoff)", { cutoff })
      .getRawMany<{ id: number | string }>();

    const serverIds = staleServerIds.map((server) => Number(server.id));
    if (serverIds.length === 0) {
      return;
    }

    await this.serversRepository
      .createQueryBuilder()
      .update(Server)
      .set({ agentStatus: AgentStatus.OFFLINE })
      .where("id IN (:...serverIds)", { serverIds })
      .execute();

    await this.failPendingTasksForServers(serverIds);
  }

  async refreshServerStatus(server: Server) {
    if (!this.isStale(server)) {
      return server;
    }

    await this.serversRepository.update(server.id, {
      agentStatus: AgentStatus.OFFLINE,
    });
    await this.failPendingTasksForServers([server.id]);
    server.agentStatus = AgentStatus.OFFLINE;
    return server;
  }

  isStale(server: Server) {
    if (server.agentStatus === AgentStatus.OFFLINE) {
      return false;
    }

    if (!server.lastSeenAt) {
      return true;
    }

    return server.lastSeenAt.getTime() < this.getOfflineCutoff().getTime();
  }

  private getOfflineCutoff() {
    return new Date(Date.now() - AGENT_OFFLINE_AFTER_MS);
  }

  private async failPendingTasksForServers(serverIds: number[]) {
    // Tarefas pendentes deixam de ser executáveis quando o respetivo agente fica offline.
    if (serverIds.length === 0) {
      return;
    }

    await this.agentTasksRepository
      .createQueryBuilder()
      .update(AgentTask)
      .set({
        status: AgentTaskStatus.FAILED,
        error: "Servidor offline: task cancelada automaticamente por falta de comunicação do agent",
        completedAt: new Date(),
      })
      .where("server_id IN (:...serverIds)", { serverIds })
      .andWhere("status = :pending", { pending: AgentTaskStatus.PENDING })
      .execute();
  }
}
