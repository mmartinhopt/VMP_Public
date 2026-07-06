/**
 * Regista persistência e regras de negócio dos utilizadores.
 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";
import { User } from "./user.entity";
import { EventLogsModule } from "../event-logs/event-logs.module";

@Module({
  imports: [TypeOrmModule.forFeature([User]), EventLogsModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
