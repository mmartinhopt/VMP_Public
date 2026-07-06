/**
 * Regista o domínio das permissões de gestores sobre redes.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Network } from "../networks/network.entity";
import { User } from "../users/user.entity";
import { UserNetworkRole } from "./user-network-role.entity";
import { UserNetworkRolesController } from "./user-network-roles.controller";
import { UserNetworkRolesService } from "./user-network-roles.service";
import { EventLogsModule } from "../event-logs/event-logs.module";

@Module({
  imports: [TypeOrmModule.forFeature([UserNetworkRole, User, Network]), EventLogsModule],
  controllers: [UserNetworkRolesController],
  providers: [UserNetworkRolesService],
  exports: [UserNetworkRolesService],
})
export class UserNetworkRolesModule {}
