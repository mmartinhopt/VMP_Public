/**
 * Entidade persistente que reserva um intervalo de peers dentro de uma rede.
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { Network } from "../networks/network.entity";
import { Peer } from "../peers/peer.entity";
import { UserGroup } from "../user-groups/user-group.entity";

export enum GroupStatus {
  ACTIVE = "active",
  DISABLED = "disabled",
}

@Entity({ name: "groups" })
export class Group {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "network_id", unsigned: true })
  networkId: number;

  @Column({ length: 150 })
  name: string;

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ name: "ip_range_start", length: 45 })
  ipRangeStart: string;

  @Column({ name: "ip_range_end", length: 45 })
  ipRangeEnd: string;

  @Column({
    type: "enum",
    enum: GroupStatus,
    default: GroupStatus.ACTIVE,
  })
  status: GroupStatus;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  @ManyToOne(() => Network, (network) => network.groups, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "network_id" })
  network: Network;

  @OneToMany(() => Peer, (peer) => peer.group)
  peers: Peer[];

  @OneToMany(() => UserGroup, (userGroup) => userGroup.group)
  userGroups: UserGroup[];
}
