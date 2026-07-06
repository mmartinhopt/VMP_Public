/**
 * Reúne autenticação, sincronização e persistência das tarefas dos agents.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AgentController } from "./agent.controller";
import { AgentService } from "./agent.service";
import { AgentTask } from "./agent-task.entity";
import { Server } from "../servers/server.entity";
import { Peer } from "../peers/peer.entity";
import { Network } from "../networks/network.entity";
import { EventLogsModule } from "../event-logs/event-logs.module";
import { AgentAuthGuard } from "./agent-auth.guard";
import { Group } from "../groups/group.entity";

@Module({
  imports: [TypeOrmModule.forFeature([AgentTask, Server, Peer, Network, Group]), EventLogsModule],
  controllers: [AgentController],
  providers: [AgentService, AgentAuthGuard],
})
export class AgentModule {}
