/**
 * Grava e consulta eventos, enriquecendo referências técnicas com nomes legíveis.
 */
import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Request } from "express";
import { Repository } from "typeorm";
import { EventLog } from "./event-log.entity";
import { Group } from "../groups/group.entity";
import { Network } from "../networks/network.entity";
import { Peer } from "../peers/peer.entity";
import { Server } from "../servers/server.entity";
import { User } from "../users/user.entity";

type LogLevel = "info" | "warn" | "error";

type EventLogPayload = {
  level: LogLevel;
  message: string;
  request: Request;
};

type AuditLogPayload = {
  source: string;
  message: string;
  level?: LogLevel;
  userId?: number | null;
  serverId?: number | null;
  networkId?: number | null;
  groupId?: number | null;
  peerId?: number | null;
};

type FindEventLogsQuery = {
  page?: string;
  limit?: string;
  level?: string;
  source?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
};

type EntityIds = Pick<
  EventLog,
  "userId" | "serverId" | "networkId" | "groupId" | "peerId"
>;

type EntityLabels = {
  user: string | null;
  server: string | null;
  network: string | null;
  group: string | null;
  peer: string | null;
};

@Injectable()
export class EventLogsService {
  private readonly logger = new Logger(EventLogsService.name);

  constructor(
    @InjectRepository(EventLog)
    private readonly eventLogsRepository: Repository<EventLog>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Server)
    private readonly serversRepository: Repository<Server>,
    @InjectRepository(Network)
    private readonly networksRepository: Repository<Network>,
    @InjectRepository(Group)
    private readonly groupsRepository: Repository<Group>,
    @InjectRepository(Peer)
    private readonly peersRepository: Repository<Peer>,
  ) {}

  async logRequest({ level, message, request }: EventLogPayload) {
    // Uma falha no registo de atividade nunca deve interromper o pedido funcional.
    try {
      const entityIds: EntityIds = {
        userId:
          this.getAuthenticatedUserId(request) ??
          this.getNumericValue(request, "userId"),
        serverId: this.getNumericValue(request, "serverId"),
        networkId: this.getNumericValue(request, "networkId"),
        groupId: this.getNumericValue(request, "groupId"),
        peerId: this.getNumericValue(request, "peerId"),
      };
      const log = this.eventLogsRepository.create({
        source: this.getSource(request),
        level,
        // A mensagem gravada fica imutavel; o enriquecimento acontece apenas na leitura.
        message: message.slice(0, 65535),
        ...entityIds,
      });

      await this.eventLogsRepository.save(log);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`Falha ao gravar event_log: ${errorMessage}`);
    }
  }

  async logAudit({
    source,
    message,
    level = "info",
    userId = null,
    serverId = null,
    networkId = null,
    groupId = null,
    peerId = null,
  }: AuditLogPayload) {
    // Os eventos explícitos identificam o ator e a operação para facilitar auditorias posteriores.
    try {
      const entityIds: EntityIds = {
        userId,
        serverId,
        networkId,
        groupId,
        peerId,
      };
      const log = this.eventLogsRepository.create({
        source: source.slice(0, 20),
        level,
        // A mensagem gravada fica imutavel; o enriquecimento acontece apenas na leitura.
        message: message.slice(0, 65535),
        ...entityIds,
      });

      await this.eventLogsRepository.save(log);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`Falha ao gravar audit event_log: ${errorMessage}`);
    }
  }

  async findAll(query: FindEventLogsQuery) {
    const page = this.getPositiveInteger(query.page, 1);
    const limit = Math.min(this.getPositiveInteger(query.limit, 20), 100);
    const offset = (page - 1) * limit;
    const builder = this.eventLogsRepository
      .createQueryBuilder("eventLog")
      .orderBy("eventLog.createdAt", "DESC")
      .addOrderBy("eventLog.id", "DESC")
      .skip(offset)
      .take(limit);

    if (query.level) {
      builder.andWhere("eventLog.level = :level", {
        level: query.level.slice(0, 10),
      });
    }

    if (query.source) {
      builder.andWhere("eventLog.source = :source", {
        source: query.source.slice(0, 20),
      });
    }

    if (query.search) {
      builder.andWhere("eventLog.message LIKE :search", {
        search: `%${query.search.slice(0, 100)}%`,
      });
    }

    const startDate = this.getDateValue(query.startDate);
    if (startDate) {
      builder.andWhere("eventLog.createdAt >= :startDate", { startDate });
    }

    const endDate = this.getDateValue(query.endDate);
    if (endDate) {
      builder.andWhere("eventLog.createdAt <= :endDate", { endDate });
    }

    const [items, total] = await builder.getManyAndCount();
    const enrichedItems = await Promise.all(
      items.map(async (item) => {
        const entityLabels = await this.buildEntityLabels(item);

        return {
          ...item,
          message: await this.enrichMessage(item.message, item),
          entityLabels,
        };
      }),
    );

    return {
      items: enrichedItems,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  private async enrichMessage(
    message: string,
    entityIds: EntityIds,
  ) {
    const messageWithoutContext = message.split(" | Contexto: ")[0];
    return this.enrichInlineReferences(messageWithoutContext, entityIds);
  }

  private async buildEntityLabels(entityIds: EntityIds): Promise<EntityLabels> {
    const [user, server, network, group, peer] = await Promise.all([
      this.findEntityLabel(entityIds.userId, this.usersRepository, (entity) => entity.name || entity.email),
      this.findEntityLabel(entityIds.serverId, this.serversRepository, (entity) => entity.name),
      this.findEntityLabel(entityIds.networkId, this.networksRepository, (entity) => entity.name),
      this.findEntityLabel(entityIds.groupId, this.groupsRepository, (entity) => entity.name),
      this.findEntityLabel(entityIds.peerId, this.peersRepository, (entity) => entity.name),
    ]);

    return { user, server, network, group, peer };
  }

  private async enrichInlineReferences(message: string, entityIds: EntityIds) {
    // Substitui identificadores técnicos conhecidos por referências legíveis no histórico.
    let enriched = message;
    const labels = await this.buildEntityLabels(entityIds);

    if (labels.user && entityIds.userId) {
      enriched = this.replaceKnownEntityReference(
        enriched,
        /\b([Uu]tilizador|[Uu]ser)\s+(\d+)\b(?!\s*(?:\(|"))/g,
        entityIds.userId,
        labels.user,
      );
    }

    if (labels.server && entityIds.serverId) {
      enriched = this.replaceKnownEntityReference(
        enriched,
        /\b([Ss]ervidor)\s+(\d+)\b(?!\s*(?:\(|"))/g,
        entityIds.serverId,
        labels.server,
      );
    }

    if (labels.network && entityIds.networkId) {
      enriched = this.replaceKnownEntityReference(
        enriched,
        /\b([Rr]ede)\s+(\d+)\b(?!\s*(?:\(|"))/g,
        entityIds.networkId,
        labels.network,
      );
    }

    if (labels.group && entityIds.groupId) {
      enriched = this.replaceKnownEntityReference(
        enriched,
        /\b([Gg]rupo)\s+(\d+)\b(?!\s*(?:\(|"))/g,
        entityIds.groupId,
        labels.group,
      );
    }

    if (labels.peer && entityIds.peerId) {
      enriched = this.replaceKnownEntityReference(
        enriched,
        /\b([Pp]eer)\s+(\d+)\b(?!\s*(?:\(|"))/g,
        entityIds.peerId,
        labels.peer,
      );
    }

    enriched = await this.replaceEntityReferences(
      enriched,
      /\b([Uu]tilizador|[Uu]ser|[Mm]anager)\s+(\d+)\b(?!\s*(?:\(|"))/g,
      this.usersRepository,
      (entity) => entity.name || entity.email,
    );
    enriched = await this.replaceEntityReferences(
      enriched,
      /\b([Ss]ervidor)\s+(\d+)\b(?!\s*(?:\(|"))/g,
      this.serversRepository,
      (entity) => entity.name,
    );
    enriched = await this.replaceEntityReferences(
      enriched,
      /\b([Rr]ede)\s+(\d+)\b(?!\s*(?:\(|"))/g,
      this.networksRepository,
      (entity) => entity.name,
    );
    enriched = await this.replaceEntityReferences(
      enriched,
      /\b([Gg]rupo)\s+(\d+)\b(?!\s*(?:\(|"))/g,
      this.groupsRepository,
      (entity) => entity.name,
    );
    enriched = await this.replaceEntityReferences(
      enriched,
      /\b([Pp]eer)\s+(\d+)\b(?!\s*(?:\(|"))/g,
      this.peersRepository,
      (entity) => entity.name,
    );

    return enriched;
  }

  private replaceKnownEntityReference(
    message: string,
    pattern: RegExp,
    expectedId: number,
    label: string,
  ) {
    return message.replace(pattern, (match, entityName: string, rawId: string) => {
      const id = Number(rawId);
      return id === expectedId ? `${entityName} ${label}` : match;
    });
  }

  private async replaceEntityReferences<T extends { id: number }>(
    message: string,
    pattern: RegExp,
    repository: Repository<T>,
    getName: (entity: T) => string | null | undefined,
  ) {
    const ids = [...message.matchAll(pattern)]
      .map((match) => Number(match[2]))
      .filter((id) => Number.isInteger(id) && id > 0);
    const uniqueIds = [...new Set(ids)];

    if (uniqueIds.length === 0) return message;

    const labels = new Map<number, string>();
    await Promise.all(
      uniqueIds.map(async (id) => {
        const label = await this.findEntityLabel(id, repository, getName);
        if (label) labels.set(id, label);
      }),
    );

    return message.replace(pattern, (match, entityName: string, rawId: string) => {
      const id = Number(rawId);
      const label = labels.get(id);
      return label ? `${entityName} ${label}` : match;
    });
  }

  private async findEntityLabel<T extends { id: number }>(
    id: number | null,
    repository: Repository<T>,
    getName: (entity: T) => string | null | undefined,
  ) {
    if (!id) return null;

    const entity = await repository.findOne({ where: { id } as any });
    const name = entity ? getName(entity)?.trim() : null;

    return `${id} (${name || "indefinido"})`;
  }

  private getSource(request: Request) {
    const [resource] = request.path.split("/").filter(Boolean);
    return (resource || "api").slice(0, 20);
  }

  private getAuthenticatedUserId(request: Request) {
    const user = request.user as { sub?: unknown } | undefined;
    const numericValue = Number(user?.sub);

    return Number.isInteger(numericValue) && numericValue > 0
      ? numericValue
      : null;
  }

  private getNumericValue(request: Request, key: string) {
    const value =
      request.params[key] ??
      this.getIdFromResourceParam(request, key) ??
      this.getBodyValue(request, key);

    const numericValue = Number(value);
    return Number.isInteger(numericValue) && numericValue > 0
      ? numericValue
      : null;
  }

  private getIdFromResourceParam(request: Request, key: string) {
    const [resource] = request.path.split("/").filter(Boolean);
    const id = request.params.id;

    if (!id) return null;

    const resourceByKey: Record<string, string> = {
      userId: "users",
      serverId: "servers",
      networkId: "networks",
      groupId: "groups",
      peerId: "peers",
    };

    return resourceByKey[key] === resource ? id : null;
  }

  private getBodyValue(request: Request, key: string) {
    const body = request.body as Record<string, unknown> | undefined;
    return body?.[key];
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
