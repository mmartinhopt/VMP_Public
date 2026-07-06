/**
 * Contrato da atribuição de um gestor a uma rede específica.
 */
import { Type } from "class-transformer";
import { IsEnum, IsNumber, IsOptional } from "class-validator";
import { UserNetworkRoleType } from "../user-network-role.entity";

export class CreateUserNetworkRoleDto {
  @IsNumber()
  @Type(() => Number)
  userId: number;

  @IsNumber()
  @Type(() => Number)
  networkId: number;

  @IsOptional()
  @IsEnum(UserNetworkRoleType)
  role?: UserNetworkRoleType;
}
