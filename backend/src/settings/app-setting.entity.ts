/**
 * Entidade chave/valor para definições persistentes da aplicação.
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity({ name: "app_settings" })
export class AppSetting {
  @PrimaryColumn({ length: 100 })
  key: string;

  @Column({ type: "text", nullable: true })
  value: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;
}
