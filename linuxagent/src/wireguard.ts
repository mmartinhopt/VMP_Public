/**
 * Lê e agrega o estado real das interfaces e peers WireGuard presentes no servidor.
 */
import { runCommand } from "./exec";
import { AgentConfig } from "./types";

export type WireGuardNetworkState = {
  interfaceName: string;
  status: "up" | "down" | "unknown";
  peerCount: number;
  peersOnline: number;
  rxTotal: number;
  txTotal: number;
  peers: WireGuardPeerState[];
};

export type WireGuardPeerState = {
  interfaceName: string;
  publicKey: string;
  latestHandshake: number;
  rxBytes: number;
  txBytes: number;
  online: boolean;
};

export type WireGuardAggregate = {
  networks: WireGuardNetworkState[];
  peerCount: number;
  peersOnline: number;
  rxTotal: number;
  txTotal: number;
};

export async function collectWireGuardState(config: AgentConfig): Promise<WireGuardAggregate> {
  const output = await runWgDump(config);
  if (!output) {
    return { networks: [], peerCount: 0, peersOnline: 0, rxTotal: 0, txTotal: 0 };
  }

  const now = Math.floor(Date.now() / 1000);
  const onlineWindow = config.peerOnlineSeconds ?? 180;
  const networks: WireGuardNetworkState[] = [];
  let current: WireGuardNetworkState | null = null;

  for (const line of output.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.trim().split("\t");

    if (parts.length >= 5 && parts.length < 8) {
      // No formato dump, uma linha curta inicia o bloco de uma interface.
      if (current) networks.push(current);
      const interfaceName = parts[0];
      const status = await getInterfaceStatus(interfaceName);
      current = {
        interfaceName,
        status,
        peerCount: 0,
        peersOnline: 0,
        rxTotal: 0,
        txTotal: 0,
        peers: [],
      };
      continue;
    }

    if (parts.length >= 8 && current) {
      // As linhas seguintes representam peers associados à interface atual.
      current.peerCount += 1;
      const latestHandshake = Number(parts[5] || 0);
      const online = latestHandshake > 0 && now - latestHandshake <= onlineWindow;
      if (online) {
        current.peersOnline += 1;
      }
      const rx = Number(parts[6] || 0);
      const tx = Number(parts[7] || 0);
      current.rxTotal += rx;
      current.txTotal += tx;
      current.peers.push({
        interfaceName: current.interfaceName,
        publicKey: parts[1],
        latestHandshake,
        rxBytes: rx,
        txBytes: tx,
        online,
      });
    }
  }

  if (current) networks.push(current);

  const totals = networks.reduce(
    (acc, network) => {
      acc.peerCount += network.peerCount;
      acc.peersOnline += network.peersOnline;
      acc.rxTotal += network.rxTotal;
      acc.txTotal += network.txTotal;
      return acc;
    },
    { peerCount: 0, peersOnline: 0, rxTotal: 0, txTotal: 0 },
  );

  return {
    networks,
    peerCount: totals.peerCount,
    peersOnline: totals.peersOnline,
    rxTotal: totals.rxTotal,
    txTotal: totals.txTotal,
  };
}

async function runWgDump(config: AgentConfig): Promise<string | null> {
  const custom = config.wgShowCommand;
  const candidates: [string, string[]][] = custom
    ? [[custom[0], custom.slice(1)]]
    : [
        ["wg", ["show", "all", "dump"]],
        ["sudo", ["-n", "/usr/local/bin/wg-agent-wg-dump"]],
      ];

  for (const [command, args] of candidates) {
    try {
      return await runCommand(command, args);
    } catch {
      // Tenta o comando privilegiado quando a execução direta não estiver autorizada.
      continue;
    }
  }

  return null;
}

async function getInterfaceStatus(interfaceName: string): Promise<"up" | "down" | "unknown"> {
  try {
    const output = await runCommand("ip", ["link", "show", interfaceName]);
    return output.includes("state UP") ? "up" : "down";
  } catch {
    return "unknown";
  }
}
