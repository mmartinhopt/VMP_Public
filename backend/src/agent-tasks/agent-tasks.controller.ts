/**
 * Expõe consulta administrativa, detalhe e repetição de tarefas dos agents.
 */
import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { Roles } from "../auth/roles.decorator";
import { UserRole } from "../users/user.entity";
import { AgentTasksService } from "./agent-tasks.service";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";

type AuthenticatedRequest = Request & { user: JwtPayload };

@Controller("agent-tasks")
export class AgentTasksController {
  constructor(private readonly agentTasksService: AgentTasksService) {}

  @Get()
  @Roles(UserRole.ADMIN)
  async findAll(
    @Query("status") status?: string,
    @Query("serverId") serverId?: string,
    @Query("type") type?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    return this.agentTasksService.findAll({
      status,
      serverId,
      type,
      page,
      limit,
      startDate,
      endDate,
    });
  }

  @Get(":id")
  @Roles(UserRole.ADMIN)
  async findOne(@Param("id", ParseIntPipe) id: number) {
    return this.agentTasksService.findOne(id);
  }

  @Post(":id/retry")
  @Roles(UserRole.ADMIN)
  async retry(
    @Param("id", ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agentTasksService.retry(id, request.user);
  }
}
