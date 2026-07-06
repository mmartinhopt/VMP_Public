/**
 * Expõe atribuição, consulta e remoção de gestores por rede.
 */
import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Req } from "@nestjs/common";
import { Request } from "express";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserRole } from "../users/user.entity";
import { CreateUserNetworkRoleDto } from "./dto/create-user-network-role.dto";
import { UserNetworkRolesService } from "./user-network-roles.service";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("user-network-roles")
@Roles(UserRole.ADMIN)
export class UserNetworkRolesController {
  constructor(private readonly userNetworkRolesService: UserNetworkRolesService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  create(
    @Body() createUserNetworkRoleDto: CreateUserNetworkRoleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userNetworkRolesService.create(createUserNetworkRoleDto, request.user);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  findAll() {
    return this.userNetworkRolesService.findAll();
  }

  @Get("user/:userId")
  findByUser(@Param("userId", ParseIntPipe) userId: number) {
    return this.userNetworkRolesService.findByUser(userId);
  }

  @Get("network/:networkId")
  @Roles(UserRole.ADMIN)
  findByNetwork(@Param("networkId", ParseIntPipe) networkId: number) {
    return this.userNetworkRolesService.findByNetwork(networkId);
  }

  @Delete(":userId/:networkId")
  @Roles(UserRole.ADMIN)
  remove(
    @Param("userId", ParseIntPipe) userId: number,
    @Param("networkId", ParseIntPipe) networkId: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userNetworkRolesService.remove(userId, networkId, request.user);
  }
}
