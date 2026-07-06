/**
 * Produz um relatório local das métricas do servidor e das interfaces WireGuard.
 */
import { loadConfig } from "./config";
import {
  collectCpuPercent,
  collectDiskPercent,
  collectRamPercent,
  collectUptimeSeconds,
  MetricsState,
} from "./metrics";
import { collectWireGuardState } from "./wireguard";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatPercent(value: number) {
  return `${value.toFixed(2)}%`;
}

async function main() {
  const config = await loadConfig();
  const metricsState: MetricsState = { cpuSample: null };

  // A utilização do CPU exige duas amostras separadas por um pequeno intervalo.
  await collectCpuPercent(metricsState);
  await sleep(200);

  const cpu = await collectCpuPercent(metricsState);
  const ram = collectRamPercent();
  const disk = await collectDiskPercent();
  const uptime = collectUptimeSeconds();
  const wgState = await collectWireGuardState(config);

  console.log("Server metrics");
  console.log(`CPU: ${formatPercent(cpu)}`);
  console.log(`RAM: ${formatPercent(ram)}`);
  console.log(`Disk: ${formatPercent(disk)}`);
  console.log(`Uptime: ${uptime}s`);
  console.log("");

  console.log("WireGuard summary");
  console.log(`Peers: ${wgState.peerCount}`);
  console.log(`Peers online: ${wgState.peersOnline}`);
  console.log(`RX total: ${wgState.rxTotal}`);
  console.log(`TX total: ${wgState.txTotal}`);
  console.log("");

  if (wgState.networks.length === 0) {
    console.log("No WireGuard interfaces detected");
    return;
  }

  console.log("Interfaces");
  for (const network of wgState.networks) {
    console.log(`- ${network.interfaceName}`);
    console.log(`  Status: ${network.status}`);
    console.log(`  Peers: ${network.peerCount}`);
    console.log(`  Peers online: ${network.peersOnline}`);
    console.log(`  RX total: ${network.rxTotal}`);
    console.log(`  TX total: ${network.txTotal}`);
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Failed to read metrics: ${message}`);
  process.exit(1);
});
