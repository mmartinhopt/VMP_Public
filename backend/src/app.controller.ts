/**
 * Disponibiliza endpoints base para identificação e diagnóstico da API.
 */
import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { Roles } from "./auth/roles.decorator";
import { AppService } from "./app.service";
import { UserRole } from "./users/user.entity";

@Controller()
export class AppController {
  private readonly logger = new Logger(AppController.name);

  constructor(
    private readonly appService: AppService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN)
  getHello(): string {
    return this.appService.getHello();
  }

  @Get("health/db")
  @Roles(UserRole.ADMIN)
  async checkDatabaseHealth() {
    try {
      if (!this.dataSource.isInitialized) {
        throw new Error("Data source not initialized");
      }

      await this.dataSource.query("SELECT 1");

      return {
        status: "ok",
      };
    } catch (error) {
      const options = this.dataSource.options as {
        host?: string;
        port?: number;
        database?: string;
      };
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      this.logger.error(
        `Falha no health/db (${options.host}:${options.port}/${options.database}): ${errorMessage}`,
      );

      throw new ServiceUnavailableException(
        "A ligação à base de dados está temporariamente indisponível.",
      );
    }
  }
}
