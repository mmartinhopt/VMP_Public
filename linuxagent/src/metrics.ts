/**
 * Recolhe métricas do sistema operativo usadas na sincronização periódica do agente.
 */
import { readFile } from "fs/promises";
import os from "os";
import { runCommand } from "./exec";

export type CpuState = {
  idle: number;
  total: number;
};

export type MetricsState = {
  cpuSample: CpuState | null;
};

export async function collectCpuPercent(state: MetricsState): Promise<number> {
  // O valor resulta da diferença entre duas amostras acumuladas de /proc/stat.
  const sample = await readCpuSample();
  if (!state.cpuSample) {
    state.cpuSample = sample;
    return 0;
  }

  const idleDelta = sample.idle - state.cpuSample.idle;
  const totalDelta = sample.total - state.cpuSample.total;
  state.cpuSample = sample;

  if (totalDelta <= 0) return 0;

  const usage = (1 - idleDelta / totalDelta) * 100;
  return clampNumber(usage, 0, 100);
}

export function collectRamPercent(): number {
  const total = os.totalmem();
  const free = os.freemem();
  if (total <= 0) return 0;
  return clampNumber(((total - free) / total) * 100, 0, 100);
}

export async function collectDiskPercent(): Promise<number> {
  try {
    const output = await runCommand("df", ["-P", "/"]);
    const lines = output.split("\n");
    if (lines.length < 2) return 0;
    const parts = lines[1].trim().split(/\s+/);
    const usage = Number(parts[4]?.replace("%", ""));
    return clampNumber(usage, 0, 100);
  } catch {
    // Uma métrica indisponível é representada por zero para não bloquear a sincronização.
    return 0;
  }
}

export function collectUptimeSeconds(): number {
  return Math.floor(os.uptime());
}

async function readCpuSample(): Promise<CpuState> {
  const stat = await readFile("/proc/stat", "utf8");
  const line = stat.split("\n")[0];
  const parts = line.trim().split(/\s+/).slice(1).map(Number);

  const idle = (parts[3] || 0) + (parts[4] || 0);
  const total = parts.reduce((sum, value) => sum + value, 0);

  return { idle, total };
}

function clampNumber(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
