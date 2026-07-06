/**
 * Gere servidores, secrets dos agents e pacotes de instalação.
 * Valida endpoints e protege operações que afetam toda a infraestrutura associada.
 */
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { hash, verify } from "argon2";
import { randomBytes } from "crypto";
import { execFile } from "child_process";
import { resolve4 } from "dns/promises";
import { cp, mkdir, mkdtemp, rm, stat, writeFile } from "fs/promises";
import { isIPv4 } from "net";
import { tmpdir } from "os";
import path from "path";
import { promisify } from "util";
import { domainToASCII } from "url";
import { CreateServerDto } from "./dto/create-server.dto";
import { UpdateServerDto } from "./dto/update-server.dto";
import { AgentStatus, Server, ServerStatus } from "./server.entity";
import { ServerPresenceService } from "./server-presence.service";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { EventLogsService } from "../event-logs/event-logs.service";
import { Network, NetworkStatus } from "../networks/network.entity";
import { Group } from "../groups/group.entity";
import { Peer, PeerStatus } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";
import { UserNetworkRole } from "../user-network-roles/user-network-role.entity";
import { SettingsService } from "../settings/settings.service";

const execFileAsync = promisify(execFile);

function isPublicIPv4(address: string): boolean {
  if (!isIPv4(address)) {
    return false;
  }

  const [first, second, third] = address.split(".").map(Number);

  return !(
    first === 0 ||
    first === 10 ||
    first === 127 ||
    first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && third === 0) ||
    (first === 192 && second === 0 && third === 2) ||
    (first === 192 && second === 88 && third === 99) ||
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113)
  );
}

type AgentPackageOptions = {
  actor?: JwtPayload;
  fallbackBackendUrl: string;
  requestedBackendUrl?: string;
  providedSecret?: string;
};

@Injectable()
export class ServersService {
  constructor(
    @InjectRepository(Server)
    private readonly serversRepository: Repository<Server>,
    private readonly eventLogsService: EventLogsService,
    private readonly settingsService: SettingsService,
    private readonly serverPresenceService: ServerPresenceService,
  ) {}

  private generateAgentSecret(): string {
    return randomBytes(32).toString("hex");
  }

  private async validateAndNormalizeEndpointHost(
    endpointHost: string,
  ): Promise<string> {
    // O endpoint do agente tem de ser público para impedir encaminhamentos para redes internas.
    const value = endpointHost.trim();

    if (!value) {
      throw new BadRequestException("O endpoint do servidor é obrigatório");
    }

    if (isIPv4(value)) {
      if (!isPublicIPv4(value)) {
        throw new BadRequestException(
          "O endpoint IP deve pertencer a um intervalo IPv4 público",
        );
      }

      return value;
    }

    if (
      value.includes("://") ||
      /[/:?#\s]/.test(value) ||
      /^\d+(?:\.\d+){1,3}$/.test(value)
    ) {
      throw new BadRequestException(
        "O endpoint deve ser um endereço IPv4 público ou um domínio válido",
      );
    }

    const normalizedDomain = domainToASCII(
      value.replace(/\.$/, "").toLowerCase(),
    );
    const labels = normalizedDomain.split(".");
    const isValidDomain =
      normalizedDomain.length > 0 &&
      normalizedDomain.length <= 253 &&
      labels.length >= 2 &&
      labels.every(
        (label) =>
          label.length >= 1 &&
          label.length <= 63 &&
          /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
      );

    if (!isValidDomain) {
      throw new BadRequestException(
        "O endpoint deve ser um endereço IPv4 público ou um domínio válido",
      );
    }

    let addresses: string[];
    try {
      addresses = await resolve4(normalizedDomain);
    } catch {
      throw new BadRequestException(
        `Entradas DNS do tipo A para o domínio "${normalizedDomain}" não encontradas`,
      );
    }

    if (addresses.length === 0) {
      throw new BadRequestException(
        `Entradas DNS do tipo A para o domínio "${normalizedDomain}" não encontradas`,
      );
    }

    if (!addresses.some(isPublicIPv4)) {
      throw new BadRequestException(
        `O domínio "${normalizedDomain}" deve resolver para pelo menos um endereço IPv4 público`,
      );
    }

    return normalizedDomain;
  }

  async create(createServerDto: CreateServerDto, actor?: JwtPayload) {
    const endpointHost = await this.validateAndNormalizeEndpointHost(
      createServerDto.endpointHost,
    );
    const agentSecret = this.generateAgentSecret();
    const agentSecretHash = await hash(agentSecret);

    const server = this.serversRepository.create({
      name: createServerDto.name,
      endpointHost,
      agentSecretHash,
      agentActive: true,
      peerCount: 0,
      peersOnline: 0,
      rxTotal: 0,
      txTotal: 0,
    });

    const savedServer = await this.serversRepository.save(server);
    await this.eventLogsService.logAudit({
      source: "servers",
      userId: actor?.sub ?? null,
      serverId: savedServer.id,
      message: actor
        ? `Utilizador ${actor.sub} criou servidor ${savedServer.id} "${savedServer.name}" (${savedServer.endpointHost})`
        : `Servidor ${savedServer.id} "${savedServer.name}" foi criado`,
    });

    return {
      server: {
        id: savedServer.id,
        name: savedServer.name,
      },
      agent: {
        secret: agentSecret,
      },
    };
  }

  async findAll() {
    await this.serverPresenceService.markStaleServersOffline();
    return this.serversRepository.find({
      order: { id: "ASC" },
      relations: ["networks"],
    });
  }

  async getNetworkTree() {
    await this.serverPresenceService.markStaleServersOffline();

    const [servers, publicFrontendUrl] = await Promise.all([
      this.serversRepository.find({
        order: {
          id: "ASC",
          networks: {
            id: "ASC",
            groups: {
              id: "ASC",
              peers: {
                id: "ASC",
              },
            },
          },
        },
        relations: {
          networks: {
            groups: {
              peers: true,
            },
          },
        },
      }),
      this.settingsService.getPublicFrontendUrl(),
    ]);

    const peerOnlineThreshold = Date.now() - 180 * 1000;

    return {
      name: "VMP Console",
      endpoint: publicFrontendUrl || null,
      healthy:
        servers.length > 0 &&
        servers.every(
          (server) =>
            server.serverStatus === ServerStatus.ACTIVE &&
            server.agentActive &&
            server.agentStatus === AgentStatus.ONLINE,
        ),
      servers: servers.map((server) => {
        const serverOnline =
          server.serverStatus === ServerStatus.ACTIVE &&
          server.agentActive &&
          server.agentStatus === AgentStatus.ONLINE;

        return {
          id: server.id,
          name: server.name,
          endpointHost: server.endpointHost,
          agentStatus: server.agentStatus,
          serverStatus: server.serverStatus,
          online: serverOnline,
          lastSeenAt: server.lastSeenAt,
          networks: server.networks.map((network) => {
            const networkOnline =
              serverOnline && network.status === NetworkStatus.ACTIVE;
            const peers = network.groups.flatMap((group) =>
              group.peers.map((peer) => {
                const handshakeTime = peer.lastHandshakeAt?.getTime() ?? 0;

                return {
                  id: peer.id,
                  name: peer.name,
                  peerIp: peer.peerIp,
                  status: peer.status,
                  online:
                    networkOnline &&
                    peer.status === PeerStatus.ACTIVE &&
                    handshakeTime >= peerOnlineThreshold,
                  lastHandshakeAt: peer.lastHandshakeAt,
                  group: {
                    id: group.id,
                    name: group.name,
                  },
                };
              }),
            );

            return {
              id: network.id,
              name: network.name,
              interfaceName: network.interfaceName,
              cidr: network.cidr,
              serverTunnelIp: network.serverTunnelIp,
              listenPort: network.listenPort,
              status: network.status,
              online: networkOnline,
              peers,
            };
          }),
        };
      }),
    };
  }

  async findOne(id: number) {
    const server = await this.serversRepository.findOne({
      where: { id },
      relations: ["networks"],
    });

    if (!server) {
      throw new NotFoundException("Servidor não encontrado");
    }

    return this.serverPresenceService.refreshServerStatus(server);
  }

  async update(id: number, updateServerDto: UpdateServerDto, actor?: JwtPayload) {
    const server = await this.findOne(id);
    const normalizedUpdate = { ...updateServerDto };

    if (normalizedUpdate.endpointHost !== undefined) {
      normalizedUpdate.endpointHost = await this.validateAndNormalizeEndpointHost(
        normalizedUpdate.endpointHost,
      );
    }

    Object.assign(server, normalizedUpdate);

    const savedServer = await this.serversRepository.save(server);
    await this.eventLogsService.logAudit({
      source: "servers",
      userId: actor?.sub ?? null,
      serverId: savedServer.id,
      message: actor
        ? `Utilizador ${actor.sub} atualizou servidor ${savedServer.id} "${savedServer.name}"`
        : `Servidor ${savedServer.id} "${savedServer.name}" foi atualizado`,
    });

    return savedServer;
  }

  async remove(id: number, actor?: JwtPayload) {
    const server = await this.findOne(id);
    await this.eventLogsService.logAudit({
      source: "servers",
      userId: actor?.sub ?? null,
      serverId: id,
      message: actor
        ? `Utilizador ${actor.sub} removeu servidor ${id} "${server.name}"`
        : `Servidor ${id} "${server.name}" foi removido`,
    });

    await this.serversRepository.manager.transaction(async (manager) => {
      const networks = await manager.find(Network, { where: { serverId: id } });
      const networkIds = networks.map((network) => network.id);

      if (networkIds.length > 0) {
        const groups = await manager.find(Group, {
          where: { networkId: In(networkIds) },
        });
        const groupIds = groups.map((group) => group.id);

        if (groupIds.length > 0) {
          await manager.delete(Peer, { groupId: In(groupIds) });
          await manager.delete(UserGroup, { groupId: In(groupIds) });
          await manager.delete(Group, { id: In(groupIds) });
        }

        await manager.delete(UserNetworkRole, { networkId: In(networkIds) });
        await manager.delete(Network, { id: In(networkIds) });
      }

      await manager.delete(Server, { id });
    });

    return { deleted: true, message: "Servidor removido" };
  }

  async enable(id: number, actor?: JwtPayload) {
    const server = await this.findOne(id);
    server.serverStatus = ServerStatus.ACTIVE;
    const savedServer = await this.serversRepository.save(server);
    await this.eventLogsService.logAudit({
      source: "servers",
      userId: actor?.sub ?? null,
      serverId: id,
      message: actor
        ? `Utilizador ${actor.sub} ativou servidor ${id} "${savedServer.name}"`
        : `Servidor ${id} "${savedServer.name}" foi ativado`,
    });

    return savedServer;
  }

  async disable(id: number) {
    const server = await this.findOne(id);
    server.serverStatus = ServerStatus.DISABLED;
    return this.serversRepository.save(server);
  }

  async rotateAgentSecret(id: number, actor?: JwtPayload) {
    // O segredo em texto simples é devolvido uma vez; apenas o hash fica persistido.
    const server = await this.findOne(id);
    const secret = this.generateAgentSecret();
    server.agentSecretHash = await hash(secret);
    await this.serversRepository.save(server);
    await this.eventLogsService.logAudit({
      source: "servers",
      userId: actor?.sub ?? null,
      serverId: id,
      message: actor
        ? `Utilizador ${actor.sub} reiniciou o token/secret do agent do servidor ${id} "${server.name}"`
        : `Secret do agent do servidor ${id} "${server.name}" foi reiniciado`,
    });

    return {
      secret,
    };
  }

  async createAgentPackage(id: number, options: AgentPackageOptions) {
    // O pacote é preparado numa pasta temporária e removido após a entrega ao utilizador.
    const server = await this.findOne(id);
    const providedSecret = options.providedSecret?.trim();
    let agentSecret = providedSecret || this.generateAgentSecret();

    if (providedSecret) {
      if (!server.agentSecretHash || !(await verify(server.agentSecretHash, providedSecret))) {
        throw new BadRequestException("Secret do agent invalido para este servidor");
      }
    } else {
      server.agentSecretHash = await hash(agentSecret);
      await this.serversRepository.save(server);
    }

    const configuredBackendUrl = await this.settingsService.getPublicBackendUrl();
    const backendUrl = this.normalizeBackendUrl(
      options.requestedBackendUrl || configuredBackendUrl || options.fallbackBackendUrl,
    );
    const agentSourceDir = await this.resolveAgentSourceDir();
    const tempDir = await mkdtemp(path.join(tmpdir(), "wg-agent-package-"));
    const packageRoot = path.join(tempDir, "wg-agent-installer");
    const archivePath = path.join(tempDir, this.buildPackageFileName(server));

    try {
      await mkdir(packageRoot, { recursive: true });
      await cp(path.join(agentSourceDir, "dist"), path.join(packageRoot, "dist"), {
        recursive: true,
      });
      await cp(path.join(agentSourceDir, "scripts"), path.join(packageRoot, "scripts"), {
        recursive: true,
      });
      await cp(path.join(agentSourceDir, "systemd"), path.join(packageRoot, "systemd"), {
        recursive: true,
      });
      await cp(path.join(agentSourceDir, "package.json"), path.join(packageRoot, "package.json"));

      await mkdir(path.join(packageRoot, "config"), { recursive: true });
      await writeFile(
        path.join(packageRoot, "config", "config.json"),
        `${JSON.stringify(
          {
            backendUrl,
            syncIntervalSeconds: 10,
            secretPath: "/etc/wg-agent/secret",
            logPath: "/var/log/wg-agent/agent.log",
            scriptsDir: "/usr/local/bin",
            stateDir: "/var/lib/wg-agent",
            peerOnlineSeconds: 180,
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      await writeFile(path.join(packageRoot, "config", "secret"), `${agentSecret}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      await writeFile(path.join(packageRoot, "install.sh"), this.buildInstallScript(), {
        encoding: "utf8",
        mode: 0o755,
      });
      await writeFile(
        path.join(packageRoot, "README.txt"),
        [
          `WG Agent installer para ${server.name}`,
          "",
          "Copie este pacote para o servidor alvo e execute:",
          "",
          "  tar -xzf wg-agent-*.tar.gz",
          "  cd wg-agent-installer",
          "  sudo ./install.sh",
          "",
          `Backend configurado: ${backendUrl}`,
          "",
        ].join("\n"),
        "utf8",
      );

      await execFileAsync("tar", ["-czf", archivePath, "-C", tempDir, "wg-agent-installer"]);
    } catch (error) {
      await rm(tempDir, { recursive: true, force: true });
      const message = error instanceof Error ? error.message : String(error);
      throw new InternalServerErrorException(`Falha ao gerar pacote do agent: ${message}`);
    }

    await this.eventLogsService.logAudit({
      source: "servers",
      userId: options.actor?.sub ?? null,
      serverId: id,
      message: this.buildAgentPackageAuditMessage({
        actor: options.actor,
        server,
        generatedNewSecret: !providedSecret,
      }),
    });

    return {
      fileName: path.basename(archivePath),
      filePath: archivePath,
      cleanup: () => rm(tempDir, { recursive: true, force: true }),
    };
  }

  private buildAgentPackageAuditMessage(options: {
    actor?: JwtPayload;
    server: Server;
    generatedNewSecret: boolean;
  }) {
    const action = options.generatedNewSecret
      ? "descarregou pacote de instalacao e gerou novo token/secret"
      : "descarregou pacote de instalacao com token/secret existente";

    if (options.actor) {
      return `Utilizador ${options.actor.sub} ${action} para o agent do servidor ${options.server.id} "${options.server.name}"`;
    }

    return `Foi descarregado pacote de instalacao ${
      options.generatedNewSecret ? "com novo token/secret" : "com token/secret existente"
    } para o agent do servidor ${options.server.id} "${options.server.name}"`;
  }

  private async resolveAgentSourceDir() {
    const candidates = [
      path.resolve(process.cwd(), "..", "linuxagent"),
      path.resolve(process.cwd(), "linuxagent"),
    ];

    for (const candidate of candidates) {
      try {
        await stat(path.join(candidate, "dist", "main.js"));
        await stat(path.join(candidate, "scripts"));
        await stat(path.join(candidate, "systemd", "wg-agent.service"));
        return candidate;
      } catch {
        // Tenta a disposição seguinte usada nos ambientes suportados.
      }
    }

    throw new InternalServerErrorException(
      "Artefactos do linuxagent nao encontrados. Execute o build do linuxagent antes de gerar o pacote.",
    );
  }

  private normalizeBackendUrl(value: string) {
    const trimmed = value.trim().replace(/\/+$/, "");

    try {
      const url = new URL(trimmed);
      if (!["http:", "https:"].includes(url.protocol)) {
        throw new Error("invalid protocol");
      }
      return url.toString().replace(/\/$/, "");
    } catch {
      throw new BadRequestException("backendUrl invalido para pacote do agent");
    }
  }

  private buildPackageFileName(server: Server) {
    const safeName = server.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || `server-${server.id}`;

    return `wg-agent-${safeName}-${server.id}.tar.gz`;
  }

  private buildInstallScript() {
    return `#!/usr/bin/env bash
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Este instalador tem de ser executado como root. Use: sudo ./install.sh" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="\${TARGET_DIR:-/opt/wg-agent}"
AGENT_USER="\${AGENT_USER:-wg-agent}"
SUDOERS_FILE="/etc/sudoers.d/wg-agent"
SERVICE_FILE="/etc/systemd/system/wg-agent.service"

log() {
  printf '%s [install] %s\\n' "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" "$*"
}

warn() {
  printf '%s [install] WARN: %s\\n' "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" "$*" >&2
}

install_packages() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update
    apt-get install -y ca-certificates curl gnupg iproute2 iptables wireguard wireguard-tools ufw

    local node_major="0"
    if command -v node >/dev/null 2>&1; then
      node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    fi

    if [[ "\${node_major}" -lt 18 ]]; then
      curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
      apt-get install -y nodejs
    fi
    return
  fi

  echo "Gestor de pacotes nao suportado automaticamente. Instale Node.js 18+, iproute2, iptables, WireGuard, wireguard-tools e UFW." >&2
  exit 1
}

ensure_agent_user() {
  if id -u "\${AGENT_USER}" >/dev/null 2>&1; then
    log "Utilizador \${AGENT_USER} ja existe"
    if command -v usermod >/dev/null 2>&1; then
      usermod --shell /usr/sbin/nologin "\${AGENT_USER}" || true
    fi
    return
  fi

  log "A criar utilizador dedicado \${AGENT_USER}"
  useradd --system --no-create-home --shell /usr/sbin/nologin "\${AGENT_USER}"
}

backup_file() {
  local path="$1"
  if [[ -f "\${path}" ]]; then
    cp -a "\${path}" "\${path}.bak.$(date -u +%Y%m%d%H%M%S)"
  fi
}

install_config_file() {
  local src="$1"
  local dst="$2"
  local mode="$3"

  if [[ ! -f "\${src}" ]]; then
    warn "Ficheiro \${src} nao encontrado; a manter \${dst} se existir"
    return
  fi

  if [[ -f "\${dst}" ]] && cmp -s "\${src}" "\${dst}"; then
    chmod "\${mode}" "\${dst}"
    return
  fi

  backup_file "\${dst}"
  install -m "\${mode}" "\${src}" "\${dst}"
}

get_interface_cidr() {
  local conf="$1"
  grep -E '^[[:space:]]*Address[[:space:]]*=' "\${conf}" |
    head -n1 |
    awk -F'=' '{print $2}' |
    awk -F',' '{print $1}' |
    tr -d '[:space:]'
}

ensure_existing_wireguard_routing() {
  shopt -s nullglob
  for conf in /etc/wireguard/*.conf; do
    local iface
    local cidr
    iface="$(basename "\${conf}" .conf)"
    cidr="$(get_interface_cidr "\${conf}")"

    if [[ -z "\${cidr}" ]] || ! systemctl is-active --quiet "wg-quick@\${iface}"; then
      continue
    fi

    /usr/local/bin/wg-agent-ensure-network-routing "\${iface}" "\${cidr}" || warn "Nao foi possivel aplicar routing em \${iface}"
  done
  shopt -u nullglob
}

ensure_sudoers() {
  log "A configurar sudoers para \${AGENT_USER}"
  cat >"\${SUDOERS_FILE}" <<SUDOERS
\${AGENT_USER} ALL=(root) NOPASSWD: /usr/local/bin/wg-agent-*
SUDOERS
  chmod 440 "\${SUDOERS_FILE}"

  if command -v visudo >/dev/null 2>&1; then
    visudo -cf "\${SUDOERS_FILE}" >/dev/null
  fi
}

install_agent_files() {
  log "A instalar/atualizar ficheiros do agent em \${TARGET_DIR}"
  install -d -m 755 "\${TARGET_DIR}"
  rm -rf "\${TARGET_DIR}/dist" "\${TARGET_DIR}/scripts" "\${TARGET_DIR}/systemd"
  cp -a "\${SCRIPT_DIR}/dist" "\${TARGET_DIR}/"
  cp -a "\${SCRIPT_DIR}/scripts" "\${TARGET_DIR}/"
  cp -a "\${SCRIPT_DIR}/systemd" "\${TARGET_DIR}/"
  cp -f "\${SCRIPT_DIR}/package.json" "\${TARGET_DIR}/package.json"
  chown -R root:root "\${TARGET_DIR}"
}

install_runtime_files() {
  log "A preparar diretorios de configuracao, estado e logs"
  install -d -m 700 /etc/wg-agent /var/lib/wg-agent /var/log/wg-agent
  install_config_file "\${SCRIPT_DIR}/config/config.json" /etc/wg-agent/config.json 600
  install_config_file "\${SCRIPT_DIR}/config/secret" /etc/wg-agent/secret 600

  log "A instalar scripts WireGuard seguros"
  install -m 755 "\${TARGET_DIR}"/scripts/wg-agent-* /usr/local/bin/
  ensure_existing_wireguard_routing

  chown -R "\${AGENT_USER}:\${AGENT_USER}" /etc/wg-agent /var/lib/wg-agent /var/log/wg-agent
}

install_service() {
  log "A instalar/atualizar systemd service"
  rm -rf /etc/systemd/system/wg-agent.service.d
  install -m 644 "\${TARGET_DIR}/systemd/wg-agent.service" "\${SERVICE_FILE}"
  systemctl daemon-reload
  systemctl enable wg-agent
  systemctl restart wg-agent
}

log "A instalar pacotes base"
install_packages
ensure_agent_user
install_agent_files
install_runtime_files
ensure_sudoers
install_service

log "Instalacao/atualizacao concluida"
systemctl --no-pager --full status wg-agent || true
`;
  }
}
