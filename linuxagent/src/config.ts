/**
 * Carrega e valida a configuração usada pelo agente em cada servidor Linux.
 */
import { readFile } from "fs/promises";
import path from "path";
import { AgentConfig } from "./types";

const DEFAULT_CONFIG_PATH = "/etc/wg-agent/config.json";

export async function loadConfig(): Promise<AgentConfig> {
  // A variável de ambiente permite testar ou executar várias instâncias sem alterar o caminho padrão.
  const configPath = process.env.WG_AGENT_CONFIG || DEFAULT_CONFIG_PATH;
  const absolutePath = path.isAbsolute(configPath)
    ? configPath
    : path.resolve(process.cwd(), configPath);
  const raw = await readFile(absolutePath, "utf8");
  const data = JSON.parse(raw) as Partial<AgentConfig>;

  if (!data.backendUrl || typeof data.backendUrl !== "string") {
    throw new Error("backendUrl is required in config");
  }

  const syncIntervalSeconds = Number(data.syncIntervalSeconds);
  if (!Number.isFinite(syncIntervalSeconds) || syncIntervalSeconds <= 0) {
    throw new Error("syncIntervalSeconds must be a positive number");
  }

  // Os caminhos predefinidos correspondem à instalação gerida pelo serviço systemd.
  return {
    backendUrl: data.backendUrl,
    syncIntervalSeconds,
    secretPath: data.secretPath ?? "/etc/wg-agent/secret",
    logPath: data.logPath ?? "/var/log/wg-agent/agent.log",
    scriptsDir: data.scriptsDir ?? "/usr/local/bin",
    stateDir: data.stateDir ?? "/var/lib/wg-agent",
    peerOnlineSeconds: data.peerOnlineSeconds ?? 180,
    wgShowCommand: data.wgShowCommand,
  };
}
