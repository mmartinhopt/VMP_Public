/**
 * Processa sincronizações dos agents, métricas e resultados de tarefas.
 * Mantém os estados persistidos alinhados com a configuração realmente aplicada.
 */
import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, IsNull, Not } from "typeorm";
import { verify } from "argon2";
import { AgentTask, AgentTaskStatus, AgentTaskType } from "./agent-task.entity";
import { Server, AgentStatus } from "../servers/server.entity";
import { AgentSyncDto } from "./dto/agent-sync.dto";
import { AgentTaskResultDto } from "./dto/agent-task-result.dto";
import { Peer, PeerStatus } from "../peers/peer.entity";
import { Network, NetworkStatus } from "../networks/network.entity";
import { EventLogsService } from "../event-logs/event-logs.service";

@Injectable()
export class AgentService {
  constructor(
    @InjectRepository(Server)
    private readonly serversRepository: Repository<Server>,
    @InjectRepository(AgentTask)
    private readonly agentTasksRepository: Repository<AgentTask>,
    @InjectRepository(Peer)
    private readonly peersRepository: Repository<Peer>,
    @InjectRepository(Network)
    private readonly networksRepository: Repository<Network>,
    private readonly eventLogsService: EventLogsService,
  ) {}

  async authenticateAgent(secret: string): Promise<Server> {
    // O secret recebido é comparado com hashes; nunca é persistido em texto simples.
    const servers = await this.serversRepository.find({
      where: {
        agentActive: true,
        agentSecretHash: Not(IsNull()),
      },
    });

    for (const server of servers) {
      if (!server.agentSecretHash) continue;
      if (await verify(server.agentSecretHash, secret)) {
        return server;
      }
    }

    throw new UnauthorizedException("Invalid agent token");
  }

  async sync(server: Server, payload: AgentSyncDto) {
    // Cada sincronização atualiza presença, métricas e devolve trabalho ainda pendente.
    server.agentStatus = this.mapAgentStatus(payload.status);
    server.lastSeenAt = new Date();
    server.cpuPercent = this.clampPercent(payload.metrics.cpu);
    server.ramPercent = this.clampPercent(payload.metrics.ram);
    server.diskPercent = this.clampPercent(payload.metrics.disk);
    server.uptimeSeconds = payload.metrics.uptime;
    server.peerCount = payload.metrics.peerCount;
    server.peersOnline = payload.metrics.peersOnline;
    server.rxTotal = payload.metrics.rxTotal;
    server.txTotal = payload.metrics.txTotal;
    server.rxRateBps = payload.metrics.rxRateBps ?? 0;
    server.txRateBps = payload.metrics.txRateBps ?? 0;

    await this.serversRepository.save(server);
    await this.updatePeerMetrics(payload);

    const tasks = await this.agentTasksRepository.find({
      where: {
        serverId: server.id,
        status: AgentTaskStatus.PENDING,
      },
    });
    tasks.sort((left, right) => this.compareTasksForAgent(left, right));

    return {
      tasks: tasks.map((task) => ({
        id: task.id,
        type: task.type,
        networkId: task.networkId,
        groupId: task.groupId,
        peerId: task.peerId,
        payload: task.payload,
      })),
    };
  }

  async recordTaskResult(server: Server, taskId: number, payload: AgentTaskResultDto) {
    // Um agent só pode concluir tarefas pertencentes ao seu próprio servidor.
    const task = await this.agentTasksRepository.findOne({
      where: { id: taskId, serverId: server.id },
    });

    if (!task) {
      throw new NotFoundException("Task nao encontrada");
    }

    if (task.status !== AgentTaskStatus.PENDING) {
      return { status: task.status };
    }

    if (payload.status === "success" && payload.error) {
      throw new BadRequestException("Erro nao permitido quando status=success");
    }

    if (payload.status === "failed" && !payload.error) {
      throw new BadRequestException("Erro obrigatorio quando status=failed");
    }

    task.status = payload.status === "success" ? AgentTaskStatus.SUCCESS : AgentTaskStatus.FAILED;
    task.result = payload.result ?? null;
    task.error = payload.error ?? null;
    task.completedAt = new Date();

    await this.agentTasksRepository.save(task);
    await this.applyTaskSideEffects(task, task.status === AgentTaskStatus.SUCCESS);

    await this.eventLogsService.logAudit({
      source: "agent",
      serverId: server.id,
      networkId: task.networkId ?? null,
      groupId: task.groupId ?? null,
      peerId: task.peerId ?? null,
      message:
        task.status === AgentTaskStatus.SUCCESS
          ? `Agent confirmou sucesso da task ${task.type} (${task.id})`
          : `Agent reportou falha da task ${task.type} (${task.id}): ${task.error ?? "erro"}`,
    });

    return { status: task.status };
  }

  private mapAgentStatus(status: string): AgentStatus {
    if (status === AgentStatus.DEGRADED) return AgentStatus.DEGRADED;
    if (status === AgentStatus.OFFLINE) return AgentStatus.OFFLINE;
    return AgentStatus.ONLINE;
  }

  private clampPercent(value: number) {
    if (!Number.isFinite(value)) return 0;
    if (value < 0) return 0;
    if (value > 100) return 100;
    return value;
  }

  private async updatePeerMetrics(payload: AgentSyncDto) {
    // Converte contadores acumulados em deltas para manter totais coerentes.
    const peers = payload.networks?.flatMap((network) => network.peers ?? []) ?? [];
    if (peers.length === 0) return;

    await Promise.all(
      peers.map(async (peerMetrics) => {
        const peer = await this.peersRepository.findOne({
          where: { publicKey: peerMetrics.publicKey },
        });
        if (!peer) return;

        const previousRx = Number(peer.lastRxBytes ?? 0);
        const previousTx = Number(peer.lastTxBytes ?? 0);
        const currentRx = Number(peerMetrics.rxBytes ?? 0);
        const currentTx = Number(peerMetrics.txBytes ?? 0);
        const rxDelta = this.calculateTrafficDelta(previousRx, currentRx);
        const txDelta = this.calculateTrafficDelta(previousTx, currentTx);

        peer.rxBytes = Number(peer.rxBytes ?? 0) + rxDelta;
        peer.txBytes = Number(peer.txBytes ?? 0) + txDelta;
        peer.lastRxBytes = currentRx;
        peer.lastTxBytes = currentTx;
        peer.lastHandshakeAt =
          peerMetrics.latestHandshake > 0
            ? new Date(peerMetrics.latestHandshake * 1000)
            : null;
        peer.status = peerMetrics.online ? PeerStatus.ACTIVE : peer.status;

        await this.peersRepository.save(peer);
      }),
    );
  }

  private calculateTrafficDelta(previousValue: number, currentValue: number) {
    if (!Number.isFinite(currentValue) || currentValue < 0) return 0;
    if (!Number.isFinite(previousValue) || previousValue < 0) return currentValue;

    return currentValue >= previousValue
      ? currentValue - previousValue
      : currentValue;
  }

  private compareTasksForAgent(left: AgentTask, right: AgentTask) {
    const priorityDiff = this.getTaskPriority(left.type) - this.getTaskPriority(right.type);
    if (priorityDiff !== 0) return priorityDiff;

    const createdDiff = left.createdAt.getTime() - right.createdAt.getTime();
    if (createdDiff !== 0) return createdDiff;

    return Number(left.id) - Number(right.id);
  }

  private getTaskPriority(type: AgentTaskType) {
    switch (type) {
      case AgentTaskType.CREATE_NETWORK:
      case AgentTaskType.ENABLE_NETWORK:
      case AgentTaskType.SYNC_NETWORK:
      case AgentTaskType.RELOAD_NETWORK:
      case AgentTaskType.RESTART_NETWORK:
      case AgentTaskType.DISABLE_NETWORK:
      case AgentTaskType.DELETE_NETWORK:
        return 0;
      case AgentTaskType.CREATE_PEER:
      case AgentTaskType.ENABLE_PEER:
      case AgentTaskType.DISABLE_PEER:
      case AgentTaskType.DELETE_PEER:
        return 10;
      default:
        return 50;
    }
  }

  private async applyTaskSideEffects(task: AgentTask, success: boolean) {
    // O estado funcional só muda depois de o agent confirmar a aplicação real.
    await Promise.all([
      this.updatePeerStatus(task, success),
      this.updateNetworkStatus(task, success),
    ]);
  }

  private async updatePeerStatus(task: AgentTask, success: boolean) {
    if (!task.peerId) return;

    const peer = await this.peersRepository.findOne({ where: { id: task.peerId } });
    if (!peer) return;

    if (success) {
      const nextStatus = this.getPeerStatusForTask(task.type);
      if (nextStatus) {
        peer.status = nextStatus;
        await this.peersRepository.save(peer);
      }
      return;
    }

    if (task.type === AgentTaskType.CREATE_PEER) {
      peer.status = PeerStatus.FAILED;
      await this.peersRepository.save(peer);
    }
  }

  private getPeerStatusForTask(type: AgentTaskType) {
    switch (type) {
      case AgentTaskType.CREATE_PEER:
      case AgentTaskType.ENABLE_PEER:
        return PeerStatus.ACTIVE;
      case AgentTaskType.DISABLE_PEER:
        return PeerStatus.DISABLED;
      case AgentTaskType.DELETE_PEER:
        return PeerStatus.REVOKED;
      default:
        return null;
    }
  }

  private async updateNetworkStatus(task: AgentTask, success: boolean) {
    if (!task.networkId) return;

    const network = await this.networksRepository.findOne({
      where: { id: task.networkId },
    });
    if (!network) return;

    if (success) {
      switch (task.type) {
        case AgentTaskType.CREATE_NETWORK:
        case AgentTaskType.ENABLE_NETWORK:
        case AgentTaskType.SYNC_NETWORK:
        case AgentTaskType.RELOAD_NETWORK:
        case AgentTaskType.RESTART_NETWORK:
          network.status = NetworkStatus.ACTIVE;
          break;
        case AgentTaskType.DISABLE_NETWORK:
        case AgentTaskType.DELETE_NETWORK:
          network.status = NetworkStatus.DISABLED;
          break;
        default:
          return;
      }

      await this.networksRepository.save(network);
      return;
    }

    if (
      task.type === AgentTaskType.CREATE_NETWORK ||
      task.type === AgentTaskType.ENABLE_NETWORK ||
      task.type === AgentTaskType.SYNC_NETWORK
    ) {
      network.status = NetworkStatus.DISABLED;
      await this.networksRepository.save(network);
    }
  }
}
