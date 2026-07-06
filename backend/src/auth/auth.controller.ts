/**
 * Expõe login, logout, consulta da sessão e identificação da origem da ligação.
 */
import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { LoginDto } from "./dto/login.dto";
import { Public } from "./public.decorator";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { JwtPayload } from "./interfaces/jwt-payload.interface";
import { AuthService } from "./auth.service";
import { Roles } from "./roles.decorator";
import { UserRole } from "../users/user.entity";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("login")
  @Public()
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }

  @UseGuards(JwtAuthGuard)
  @Get("origin")
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
  origin(@Req() request: AuthenticatedRequest) {
    return this.authService.getOriginInfo(request);
  }

  @UseGuards(JwtAuthGuard)
  @Post("logout")
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
  logout(@Req() request: AuthenticatedRequest) {
    return this.authService.logout(request.user.sub, request.headers.authorization?.split(" ")[1] || "");
  }
}
