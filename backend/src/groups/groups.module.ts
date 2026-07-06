/**
 * Regista persistência e regras de negócio dos grupos.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Group } from "./group.entity";
import { GroupsService } from "./groups.service";
import { GroupsController } from "./groups.controller";
import { Network } from "../networks/network.entity";
import { Peer } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { AgentTask } from "../agent/agent-task.entity";
import { Server } from "../servers/server.entity";
import { UserNetworkRolesModule } from "../user-network-roles/user-network-roles.module";
import { EventLogsModule } from "../event-logs/event-logs.module";
import { ServersModule } from "../servers/servers.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Group, Network, Peer, UserGroup, AgentTask, Server]),
    UserNetworkRolesModule,
    EventLogsModule,
    ServersModule,
  ],
  providers: [GroupsService],
  controllers: [GroupsController],
  exports: [GroupsService],
})
export class GroupsModule {}
