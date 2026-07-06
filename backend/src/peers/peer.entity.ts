/**
 * Entidade persistente do peer, incluindo chaves, estado e métricas de tráfego.
 */
import {
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Group } from "../groups/group.entity";
import { User } from "../users/user.entity";

export enum PeerStatus {
  PENDING = "pending",
  ACTIVE = "active",
  DISABLED = "disabled",
  REVOKED = "revoked",
  FAILED = "failed",
}

@Entity({ name: "peers" })
export class Peer {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "group_id", unsigned: true })
  groupId: number;

  @Column({ name: "owner_user_id", unsigned: true, nullable: true })
  ownerUserId: number | null;

  @Column({ length: 120 })
  name: string;

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ name: "peer_ip", length: 45 })
  peerIp: string;

  @Column({ name: "full_tunnel", type: "boolean", default: false })
  fullTunnel: boolean;

  @Column({ name: "public_key", length: 255 })
  publicKey: string;

  @Column({ name: "private_key_encrypted", type: "text", nullable: true })
  privateKeyEncrypted: string | null;

  @Column({ name: "preshared_key_encrypted", type: "text", nullable: true })
  presharedKeyEncrypted: string | null;

  @Column({ type: "enum", enum: PeerStatus, default: PeerStatus.PENDING })
  status: PeerStatus;

  @Column({
    name: "last_handshake_at",
    type: "timestamp",
    nullable: true,
  })
  lastHandshakeAt: Date | null;

  @Column({ name: "rx_bytes", type: "bigint", unsigned: true, default: 0 })
  rxBytes: number;

  @Column({ name: "tx_bytes", type: "bigint", unsigned: true, default: 0 })
  txBytes: number;

  @Column({ name: "last_rx_bytes", type: "bigint", unsigned: true, default: 0 })
  lastRxBytes: number;

  @Column({ name: "last_tx_bytes", type: "bigint", unsigned: true, default: 0 })
  lastTxBytes: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  @ManyToOne(() => User, { onDelete: "SET NULL", onUpdate: "CASCADE" })
  @JoinColumn({ name: "owner_user_id" })
  ownerUser: User | null;

  @ManyToOne(() => Group, (group) => group.peers, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "group_id" })
  group: Group;
}
