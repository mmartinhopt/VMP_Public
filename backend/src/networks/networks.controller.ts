/**
 * Expõe gestão de redes respeitando funções globais e atribuições de gestores.
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { NetworksService } from "./networks.service";
import { CreateNetworkDto } from "./dto/create-network.dto";
import { UpdateNetworkDto } from "./dto/update-network.dto";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserRole } from "../users/user.entity";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("networks")
@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
export class NetworksController {
  constructor(private readonly networksService: NetworksService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  async create(
    @Body() createNetworkDto: CreateNetworkDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.networksService.create(createNetworkDto, request.user);
  }

  @Get()
  async findAll(@Req() request: AuthenticatedRequest) {
    return this.networksService.findAllForActor(request.user);
  }

  @Get("server/:serverId")
  async findByServer(
    @Param("serverId") serverId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.networksService.findByServerForActor(+serverId, request.user);
  }

  @Get(":id")
  async findOne(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.networksService.findOneForActor(+id, request.user);
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param("id") id: string,
    @Body() updateNetworkDto: UpdateNetworkDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.networksService.update(+id, updateNetworkDto, request.user);
  }

  @Patch(":id/disable")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async disable(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.networksService.disable(+id, request.user);
  }

  @Patch(":id/enable")
  @Roles(UserRole.ADMIN)
  async enable(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.networksService.enable(+id, request.user);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  async remove(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.networksService.remove(+id, request.user);
  }
}
