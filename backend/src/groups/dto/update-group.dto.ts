/**
 * Contrato parcial para editar identificação e intervalo de um grupo.
 */
import { IsString, IsNumber, IsOptional, Length, Matches, MaxLength } from "class-validator";

export class UpdateGroupDto {
  @IsOptional()
  @IsNumber()
  networkId?: number;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: "O nome do grupo só pode conter letras, números, hífen, underscore e ponto",
  })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  description?: string;

  @IsOptional()
  @IsString()
  ipRangeStart?: string;

  @IsOptional()
  @IsString()
  ipRangeEnd?: string;

  @IsOptional()
  @IsString()
  status?: string;
}
