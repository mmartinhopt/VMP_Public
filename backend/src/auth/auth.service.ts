/**
 * Implementa autenticação, criação de sessão e análise da origem do cliente.
 * Também distingue acessos WireGuard, saídas validadas e endereços públicos.
 */
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import * as argon2 from "argon2";
import { addHours } from "date-fns";
import { lookup } from "dns/promises";
import { Request } from "express";
import { Repository } from "typeorm";
import { SessionsService } from "../sessions/sessions.service";
import { UsersService } from "../users/users.service";
import { UserStatus } from "../users/user.entity";
import { EventLogsService } from "../event-logs/event-logs.service";
import { Network } from "../networks/network.entity";
import { Server, ServerStatus } from "../servers/server.entity";
import { LoginDto } from "./dto/login.dto";
import { JwtPayload } from "./interfaces/jwt-payload.interface";

type IpGeoInfo = {
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  isp?: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly sessionsService: SessionsService,
    private readonly configService: ConfigService,
    private readonly eventLogsService: EventLogsService,
    @InjectRepository(Network)
    private readonly networksRepository: Repository<Network>,
    @InjectRepository(Server)
    private readonly serversRepository: Repository<Server>,
  ) {}

  async validateUser(email: string, password: string) {
    // A comparação usa sempre o hash persistido e nunca expõe a razão exata da falha.
    const user = await this.usersService.findByEmailWithPassword(email);

    if (!user) {
      await this.eventLogsService.logAudit({
        source: "auth",
        level: "warn",
        message: `Tentativa de login falhada para ${email}: utilizador inexistente`,
      });
      throw new UnauthorizedException("Invalid credentials");
    }

    const passwordMatches = await argon2.verify(user.passwordHash, password);

    if (!passwordMatches) {
      await this.eventLogsService.logAudit({
        source: "auth",
        level: "warn",
        userId: user.id,
        message: `Tentativa de login falhada para utilizador ${user.id} (${user.email}): password invalida`,
      });
      throw new UnauthorizedException("Invalid credentials");
    }

    if (user.status !== UserStatus.ACTIVE) {
      await this.eventLogsService.logAudit({
        source: "auth",
        level: "warn",
        userId: user.id,
        message: `Tentativa de login bloqueada para utilizador ${user.id} (${user.email}): estado ${user.status}`,
      });
      throw new UnauthorizedException("User account is not active");
    }

    return user;
  }

  async login(loginDto: LoginDto) {
    const user = await this.validateUser(loginDto.email, loginDto.password);

    // Mantém apenas uma sessão ativa por utilizador para reduzir abuso de tokens antigos.
    await this.sessionsService.invalidatePreviousSessions(user.id);

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    // A sessão persistida permite invalidar o JWT antes da sua expiração natural.
    const expiresInHours =
      this.configService.get<string>("JWT_EXPIRES_IN", "1h") === "1h" ? 1 : 24;
    const expiresAt = addHours(new Date(), expiresInHours);

    await this.sessionsService.createSession(user.id, accessToken, expiresAt);
    await this.usersService.registerLogin(user.id);
    await this.eventLogsService.logAudit({
      source: "auth",
      userId: user.id,
      message: `Utilizador ${user.id} (${user.email}) iniciou sessao; sessoes anteriores invalidadas`,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: expiresInHours * 3600, // seconds
    };
  }

  async logout(userId: number, token: string) {
    await this.sessionsService.invalidateSession(userId, token);
    await this.eventLogsService.logAudit({
      source: "auth",
      userId,
      message: `Utilizador ${userId} terminou sessao`,
    });
    return { message: "Logout successful" };
  }

  async getOriginInfo(request: Request) {
    // Classifica a origem por prioridade: WireGuard, saída de servidor, rede privada ou pública.
    const ip = this.getClientIp(request);
    const matchedNetwork = ip
      ? await this.findMatchingWireGuardNetwork(ip)
      : null;
    const matchedServer = ip && !matchedNetwork
      ? await this.findMatchingServerEgress(ip)
      : null;
    const isPrivate = ip ? this.isPrivateIp(ip) : false;
    const geo = ip && !isPrivate ? await this.getGeoInfo(ip) : null;

    return {
      ip: ip ?? "indefinido",
      secure: Boolean(matchedNetwork || matchedServer),
      source: matchedNetwork
        ? "wireguard"
        : matchedServer
          ? "server-egress"
          : isPrivate
            ? "private"
            : "public",
      network: matchedNetwork
        ? {
            id: matchedNetwork.id,
            name: matchedNetwork.name,
            cidr: matchedNetwork.cidr,
            interfaceName: matchedNetwork.interfaceName,
          }
        : null,
      server: matchedServer
        ? {
            id: matchedServer.id,
            name: matchedServer.name,
            endpointHost: matchedServer.endpointHost,
          }
        : null,
      geo: geo ?? {
        country: isPrivate ? "Rede privada" : "Indefinido",
        countryCode: isPrivate ? "PT" : undefined,
        city: isPrivate ? "Interno" : undefined,
        regionName: undefined,
        isp: undefined,
      },
    };
  }

  private getClientIp(request: Request) {
    const forwardedFor = request.headers["x-forwarded-for"];
    const rawIp = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor?.split(",")[0] ||
        request.headers["x-real-ip"] ||
        request.socket.remoteAddress ||
        request.ip;

    if (!rawIp || Array.isArray(rawIp)) return null;

    return this.normalizeIp(rawIp);
  }

  private normalizeIp(value: string) {
    const ip = value.trim();
    if (ip.startsWith("::ffff:")) return ip.replace("::ffff:", "");
    if (ip === "::1") return "127.0.0.1";
    return ip;
  }

  private async findMatchingWireGuardNetwork(ip: string) {
    const ipNumber = this.ipToNumber(ip);
    if (ipNumber === null) return null;

    const networks = await this.networksRepository.find();
    return (
      networks.find((network) => {
        const range = this.parseCidr(network.cidr);
        if (!range) return false;

        return (
          (ipNumber & range.mask) ===
          (range.networkNumber & range.mask)
        );
      }) ?? null
    );
  }

  private async findMatchingServerEgress(ip: string) {
    if (this.ipToNumber(ip) === null) return null;

    const servers = await this.serversRepository.find({
      where: { serverStatus: ServerStatus.ACTIVE, agentActive: true },
    });

    for (const server of servers) {
      const addresses = await this.resolveServerEndpointAddresses(server.endpointHost);
      if (addresses.includes(ip)) {
        return server;
      }
    }

    return null;
  }

  private async resolveServerEndpointAddresses(endpointHost: string) {
    // Resolve nomes DNS para reconhecer o tráfego que sai através de servidores conhecidos.
    const host = this.normalizeEndpointHost(endpointHost);
    if (!host) return [];
    if (this.ipToNumber(host) !== null) return [host];

    try {
      const records = await lookup(host, { all: true, family: 4 });
      return records.map((record) => record.address);
    } catch {
      return [];
    }
  }

  private normalizeEndpointHost(endpointHost: string) {
    const value = endpointHost.trim();
    if (!value) return null;

    try {
      const parsed = new URL(
        value.includes("://") ? value : `http://${value}`,
      );
      return parsed.hostname;
    } catch {
      return value.split(":")[0] || null;
    }
  }

  private parseCidr(cidr: string) {
    const [networkIp, prefixRaw] = cidr.trim().split("/");
    const prefix = Number(prefixRaw);
    const networkNumber = this.ipToNumber(networkIp);

    if (
      networkNumber === null ||
      !Number.isInteger(prefix) ||
      prefix < 0 ||
      prefix > 32
    ) {
      return null;
    }

    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return { networkNumber, mask };
  }

  private ipToNumber(ip: string) {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;

    const octets = parts.map((part) => Number(part));
    if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
      return null;
    }

    return (
      ((octets[0] << 24) >>> 0) +
      ((octets[1] << 16) >>> 0) +
      ((octets[2] << 8) >>> 0) +
      octets[3]
    ) >>> 0;
  }

  private isPrivateIp(ip: string) {
    const ipNumber = this.ipToNumber(ip);
    if (ipNumber === null) return ip === "localhost";

    const privateRanges = [
      "10.0.0.0/8",
      "172.16.0.0/12",
      "192.168.0.0/16",
      "127.0.0.0/8",
      "169.254.0.0/16",
    ];

    return privateRanges.some((cidr) => {
      const range = this.parseCidr(cidr);
      return range
        ? (ipNumber & range.mask) === (range.networkNumber & range.mask)
        : false;
    });
  }

  private async getGeoInfo(ip: string): Promise<IpGeoInfo | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1200);

    try {
      const response = await fetch(
        `http://ip-api.com/json/${encodeURIComponent(
          ip,
        )}?fields=status,country,countryCode,regionName,city,isp`,
        { signal: controller.signal },
      );
      if (!response.ok) return null;

      const data = (await response.json()) as IpGeoInfo & { status?: string };
      if (data.status !== "success") return null;

      return {
        country: data.country,
        countryCode: data.countryCode,
        regionName: data.regionName,
        city: data.city,
        isp: data.isp,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}
