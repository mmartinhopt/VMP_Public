/**
 * Contrato da associação de um utilizador a um grupo.
 */
import { IsNumber } from "class-validator";

export class CreateUserGroupDto {
  @IsNumber()
  userId: number;

  @IsNumber()
  groupId: number;
}
