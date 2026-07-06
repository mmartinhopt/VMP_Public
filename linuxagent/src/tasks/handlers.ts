/**
 * Traduz tarefas do backend em scripts privilegiados e prepara configurações WireGuard seguras.
 */
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { promisify } from "util";
import { execFile } from "child_process";
import { AgentConfig, AgentTaskPayload, TaskResultPayload } from "../types";
import { Logger } from "../logger";

const execFileAsync = promisify(execFile);

export async function executeTask(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  // O dispatcher mantém explícita a correspondência entre o contrato remoto e a operação local.
  try {
    switch (task.type) {
      case "CREATE_NETWORK":
        return await handleCreateNetwork(task, config, logger);
      case "DISABLE_NETWORK":
        return await handleDisableNetwork(task, config, logger);
      case "ENABLE_NETWORK":
        return await handleEnableNetwork(task, config, logger);
      case "DELETE_NETWORK":
        return await handleDeleteNetwork(task, config, logger);
      case "SYNC_NETWORK":
        return await handleSyncNetwork(task, config, logger);
      case "CREATE_PEER":
        return await handleCreatePeer(task, config, logger);
      case "DELETE_PEER":
      case "DISABLE_PEER":
        return await handleDeletePeer(task, config, logger);
      case "ENABLE_PEER":
        return await handleEnablePeer(task, config, logger);
      case "RELOAD_NETWORK":
        return await handleReloadNetwork(task, config, logger);
      case "RESTART_NETWORK":
        return await handleRestartNetwork(task, config, logger);
      default:
        return { status: "failed", error: `Unsupported task type: ${task.type}` };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`Task ${task.id} failed: ${message}`);
    return { status: "failed", error: message };
  }
}

async function handleCreateNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  const configPath = await writeNetworkConfig(task.id, payload, config);
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-create-network", [interfaceName, configPath]);
  logger.info(`Network ${interfaceName} created for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} created` } };
}

async function handleDeleteNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-delete-network", [interfaceName]);
  logger.info(`Network ${interfaceName} deleted for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} deleted` } };
}

async function handleDisableNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-disable-network", [interfaceName]);
  logger.info(`Network ${interfaceName} disabled for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} disabled` } };
}

async function handleEnableNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-enable-network", [interfaceName]);
  logger.info(`Network ${interfaceName} enabled for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} enabled` } };
}

async function handleSyncNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  const configPath = await writeNetworkConfig(task.id, payload, config);
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-sync-network", [interfaceName, configPath]);
  logger.info(`Network ${interfaceName} synced for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} synced` } };
}

async function handleCreatePeer(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  const publicKey = requireString(payload, "publicKey");
  const allowedIp = requireString(payload, "allowedIp");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-create-peer", [interfaceName, publicKey, allowedIp]);
  logger.info(`Peer added to ${interfaceName} for task ${task.id}`);

  return { status: "success", result: { message: `Peer added to ${interfaceName}` } };
}

async function handleDeletePeer(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  const publicKey = requireString(payload, "publicKey");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-delete-peer", [interfaceName, publicKey]);
  logger.info(`Peer removed from ${interfaceName} for task ${task.id}`);

  return { status: "success", result: { message: `Peer removed from ${interfaceName}` } };
}

async function handleEnablePeer(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  return handleCreatePeer(task, config, logger);
}

async function handleReloadNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-reload-network", [interfaceName]);
  logger.info(`Network ${interfaceName} reloaded for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} reloaded` } };
}

async function handleRestartNetwork(
  task: AgentTaskPayload,
  config: AgentConfig,
  logger: Logger,
): Promise<TaskResultPayload> {
  const payload = task.payload as Record<string, unknown>;
  const interfaceName = requireString(payload, "interfaceName");
  validateInterfaceName(interfaceName);

  await runScript(config, "wg-agent-restart-network", [interfaceName]);
  logger.info(`Network ${interfaceName} restarted for task ${task.id}`);

  return { status: "success", result: { message: `Network ${interfaceName} restarted` } };
}

function requireString(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing or invalid ${key}`);
  }
  return value.trim();
}

function validateInterfaceName(interfaceName: string) {
  if (!/^[a-zA-Z0-9_.-]{1,15}$/.test(interfaceName)) {
    throw new Error("Invalid interfaceName");
  }
}

async function runScript(config: AgentConfig, scriptName: string, args: string[]) {
  // Apenas scripts conhecidos do diretório configurado são executados com privilégios elevados.
  const scriptsDir = config.scriptsDir ?? "/usr/local/bin";
  const scriptPath = path.join(scriptsDir, scriptName);
  await execFileAsync("sudo", [scriptPath, ...args], {
    maxBuffer: 1024 * 1024,
  });
}

async function writeNetworkConfig(
  taskId: number,
  payload: Record<string, unknown>,
  config: AgentConfig,
) {
  const interfaceName = requireString(payload, "interfaceName");
  const interfaceAddress = requireString(payload, "interfaceAddress");
  const listenPort = requireNumber(payload, "listenPort");
  const privateKey = requireString(payload, "privateKey");
  const networkCidr = requireString(payload, "networkCidr");
  const mtu = getOptionalNumber(payload, "mtu");

  // A configuração temporária representa o estado completo pretendido para a interface.
  const peers = Array.isArray(payload.peers) ? payload.peers : [];
  const lines = ["[Interface]"];
  lines.push(`Address = ${normalizeInterfaceAddress(interfaceAddress, networkCidr)}`);
  lines.push(`ListenPort = ${listenPort}`);
  lines.push(`PrivateKey = ${privateKey}`);
  lines.push(`PostUp = /usr/local/bin/wg-agent-ensure-network-routing %i ${networkCidr}`);
  lines.push(`PostDown = /usr/local/bin/wg-agent-clear-network-routing %i ${networkCidr}`);

  if (mtu) {
    lines.push(`MTU = ${mtu}`);
  }

  for (const peer of peers) {
    if (!peer || typeof peer !== "object") continue;
    const peerRecord = peer as Record<string, unknown>;
    if (peerRecord.enabled === false) continue;
    const publicKey = requireString(peerRecord, "publicKey");
    const allowedIp = requireString(peerRecord, "allowedIp");

    lines.push("", "[Peer]");
    lines.push(`PublicKey = ${publicKey}`);
    lines.push(`AllowedIPs = ${allowedIp}`);
  }

  lines.push("");

  const stateDir = config.stateDir ?? "/var/lib/wg-agent";
  const configDir = path.join(stateDir, "tasks");
  await mkdir(configDir, { recursive: true });
  const configPath = path.join(configDir, `task-${taskId}-${interfaceName}.conf`);
  // As chaves privadas exigem permissões restritas enquanto aguardam aplicação.
  await writeFile(configPath, lines.join("\n"), { encoding: "utf8", mode: 0o600 });

  return configPath;
}

function requireNumber(payload: Record<string, unknown>, key: string) {
  const value = Number(payload[key]);
  if (!Number.isFinite(value)) {
    throw new Error(`Missing or invalid ${key}`);
  }
  return value;
}

function getOptionalNumber(payload: Record<string, unknown>, key: string) {
  if (payload[key] === undefined || payload[key] === null) return null;
  const value = Number(payload[key]);
  return Number.isFinite(value) ? value : null;
}

function normalizeInterfaceAddress(interfaceAddress: string, networkCidr: string) {
  if (interfaceAddress.includes("/")) return interfaceAddress;
  const parts = networkCidr.split("/");
  if (parts.length !== 2) return interfaceAddress;
  return `${interfaceAddress}/${parts[1]}`;
}
