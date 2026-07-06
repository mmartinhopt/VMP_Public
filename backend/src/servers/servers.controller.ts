/**
 * Expõe gestão administrativa, árvore de rede e instalação dos agents.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { Roles } from "../auth/roles.decorator";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { CreateServerDto } from "./dto/create-server.dto";
import { UpdateServerDto } from "./dto/update-server.dto";
import { ServersService } from "./servers.service";

type AuthenticatedRequest = Request & {
  user: JwtPayload;
};

@Controller("servers")
export class ServersController {
  constructor(private readonly serversService: ServersService) {}

  @Post()
  @Roles("admin")
  create(
    @Body() createServerDto: CreateServerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.serversService.create(createServerDto, request.user);
  }

  @Get()
  @Roles("admin")
  findAll() {
    return this.serversService.findAll();
  }

  @Get("tree")
  @Roles("admin")
  getNetworkTree() {
    return this.serversService.getNetworkTree();
  }

  @Get(":id")
  @Roles("admin")
  findOne(
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.serversService.findOne(id);
  }

  @Patch(":id")
  @Roles("admin")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateServerDto: UpdateServerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.serversService.update(id, updateServerDto, request.user);
  }

  @Patch(":id/enable")
  @Roles("admin")
  enable(
    @Param("id", ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.serversService.enable(id, request.user);
  }

  @Post(":id/agent/rotate-secret")
  @Roles("admin")
  rotateAgentSecret(
    @Param("id", ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.serversService.rotateAgentSecret(id, request.user);
  }

  @Post(":id/agent/package")
  @Roles("admin")
  async downloadAgentPackage(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { secret?: string; backendUrl?: string } | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const protocol = request.protocol || "http";
    const host = request.get("host") || "localhost:3001";
    const fallbackBackendUrl = `${protocol}://${host}`;
    const archive = await this.serversService.createAgentPackage(id, {
      actor: request.user,
      fallbackBackendUrl,
      requestedBackendUrl: body?.backendUrl,
      providedSecret: body?.secret,
    });

    response.download(archive.filePath, archive.fileName, (error) => {
      void archive.cleanup();
      if (error && !response.headersSent) {
        response.status(500).json({ message: "Falha ao descarregar pacote do agent" });
      }
    });
  }

  @Delete(":id")
  @Roles("admin")
  remove(
    @Param("id", ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.serversService.remove(id, request.user);
  }
}
