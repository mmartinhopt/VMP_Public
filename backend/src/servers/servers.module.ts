/**
 * Regista persistência, presença e regras de negócio dos servidores.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Server } from "./server.entity";
import { Network } from "../networks/network.entity";
import { Group } from "../groups/group.entity";
import { Peer } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { UserNetworkRole } from "../user-network-roles/user-network-role.entity";
import { ServersController } from "./servers.controller";
import { ServersService } from "./servers.service";
import { ServerPresenceService } from "./server-presence.service";
import { EventLogsModule } from "../event-logs/event-logs.module";
import { SettingsModule } from "../settings/settings.module";
import { AgentTask } from "../agent/agent-task.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([Server, Network, Group, Peer, UserGroup, UserNetworkRole, AgentTask]),
    EventLogsModule,
    SettingsModule,
  ],
  controllers: [ServersController],
  providers: [ServersService, ServerPresenceService],
  exports: [ServersService, ServerPresenceService],
})
export class ServersModule {}
