/**
 * Gere criação, invalidação, expiração e atividade das sessões autenticadas.
 */
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { LessThan, Repository } from "typeorm";
import { Session } from "./session.entity";
import { User } from "../users/user.entity";

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    private readonly configService: ConfigService,
  ) {}

  async createSession(userId: number, token: string, expiresAt: Date) {
    const session = this.sessionRepository.create({
      userId,
      token,
      expiresAt,
      isActive: true,
    });

    return this.sessionRepository.save(session);
  }

  async invalidatePreviousSessions(userId: number) {
    // Impede que tokens anteriores continuem válidos depois de um novo login.
    await this.sessionRepository.update(
      { userId, isActive: true },
      { isActive: false },
    );
  }

  async getActiveSession(userId: number, token: string) {
    return this.sessionRepository.findOne({
      where: {
        userId,
        token,
        isActive: true,
      },
    });
  }

  async validateSession(userId: number, token: string): Promise<boolean> {
    // A validação também atualiza atividade para suportar expiração por inatividade.
    await this.expireStaleSessions();

    const session = await this.sessionRepository.findOne({
      where: {
        userId,
        token,
        isActive: true,
      },
    });

    if (!session) {
      return false;
    }

    if (new Date() > session.expiresAt) {
      await this.sessionRepository.update(session.id, { isActive: false });
      return false;
    }

    if (session.updatedAt < this.getIdleCutoffDate()) {
      await this.sessionRepository.update(session.id, { isActive: false });
      return false;
    }

    await this.sessionRepository.update(session.id, { updatedAt: new Date() });

    return true;
  }

  async invalidateSession(userId: number, token: string) {
    await this.sessionRepository.update(
      { userId, token },
      { isActive: false },
    );
  }

  async cleanupExpiredSessions() {
    const now = new Date();
    await this.sessionRepository.delete({
      expiresAt: LessThan(now),
    });
  }

  async findActiveSessions() {
    await this.expireStaleSessions();
    const now = new Date();
    const idleCutoff = this.getIdleCutoffDate();

    return this.sessionRepository
      .createQueryBuilder("session")
      .leftJoin(User, "user", "user.id = session.userId")
      .select([
        "session.id AS id",
        "session.userId AS userId",
        "session.expiresAt AS expiresAt",
        "session.createdAt AS createdAt",
        "session.updatedAt AS updatedAt",
        "user.name AS userName",
        "user.email AS userEmail",
        "user.role AS userRole",
      ])
      .where("session.isActive = :isActive", { isActive: true })
      .andWhere("session.expiresAt > :now", { now })
      .andWhere("session.updatedAt >= :idleCutoff", { idleCutoff })
      .orderBy("session.updatedAt", "DESC")
      .getRawMany();
  }

  private async expireStaleSessions() {
    // Marca sessões inativas sem as apagar, preservando o histórico operacional.
    const now = new Date();
    await this.sessionRepository.update(
      { expiresAt: LessThan(now), isActive: true },
      { isActive: false },
    );
    await this.sessionRepository.update(
      { updatedAt: LessThan(this.getIdleCutoffDate()), isActive: true },
      { isActive: false },
    );
  }

  private getIdleCutoffDate() {
    return new Date(Date.now() - this.getIdleTimeoutMs());
  }

  private getIdleTimeoutMs() {
    const minutes = Number(
      this.configService.get<string>("SESSION_IDLE_TIMEOUT_MINUTES", "15"),
    );
    const safeMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 15;

    return safeMinutes * 60 * 1000;
  }
}
