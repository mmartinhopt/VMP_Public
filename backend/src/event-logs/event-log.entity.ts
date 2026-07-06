/**
 * Registo persistente de eventos operacionais, auditoria e erros da plataforma.
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from "typeorm";

@Entity({ name: "event_logs" })
export class EventLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: "varchar", length: 20, nullable: true })
  source: string | null;

  @Column({ type: "varchar", length: 10, nullable: true })
  level: string | null;

  @Column({ type: "text" })
  message: string;

  @Column({ name: "user_id", type: "bigint", unsigned: true, nullable: true })
  userId: number | null;

  @Column({
    name: "server_id",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  serverId: number | null;

  @Column({
    name: "network_id",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  networkId: number | null;

  @Column({
    name: "group_id",
    type: "bigint",
    unsigned: true,
    nullable: true,
  })
  groupId: number | null;

  @Column({ name: "peer_id", type: "bigint", unsigned: true, nullable: true })
  peerId: number | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;
}
