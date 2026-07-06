/**
 * Relação persistente entre um utilizador e um grupo de peers.
 */
import { CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { User } from "../users/user.entity";
import { Group } from "../groups/group.entity";

@Entity({ name: "user_groups" })
export class UserGroup {
  @PrimaryColumn({ name: "user_id", unsigned: true })
  userId: number;

  @PrimaryColumn({ name: "group_id", unsigned: true })
  groupId: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @ManyToOne(() => User, (user) => user.userGroups, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "user_id" })
  user: User;

  @ManyToOne(() => Group, (group) => group.userGroups, {
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  })
  @JoinColumn({ name: "group_id" })
  group: Group;
}
