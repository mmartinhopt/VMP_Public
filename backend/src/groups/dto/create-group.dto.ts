/**
 * Contrato validado para reservar um grupo e respetivo intervalo de endereços.
 */
import { IsString, IsNumber, IsOptional, Length, Matches, MaxLength } from "class-validator";

export class CreateGroupDto {
  @IsNumber()
  networkId: number;

  @IsString()
  @Length(1, 50)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: "O nome do grupo só pode conter letras, números, hífen, underscore e ponto",
  })
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  description?: string;

  @IsString()
  ipRangeStart: string;

  @IsString()
  ipRangeEnd: string;
}
