/**
 * Expõe gestão de utilizadores e operações permitidas sobre o próprio perfil.
 */
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Query,
} from "@nestjs/common";
import { Request } from "express";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { Roles } from "../auth/roles.decorator";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { UsersService } from "./users.service";
import { UserRole } from "./user.entity";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("users")
@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  create(
    @Body() createUserDto: CreateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.create(createUserDto, request.user);
  }

  @Get()
  findAll(@Req() request: AuthenticatedRequest, @Query("roles") roles?: string) {
    if (!roles) return this.usersService.findAllForActor(request.user);

    const requested = roles
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean) as unknown as UserRole[];

    return this.usersService.findAllForActor(request.user, requested);
  }

  @Get("me")
  findMe(@Req() request: AuthenticatedRequest) {
    return this.usersService.findOne(request.user.sub);
  }

  @Patch("me")
  updateMe(
    @Body() updateUserDto: UpdateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.update(request.user.sub, updateUserDto, request.user);
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.usersService.findOneForActor(id, request.user);
  }

  @Patch(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateUserDto: UpdateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.update(id, updateUserDto, request.user);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  remove(
    @Param("id", ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    if (request.user.sub === id) {
      throw new ForbiddenException("Nao podes apagar a tua propria conta");
    }

    return this.usersService.remove(id, request.user);
  }
}
