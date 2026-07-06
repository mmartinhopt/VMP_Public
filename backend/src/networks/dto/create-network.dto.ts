/**
 * Contrato validado para criar uma rede WireGuard num servidor.
 */
import {
  IsString,
  IsInt,
  IsNumber,
  MaxLength,
  Min,
  Matches,
  IsOptional,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateNetworkDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  serverId: number;

  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Nome da rede deve conter apenas letras, numeros, - e _",
  })
  name: string;

  @IsString()
  @MaxLength(5)
  @Matches(/^wg(?:0|[1-9]\d{0,2})$/, {
    message: "Interface deve seguir o formato wg seguido de um numero entre 0 e 999",
  })
  interfaceName: string;

  @IsString()
  @Matches(/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/, {
    message: "CIDR deve estar no formato IP/máscara (ex: 10.10.1.0/24)",
  })
  cidr: string;

  @IsString()
  serverTunnelIp: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  @Type(() => Number)
  listenPort: number;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message:
      "Chave publica WireGuard deve ter 44 caracteres e terminar com =",
  })
  publicKey?: string;

  @IsOptional()
  @IsString()
  dns?: string;

  @IsOptional()
  @IsInt()
  @Min(68)
  @Max(65535)
  @Type(() => Number)
  mtu?: number;
}
