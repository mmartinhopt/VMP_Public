/**
 * Regista persistência e regras de negócio dos peers.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Peer } from "./peer.entity";
import { PeersService } from "./peers.service";
import { PeersController } from "./peers.controller";
import { Group } from "../groups/group.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { AgentTask } from "../agent/agent-task.entity";
import { Server } from "../servers/server.entity";
import { UserNetworkRolesModule } from "../user-network-roles/user-network-roles.module";
import { EventLogsModule } from "../event-logs/event-logs.module";
import { ServersModule } from "../servers/servers.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Peer, Group, UserGroup, AgentTask, Server]),
    UserNetworkRolesModule,
    EventLogsModule,
    ServersModule,
  ],
  providers: [PeersService],
  controllers: [PeersController],
  exports: [PeersService],
})
export class PeersModule {}
