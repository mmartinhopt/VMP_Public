/**
 * Permite consultar sessões ativas para fins administrativos e de auditoria.
 */
import { Controller, Get } from "@nestjs/common";
import { Roles } from "../auth/roles.decorator";
import { UserRole } from "../users/user.entity";
import { SessionsService } from "./sessions.service";

@Controller("sessions")
@Roles(UserRole.ADMIN)
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Get("active")
  findActive() {
    return this.sessionsService.findActiveSessions();
  }
}
