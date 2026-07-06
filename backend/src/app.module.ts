/**
 * Módulo raiz da API.
 * Liga configuração, persistência e todos os domínios funcionais da plataforma.
 */
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { join } from "path";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { AuthModule } from "./auth/auth.module";
import { JwtAuthGuard } from "./auth/guards/jwt-auth.guard";
import { RolesGuard } from "./auth/guards/roles.guard";
import { ServersModule } from "./servers/servers.module";
import { SessionsModule } from "./sessions/sessions.module";
import { UsersModule } from "./users/users.module";
import { NetworksModule } from "./networks/networks.module";
import { GroupsModule } from "./groups/groups.module";
import { UserGroupsModule } from "./user-groups/user-groups.module";
import { PeersModule } from "./peers/peers.module";
import { UserNetworkRolesModule } from "./user-network-roles/user-network-roles.module";
import { EventLogsModule } from "./event-logs/event-logs.module";
import { RequestExceptionFilter } from "./event-logs/request-exception.filter";
import { RequestLoggingInterceptor } from "./event-logs/request-logging.interceptor";
import { AgentModule } from "./agent/agent.module";
import { AgentTasksModule } from "./agent-tasks/agent-tasks.module";
import { SettingsModule } from "./settings/settings.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [join(__dirname, "..", ".env"), ".env"],
      isGlobal: true,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: "mariadb",
        host: configService.get<string>("DB_HOST", "127.0.0.1"),
        port: configService.get<number>("DB_PORT", 3306),
        username: configService.get<string>("DB_USERNAME", ""),
        password: configService.get<string>("DB_PASSWORD", ""),
        database: configService.get<string>("DB_NAME", ""),
        entities: [join(__dirname, "**", "*.entity.{ts,js}")],
        autoLoadEntities: true,
        synchronize: false,
        retryAttempts: 15,
        retryDelay: 2000,
      }),
    }),
    UsersModule,
    SessionsModule,
    AuthModule,
    ServersModule,
    NetworksModule,
    GroupsModule,
    UserGroupsModule,
    UserNetworkRolesModule,
    PeersModule,
    EventLogsModule,
    SettingsModule,
    AgentModule,
    AgentTasksModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestLoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: RequestExceptionFilter,
    },
  ],
})
export class AppModule {}
