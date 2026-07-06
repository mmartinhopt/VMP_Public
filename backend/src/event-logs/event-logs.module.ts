/**
 * Centraliza persistência, enriquecimento e captura automática de eventos.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { EventLogsController } from "./event-logs.controller";
import { EventLog } from "./event-log.entity";
import { EventLogsService } from "./event-logs.service";
import { Group } from "../groups/group.entity";
import { Network } from "../networks/network.entity";
import { Peer } from "../peers/peer.entity";
import { Server } from "../servers/server.entity";
import { User } from "../users/user.entity";

@Module({
  imports: [TypeOrmModule.forFeature([EventLog, Group, Network, Peer, Server, User])],
  controllers: [EventLogsController],
  providers: [EventLogsService],
  exports: [EventLogsService],
})
export class EventLogsModule {}
