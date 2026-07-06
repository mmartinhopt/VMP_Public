/**
 * Representa uma tarefa pendente ou concluída enviada a um agent de servidor.
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Server } from "../servers/server.entity";
import { Network } from "../networks/network.entity";
import { Group } from "../groups/group.entity";
import { Peer } from "../peers/peer.entity";

export enum AgentTaskType {
  CREATE_NETWORK = "CREATE_NETWORK",
  DELETE_NETWORK = "DELETE_NETWORK",
  DISABLE_NETWORK = "DISABLE_NETWORK",
  ENABLE_NETWORK = "ENABLE_NETWORK",
  CREATE_PEER = "CREATE_PEER",
  DELETE_PEER = "DELETE_PEER",
  DISABLE_PEER = "DISABLE_PEER",
  ENABLE_PEER = "ENABLE_PEER",
  RELOAD_NETWORK = "RELOAD_NETWORK",
  RESTART_NETWORK = "RESTART_NETWORK",
  SYNC_NETWORK = "SYNC_NETWORK",
}

export enum AgentTaskStatus {
  PENDING = "pending",
  SUCCESS = "success",
  FAILED = "failed",
}

@Entity({ name: "agent_tasks" })
export class AgentTask {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id: number;

  @Column({ name: "server_id", type: "bigint", unsigned: true })
  serverId: number;

  @Column({ name: "network_id", type: "bigint", unsigned: true, nullable: true })
  networkId: number | null;

  @Column({ name: "group_id", type: "bigint", unsigned: true, nullable: true })
  groupId: number | null;

  @Column({ name: "peer_id", type: "bigint", unsigned: true, nullable: true })
  peerId: number | null;

  @Column({ type: "enum", enum: AgentTaskType })
  type: AgentTaskType;

  @Column({ type: "enum", enum: AgentTaskStatus, default: AgentTaskStatus.PENDING })
  status: AgentTaskStatus;

  @Column({ type: "simple-json" })
  payload: Record<string, unknown>;

  @Column({ type: "simple-json", nullable: true })
  result: Record<string, unknown> | null;

  @Column({ type: "text", nullable: true })
  error: string | null;

  @Column({
    name: "requested_by_user_id",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  requestedByUserId: number | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @Column({ name: "completed_at", type: "timestamp", nullable: true })
  completedAt: Date | null;

  @ManyToOne(() => Server, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "server_id" })
  server: Server;

  @ManyToOne(() => Network, {
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "network_id" })
  network: Network | null;

  @ManyToOne(() => Group, {
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "group_id" })
  group: Group | null;

  @ManyToOne(() => Peer, {
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "peer_id" })
  peer: Peer | null;
}
