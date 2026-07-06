/**
 * Recebe sincronizações dos agents e resultados das tarefas executadas.
 */
import { Body, Controller, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import { Public } from "../auth/public.decorator";
import { AgentAuthGuard } from "./agent-auth.guard";
import type { AgentRequest } from "./agent-auth.guard";
import { AgentService } from "./agent.service";
import { AgentSyncDto } from "./dto/agent-sync.dto";
import { AgentTaskResultDto } from "./dto/agent-task-result.dto";

@Controller("agent")
@Public()
@UseGuards(AgentAuthGuard)
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  @Post("sync")
  async sync(@Body() payload: AgentSyncDto, @Req() request: AgentRequest) {
    return this.agentService.sync(request.agentServer!, payload);
  }

  @Post("tasks/:taskId/result")
  async reportResult(
    @Param("taskId", ParseIntPipe) taskId: number,
    @Body() payload: AgentTaskResultDto,
    @Req() request: AgentRequest,
  ) {
    return this.agentService.recordTaskResult(request.agentServer!, taskId, payload);
  }
}
