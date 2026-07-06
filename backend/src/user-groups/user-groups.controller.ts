/**
 * Expõe associação, consulta e remoção de utilizadores em grupos.
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { UserGroupsService } from "./user-groups.service";
import { CreateUserGroupDto } from "./dto/create-user-group.dto";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { UserRole } from "../users/user.entity";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("user-groups")
@Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.USER)
export class UserGroupsController {
  constructor(private readonly userGroupsService: UserGroupsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async create(
    @Body() createUserGroupDto: CreateUserGroupDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userGroupsService.create(createUserGroupDto, request.user);
  }

  @Get()
  async findAll(@Req() request: AuthenticatedRequest) {
    return this.userGroupsService.findAllForActor(request.user);
  }

  @Get("user/:userId")
  async findByUser(
    @Param("userId") userId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userGroupsService.findByUserForActor(+userId, request.user);
  }

  @Get("group/:groupId")
  async findByGroup(
    @Param("groupId") groupId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userGroupsService.findByGroupForActor(+groupId, request.user);
  }

  @Get(":userId/:groupId")
  async findOne(
    @Param("userId") userId: string,
    @Param("groupId") groupId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userGroupsService.findOneForActor(+userId, +groupId, request.user);
  }

  @Delete(":userId/:groupId")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async remove(
    @Param("userId") userId: string,
    @Param("groupId") groupId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userGroupsService.remove(+userId, +groupId, request.user);
  }
}
