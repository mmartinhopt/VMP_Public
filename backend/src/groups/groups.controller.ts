/**
 * Expõe gestão de grupos com autorização baseada na rede associada.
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
import { GroupsService } from "./groups.service";
import { CreateGroupDto } from "./dto/create-group.dto";
import { UpdateGroupDto } from "./dto/update-group.dto";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserRole } from "../users/user.entity";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("groups")
@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async create(
    @Body() createGroupDto: CreateGroupDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupsService.create(createGroupDto, request.user);
  }

  @Get()
  async findAll(@Req() request: AuthenticatedRequest) {
    return this.groupsService.findAllForActor(request.user);
  }

  @Get("network/:networkId")
  async findByNetwork(
    @Param("networkId") networkId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupsService.findByNetworkForActor(+networkId, request.user);
  }

  @Get(":id")
  async findOne(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.groupsService.findOneForActor(+id, request.user);
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param("id") id: string,
    @Body() updateGroupDto: UpdateGroupDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupsService.update(+id, updateGroupDto, request.user);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async remove(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.groupsService.remove(+id, request.user);
  }
}
