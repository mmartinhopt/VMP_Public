/**
 * Expõe gestão, consulta e rotação de chaves dos peers WireGuard.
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
import { PeersService } from "./peers.service";
import { CreatePeerDto } from "./dto/create-peer.dto";
import { UpdatePeerDto } from "./dto/update-peer.dto";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserRole } from "../users/user.entity";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("peers")
@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
export class PeersController {
  constructor(private readonly peersService: PeersService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async create(
    @Body() createPeerDto: CreatePeerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.peersService.create(createPeerDto, request.user);
  }

  @Get()
  async findAll(@Req() request: AuthenticatedRequest) {
    return this.peersService.findAllForActor(request.user);
  }

  @Get("dashboard/me")
  @Roles(UserRole.USER)
  async getUserDashboard(@Req() request: AuthenticatedRequest) {
    return this.peersService.getUserDashboard(request.user);
  }

  @Get("group/:groupId")
  async findByGroup(
    @Param("groupId") groupId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.peersService.findByGroupForActor(+groupId, request.user);
  }

  @Get("user/:userId")
  async findByUser(
    @Param("userId") userId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.peersService.findByUserForActor(+userId, request.user);
  }

  @Get("network/:networkId")
  async findByNetwork(
    @Param("networkId") networkId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.peersService.findByNetworkForActor(+networkId, request.user);
  }

  @Get(":id")
  async findOne(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.peersService.findOneForActor(+id, request.user);
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() updatePeerDto: UpdatePeerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.peersService.update(+id, updatePeerDto, request.user);
  }

  @Post(":id/rotate-keys")
  async rotateKeys(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.peersService.rotateKeys(+id, request.user);
  }

  @Delete(":id")
  async remove(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.peersService.remove(+id, request.user);
  }
}
