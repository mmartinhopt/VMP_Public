/**
 * Relação persistente que concede a um gestor responsabilidade sobre uma rede.
 */
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { User } from "../users/user.entity";
import { Network } from "../networks/network.entity";

export enum UserNetworkRoleType {
  MANAGER = "manager",
}

@Entity({ name: "user_network_roles" })
export class UserNetworkRole {
  @PrimaryColumn({ name: "user_id", unsigned: true })
  userId: number;

  @PrimaryColumn({ name: "network_id", unsigned: true })
  networkId: number;

  @Column({
    type: "enum",
    enum: UserNetworkRoleType,
    default: UserNetworkRoleType.MANAGER,
  })
  role: UserNetworkRoleType;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @ManyToOne(() => User, (user) => user.userNetworkRoles, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "user_id" })
  user: User;

  @ManyToOne(() => Network, (network) => network.userNetworkRoles, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "network_id" })
  network: Network;
}
