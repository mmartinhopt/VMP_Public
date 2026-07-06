/**
 * Regista o domínio das associações entre utilizadores e grupos.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserGroup } from "./user-group.entity";
import { UserGroupsService } from "./user-groups.service";
import { UserGroupsController } from "./user-groups.controller";
import { Group } from "../groups/group.entity";
import { UserNetworkRolesModule } from "../user-network-roles/user-network-roles.module";
import { EventLogsModule } from "../event-logs/event-logs.module";

@Module({
  imports: [TypeOrmModule.forFeature([UserGroup, Group]), UserNetworkRolesModule, EventLogsModule],
  providers: [UserGroupsService],
  controllers: [UserGroupsController],
  exports: [UserGroupsService],
})
export class UserGroupsModule {}
