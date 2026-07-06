/**
 * Define os contratos partilhados entre configuração, sincronização e tarefas do agente.
 */
export type AgentConfig = {
  backendUrl: string;
  syncIntervalSeconds: number;
  secretPath?: string;
  logPath?: string;
  scriptsDir?: string;
  stateDir?: string;
  peerOnlineSeconds?: number;
  wgShowCommand?: string[];
};

export type AgentSyncPayload = {
  status: "online" | "offline" | "degraded";
  metrics: {
    cpu: number;
    ram: number;
    disk: number;
    uptime: number;
    peerCount: number;
    peersOnline: number;
    rxTotal: number;
    txTotal: number;
    rxRateBps: number;
    txRateBps: number;
  };
  networks: {
    interfaceName: string;
    status: "up" | "down" | "unknown";
    peerCount: number;
    peersOnline: number;
    rxTotal: number;
    txTotal: number;
    peers: {
      interfaceName: string;
      publicKey: string;
      latestHandshake: number;
      rxBytes: number;
      txBytes: number;
      online: boolean;
    }[];
  }[];
};

export type AgentTaskPayload = {
  id: number;
  type: string;
  networkId?: number | null;
  groupId?: number | null;
  peerId?: number | null;
  payload: Record<string, unknown>;
};

export type TaskResultPayload =
  | { status: "success"; result?: Record<string, unknown> }
  | { status: "failed"; error: string };
