/**
 * Contrato parcial para alterar configuração e estado de um peer.
 */
import {
  IsString,
  IsNumber,
  IsOptional,
  IsEnum,
  IsBoolean,
  Length,
  MaxLength,
  Matches,
} from "class-validator";
import { Type } from "class-transformer";
import { PeerStatus } from "../peer.entity";

export class UpdatePeerDto {
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  groupId?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  ownerUserId?: number;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Nome do peer deve conter apenas letras, numeros, - e _",
  })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  description?: string;

  @IsOptional()
  @IsString()
  peerIp?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  fullTunnel?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message:
      "Chave publica WireGuard deve ter 44 caracteres e terminar com =",
  })
  publicKey?: string;

  @IsOptional()
  @IsEnum(PeerStatus)
  status?: PeerStatus;
}
