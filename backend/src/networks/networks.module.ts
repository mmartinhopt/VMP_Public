/**
 * Regista persistência e regras de negócio das redes WireGuard.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { NetworksController } from "./networks.controller";
import { NetworksService } from "./networks.service";
import { Network } from "./network.entity";
import { Server } from "../servers/server.entity";
import { Group } from "../groups/group.entity";
import { Peer } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { UserNetworkRole } from "../user-network-roles/user-network-role.entity";
import { AgentTask } from "../agent/agent-task.entity";
import { UserNetworkRolesModule } from "../user-network-roles/user-network-roles.module";
import { EventLogsModule } from "../event-logs/event-logs.module";
import { ServersModule } from "../servers/servers.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Network,
      Server,
      Group,
      Peer,
      UserGroup,
      UserNetworkRole,
      AgentTask,
    ]),
    UserNetworkRolesModule,
    EventLogsModule,
    ServersModule,
  ],
  controllers: [NetworksController],
  providers: [NetworksService],
  exports: [NetworksService],
})
export class NetworksModule {}
