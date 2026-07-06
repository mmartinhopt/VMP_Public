/**
 * Disponibiliza a consulta filtrada e paginada do histórico de eventos.
 */
import { Controller, Get, Query } from "@nestjs/common";
import { Roles } from "../auth/roles.decorator";
import { UserRole } from "../users/user.entity";
import { EventLogsService } from "./event-logs.service";

@Controller("event-logs")
@Roles(UserRole.ADMIN)
export class EventLogsController {
  constructor(private readonly eventLogsService: EventLogsService) {}

  @Get()
  findAll(
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("level") level?: string,
    @Query("source") source?: string,
    @Query("search") search?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    return this.eventLogsService.findAll({
      page,
      limit,
      level,
      source,
      search,
      startDate,
      endDate,
    });
  }
}
