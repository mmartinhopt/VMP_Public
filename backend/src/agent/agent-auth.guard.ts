/**
 * Autentica agents através do secret próprio de cada servidor.
 */
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Request } from "express";
import { AgentService } from "./agent.service";
import { Server } from "../servers/server.entity";

export type AgentRequest = Request & { agentServer?: Server };

@Injectable()
export class AgentAuthGuard implements CanActivate {
  constructor(private readonly agentService: AgentService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AgentRequest>();
    const authHeader = request.headers.authorization ?? "";

    if (!authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing agent token");
    }

    const secret = authHeader.slice("Bearer ".length).trim();
    if (!secret) {
      throw new UnauthorizedException("Missing agent token");
    }

    request.agentServer = await this.agentService.authenticateAgent(secret);
    return true;
  }
}
