"use client";

/**
 * Representação gráfica da infraestrutura VMP.
 * Transforma a árvore servidor/rede/grupo/peer num diagrama navegável e organizado.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dagre from "@dagrejs/dagre";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitBranch, KeyRound, Network, RefreshCw, Server } from "lucide-react";
import { ConsoleShell } from "@/components/console-shell";
import { ProtectedRoute } from "@/components/protected-route";
import { useProtectedFetch } from "@/hooks/useProtectedFetch";
import { useToast } from "@/components/toast";

type TreePeer = {
  id: number;
  name: string;
  peerIp: string;
  online: boolean;
};

type TreeNetwork = {
  id: number;
  name: string;
  cidr: string;
  serverTunnelIp: string;
  online: boolean;
  peers: TreePeer[];
};

type TreeServer = {
  id: number;
  name: string;
  endpointHost: string;
  online: boolean;
  networks: TreeNetwork[];
};

type VmpTree = {
  name: string;
  endpoint: string | null;
  healthy: boolean;
  servers: TreeServer[];
};

type FlowNodeData = {
  kind: "panel" | "server" | "network" | "peer";
  label: string;
  address: string;
  online: boolean;
  statusLabel?: string;
};

type VmpFlowNode = Node<FlowNodeData, "vmpNode">;

const NODE_WIDTH = 180;
const NODE_HEIGHT = 82;

const nodeTheme = {
  panel: {
    icon: GitBranch,
    iconColor: "text-[var(--brand)]",
    onlineLabel: "Operacional",
    offlineLabel: "Com alertas",
  },
  server: {
    icon: Server,
    iconColor: "text-[var(--info)]",
    onlineLabel: "Online",
    offlineLabel: "Offline",
  },
  network: {
    icon: Network,
    iconColor: "text-[var(--brand)]",
    onlineLabel: "Ativa",
    offlineLabel: "Inativa",
  },
  peer: {
    icon: KeyRound,
    iconColor: "text-[var(--warning)]",
    onlineLabel: "Online",
    offlineLabel: "Offline",
  },
} as const;

function VmpNode({ data }: NodeProps<VmpFlowNode>) {
  const theme = nodeTheme[data.kind];
  const Icon = theme.icon;

  return (
    <div
      className={`w-[180px] rounded-[1.4rem] border-2 bg-white px-3 py-2.5 shadow-md ${
        data.online ? "border-[#22c55e]" : "border-[var(--danger)]"
      }`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-0 !bg-[var(--muted)]" />
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-strong)] ${theme.iconColor}`}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold">{data.label}</p>
          <p className="truncate font-mono text-[10px] text-[var(--muted)]">{data.address}</p>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-center gap-1.5 border-t border-[var(--line)] pt-1.5">
        <span className={`h-2 w-2 rounded-full ${data.online ? "bg-[#22c55e]" : "bg-[var(--danger)]"}`} />
        <span className={`text-[10px] font-semibold ${data.online ? "text-[#166534]" : "text-[var(--danger)]"}`}>
          {data.statusLabel || (data.online ? theme.onlineLabel : theme.offlineLabel)}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-0 !bg-[var(--muted)]" />
    </div>
  );
}

const nodeTypes = { vmpNode: VmpNode };

function layoutGraph(nodes: VmpFlowNode[], edges: Edge[]) {
  // O Dagre calcula posições legíveis sem exigir coordenadas guardadas no backend.
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: "TB",
    ranksep: 72,
    nodesep: 34,
    edgesep: 18,
    marginx: 24,
    marginy: 24,
  });

  nodes.forEach((node) => graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target));
  dagre.layout(graph);

  return nodes.map((node) => {
    const position = graph.node(node.id);
    return {
      ...node,
      position: {
        x: position.x - NODE_WIDTH / 2,
        y: position.y - NODE_HEIGHT / 2,
      },
    };
  });
}

function buildFlow(tree: VmpTree) {
  // Converte a hierarquia devolvida pela API em nós e ligações do React Flow.
  const nodes: VmpFlowNode[] = [];
  const edges: Edge[] = [];

  const addNode = (id: string, data: FlowNodeData) => {
    nodes.push({ id, type: "vmpNode", data, position: { x: 0, y: 0 } });
  };
  const addEdge = (source: string, target: string, online: boolean) => {
    edges.push({
      id: `${source}-${target}`,
      source,
      target,
      type: "smoothstep",
      style: {
        stroke: online ? "#6ea886" : "#d68783",
        strokeWidth: 2,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: online ? "#6ea886" : "#d68783",
        width: 14,
        height: 14,
      },
    });
  };

  addNode("panel", {
    kind: "panel",
    label: tree.name,
    address: tree.endpoint || "URL não configurada",
    online: tree.healthy,
    statusLabel: `${tree.servers.filter((server) => server.online).length}/${tree.servers.length} servidores online`,
  });

  tree.servers.forEach((server) => {
    const serverId = `server-${server.id}`;
    addNode(serverId, {
      kind: "server",
      label: server.name,
      address: server.endpointHost,
      online: server.online,
    });
    addEdge("panel", serverId, server.online);

    server.networks.forEach((network) => {
      const networkId = `network-${network.id}`;
      addNode(networkId, {
        kind: "network",
        label: network.name,
        address: `${network.cidr} · ${network.serverTunnelIp}`,
        online: network.online,
      });
      addEdge(serverId, networkId, network.online);

      network.peers.forEach((peer) => {
        const peerId = `peer-${peer.id}`;
        addNode(peerId, {
          kind: "peer",
          label: peer.name,
          address: peer.peerIp,
          online: peer.online,
        });
        addEdge(networkId, peerId, peer.online);
      });
    });
  });

  return { nodes: layoutGraph(nodes, edges), edges };
}

export default function VmpNetworkPage() {
  const protectedFetch = useProtectedFetch();
  const { show } = useToast();
  const [tree, setTree] = useState<VmpTree | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadTree = useCallback(async () => {
    // A árvore é recarregada integralmente porque representa relações entre entidades.
    const result = await protectedFetch<VmpTree>("/servers/tree");

    if (result.error) {
      show(result.error, "error");
    } else if (result.data) {
      setTree(result.data);
      setLastUpdated(new Date());
    }

    setLoading(false);
  }, [protectedFetch, show]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadTree(), 0);
    const intervalId = window.setInterval(() => void loadTree(), 10000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [loadTree]);

  const totals = useMemo(() => {
    const servers = tree?.servers ?? [];
    const networks = servers.flatMap((server) => server.networks);
    const peers = networks.flatMap((network) => network.peers);

    return {
      servers: servers.length,
      serversOnline: servers.filter((server) => server.online).length,
      networks: networks.length,
      networksOnline: networks.filter((network) => network.online).length,
      peers: peers.length,
      peersOnline: peers.filter((peer) => peer.online).length,
    };
  }, [tree]);

  const flow = useMemo(() => (tree ? buildFlow(tree) : { nodes: [], edges: [] }), [tree]);

  return (
    <ProtectedRoute roles={["admin"]}>
      <ConsoleShell
        title="Rede VMP"
        subtitle="Topologia e estado operacional da infraestrutura WireGuard."
        headerAction={
          <button
            type="button"
            onClick={() => void loadTree()}
            disabled={loading}
            className="inline-flex w-fit items-center gap-2 self-end rounded-full border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold transition hover:bg-[var(--brand-soft)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
        }
      >
        <section className="panel reveal-up flex-1 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
            <div>
              <h2 className="text-lg font-semibold">Árvore da plataforma</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {lastUpdated
                  ? `Atualizada em ${lastUpdated.toLocaleTimeString("pt-PT")}`
                  : "A carregar estado atual"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold text-[var(--muted)]">
              <span>{totals.serversOnline}/{totals.servers} servidores</span>
              <span>·</span>
              <span>{totals.networksOnline}/{totals.networks} redes</span>
              <span>·</span>
              <span>{totals.peersOnline}/{totals.peers} peers online</span>
            </div>
          </div>

          <div className="mt-5 h-[42rem] min-h-[32rem] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface-strong)]">
            {loading && !tree ? (
              <p className="flex h-full items-center justify-center text-sm text-[var(--muted)]">
                A construir a árvore da rede...
              </p>
            ) : (
              <ReactFlow
                nodes={flow.nodes}
                edges={flow.edges}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
                minZoom={0.2}
                maxZoom={1.6}
                nodesConnectable={false}
                nodesDraggable={false}
                elementsSelectable
                proOptions={{ hideAttribution: true }}
              >
                <Background color="#c4cec0" gap={24} size={1} />
                <MiniMap
                  nodeColor={(node) => (node.data.online ? "#22c55e" : "#d2453f")}
                  maskColor="rgba(243, 245, 239, 0.72)"
                  pannable
                  zoomable
                />
                <Controls showInteractive={false} />
              </ReactFlow>
            )}
          </div>
        </section>
      </ConsoleShell>
    </ProtectedRoute>
  );
}
