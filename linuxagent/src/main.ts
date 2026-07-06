/**
 * Executa o ciclo principal do agente: recolhe estado, sincroniza e aplica tarefas do backend.
 */
import { readFile } from "fs/promises";
import { loadConfig } from "./config";
import { Logger } from "./logger";
import {
  collectCpuPercent,
  collectDiskPercent,
  collectRamPercent,
  collectUptimeSeconds,
  MetricsState,
} from "./metrics";
import { collectWireGuardState, WireGuardAggregate } from "./wireguard";
import { postJson } from "./http";
import { AgentConfig, AgentSyncPayload, AgentTaskPayload, TaskResultPayload } from "./types";
import { handleTasks } from "./tasks";

async function readSecret(secretPath: string) {
  // O segredo é lido apenas no momento de sincronizar e nunca é incluído nos logs.
  const raw = await readFile(secretPath, "utf8");
  const secret = raw.trim();
  if (!secret) {
    throw new Error("Agent secret is empty");
  }
  return secret;
}

function buildUrl(base: string, path: string) {
  return `${base.replace(/\/+$/, "")}${path}`;
}

async function runLoop(config: AgentConfig, logger: Logger) {
  const metricsState: MetricsState = { cpuSample: null };
  let trafficSample: { rxTotal: number; txTotal: number; timestamp: number } | null = null;
  let running = true;

  process.on("SIGTERM", () => {
    // Permite ao systemd terminar o ciclo sem interromper uma operação em curso.
    running = false;
  });

  process.on("SIGINT", () => {
    running = false;
  });

  while (running) {
    const startedAt = Date.now();
    let hadError = false;
    let status: AgentSyncPayload["status"] = "online";
    let wgState: WireGuardAggregate = {
      networks: [],
      peerCount: 0,
      peersOnline: 0,
      rxTotal: 0,
      txTotal: 0,
    };

    try {
      wgState = await collectWireGuardState(config);
    } catch (error) {
      status = "degraded";
      hadError = true;
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`WireGuard state error: ${message}`);
    }

    let cpu = 0;
    let disk = 0;

    try {
      cpu = await collectCpuPercent(metricsState);
      disk = await collectDiskPercent();
    } catch (error) {
      status = "degraded";
      hadError = true;
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`Metric collection error: ${message}`);
    }

    const ram = collectRamPercent();
    const uptime = collectUptimeSeconds();
    const now = Date.now();
    const elapsedSeconds = trafficSample
      ? Math.max((now - trafficSample.timestamp) / 1000, 1)
      : 0;
    const rxRateBps = trafficSample
      ? Math.max((wgState.rxTotal - trafficSample.rxTotal) / elapsedSeconds, 0)
      : 0;
    const txRateBps = trafficSample
      ? Math.max((wgState.txTotal - trafficSample.txTotal) / elapsedSeconds, 0)
      : 0;
    trafficSample = {
      rxTotal: wgState.rxTotal,
      txTotal: wgState.txTotal,
      timestamp: now,
    };

    const payload: AgentSyncPayload = {
      status,
      metrics: {
        cpu,
        ram,
        disk,
        uptime,
        peerCount: wgState.peerCount,
        peersOnline: wgState.peersOnline,
        rxTotal: wgState.rxTotal,
        txTotal: wgState.txTotal,
        rxRateBps,
        txRateBps,
      },
      networks: wgState.networks,
    };

    try {
      const secret = await readSecret(config.secretPath ?? "/etc/wg-agent/secret");
      const syncUrl = buildUrl(config.backendUrl, "/agent/sync");
      const response = await postJson<{ tasks?: AgentTaskPayload[] }>(syncUrl, secret, payload);
      const tasks = response.tasks ?? [];

      // As tarefas são executadas sequencialmente para preservar a ordem definida pelo backend.
      await handleTasks(tasks, config, logger, async (taskId: number, result: TaskResultPayload) => {
        const resultUrl = buildUrl(config.backendUrl, `/agent/tasks/${taskId}/result`);
        await postJson(resultUrl, secret, result);
      });

      logger.info(`Sync completed with ${tasks.length} tasks`);
    } catch (error) {
      status = "degraded";
      hadError = true;
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Sync error: ${message}`);
    }

    const elapsed = Date.now() - startedAt;
    const baseWait = config.syncIntervalSeconds * 1000;
    const retryWait = Math.min(baseWait * 2, 60000);
    // Em caso de erro reduz a pressão no backend, mantendo o intervalo máximo limitado.
    const targetWait = hadError ? retryWait : baseWait;
    const waitMs = Math.max(targetWait - elapsed, 0);
    await sleep(waitMs > 0 ? waitMs : targetWait);
  }

  logger.info("Agent stopped");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const config = await loadConfig();
  const logger = new Logger(config.logPath);
  await logger.init();

  logger.info("Agent starting");
  await runLoop(config, logger);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Fatal error: ${message}`);
  process.exit(1);
});
