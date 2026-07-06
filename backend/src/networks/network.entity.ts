/**
 * Entidade persistente da rede WireGuard e respetiva configuração.
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { Server } from "../servers/server.entity";
import { Group } from "../groups/group.entity";
import { UserNetworkRole } from "../user-network-roles/user-network-role.entity";

export enum NetworkStatus {
  ACTIVE = "active",
  DISABLED = "disabled",
}

@Entity({ name: "networks" })
@Unique("uq_networks_interface", ["serverId", "interfaceName"])
@Unique("uq_networks_listen_port", ["serverId", "listenPort"])
@Unique("uq_networks_cidr", ["serverId", "cidr"])
export class Network {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "server_id", unsigned: true })
  serverId: number;

  @Column({ length: 150 })
  name: string;

  @Column({ name: "interface_name", length: 50 })
  interfaceName: string;

  @Column({ name: "network_cidr", length: 50 })
  cidr: string;

  @Column({ name: "server_tunnel_ip", length: 45 })
  serverTunnelIp: string;

  @Column({ name: "listen_port", unsigned: true, type: "int" })
  listenPort: number;

  @Column({ name: "public_key", length: 255 })
  publicKey: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  dns: string | null;

  @Column({ type: "int", unsigned: true, nullable: true })
  mtu: number | null;

  @Column({
    type: "enum",
    enum: NetworkStatus,
    default: NetworkStatus.ACTIVE,
  })
  status: NetworkStatus;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  @ManyToOne(() => Server, (server) => server.networks, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "server_id" })
  server: Server;

  @OneToMany(() => Group, (group) => group.network)
  groups: Group[];

  @OneToMany(() => UserNetworkRole, (userNetworkRole) => userNetworkRole.network)
  userNetworkRoles: UserNetworkRole[];
}
