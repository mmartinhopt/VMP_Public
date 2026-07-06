/**
 * Entidade persistente do servidor e das métricas comunicadas pelo respetivo agent.
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { Network } from "../networks/network.entity";

export enum ServerStatus {
  ACTIVE = "active",
  DISABLED = "disabled",
}

export enum AgentStatus {
  ONLINE = "online",
  OFFLINE = "offline",
  DEGRADED = "degraded",
}

@Entity({ name: "servers" })
export class Server {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 150 })
  name: string;

  @Column({ name: "endpoint_host", length: 255 })
  endpointHost: string;

  @Column({
    name: "agent_secret_hash",
    type: "varchar",
    length: 255,
    nullable: true,
  })
  agentSecretHash: string | null;

  @Column({ name: "agent_active", type: "boolean", default: true })
  agentActive: boolean;

  @Column({
    name: "server_status",
    type: "enum",
    enum: ServerStatus,
    default: ServerStatus.ACTIVE,
  })
  serverStatus: ServerStatus;

  @Column({
    name: "agent_status",
    type: "enum",
    enum: AgentStatus,
    default: AgentStatus.OFFLINE,
  })
  agentStatus: AgentStatus;

  @Column({
    name: "last_seen_at",
    type: "timestamp",
    nullable: true,
  })
  lastSeenAt: Date | null;

  @Column({
    name: "cpu_percent",
    type: "decimal",
    precision: 5,
    scale: 2,
    nullable: true,
  })
  cpuPercent: number | null;

  @Column({
    name: "ram_percent",
    type: "decimal",
    precision: 5,
    scale: 2,
    nullable: true,
  })
  ramPercent: number | null;

  @Column({
    name: "disk_percent",
    type: "decimal",
    precision: 5,
    scale: 2,
    nullable: true,
  })
  diskPercent: number | null;

  @Column({
    name: "uptime_seconds",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  uptimeSeconds: number | null;

  @Column({
    name: "peer_count",
    type: "int",
    unsigned: true,
    default: 0,
  })
  peerCount: number;

  @Column({
    name: "peers_online",
    type: "int",
    unsigned: true,
    default: 0,
  })
  peersOnline: number;

  @Column({
    name: "rx_total",
    type: "bigint",
    unsigned: true,
    default: 0,
  })
  rxTotal: number;

  @Column({
    name: "tx_total",
    type: "bigint",
    unsigned: true,
    default: 0,
  })
  txTotal: number;

  @Column({
    name: "rx_rate_bps",
    type: "double",
    unsigned: true,
    default: 0,
  })
  rxRateBps: number;

  @Column({
    name: "tx_rate_bps",
    type: "double",
    unsigned: true,
    default: 0,
  })
  txRateBps: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  @OneToMany(() => Network, (network) => network.server)
  networks: Network[];
}
