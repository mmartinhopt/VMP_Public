/**
 * Regista o domínio administrativo das tarefas enviadas aos agents.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AgentTask } from "../agent/agent-task.entity";
import { AgentTasksController } from "./agent-tasks.controller";
import { AgentTasksService } from "./agent-tasks.service";
import { EventLogsModule } from "../event-logs/event-logs.module";
import { Server } from "../servers/server.entity";
import { ServersModule } from "../servers/servers.module";

@Module({
  imports: [TypeOrmModule.forFeature([AgentTask, Server]), EventLogsModule, ServersModule],
  controllers: [AgentTasksController],
  providers: [AgentTasksService],
})
export class AgentTasksModule {}
