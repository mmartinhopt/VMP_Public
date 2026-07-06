/**
 * Expõe leitura e atualização administrativa das definições da plataforma.
 */
import { Body, Controller, Get, Patch, Req } from "@nestjs/common";
import type { Request } from "express";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserRole } from "../users/user.entity";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { SettingsService } from "./settings.service";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("settings")
@Roles(UserRole.ADMIN)
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  findOne() {
    return this.settingsService.getSettings();
  }

  @Patch()
  update(
    @Body() updateSettingsDto: UpdateSettingsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.settingsService.updateSettings(updateSettingsDto, request.user);
  }
}
