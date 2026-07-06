/**
 * Contrato parcial para alterar configuração e estado de uma rede.
 */
import {
  IsString,
  IsOptional,
  MaxLength,
  Matches,
  IsInt,
  Max,
  Min,
} from "class-validator";
import { Type } from "class-transformer";

export class UpdateNetworkDto {
  @IsString()
  @IsOptional()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Nome da rede deve conter apenas letras, numeros, - e _",
  })
  name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(5)
  @Matches(/^wg(?:0|[1-9]\d{0,2})$/, {
    message: "Interface deve seguir o formato wg seguido de um numero entre 0 e 999",
  })
  interfaceName?: string;

  @IsString()
  @IsOptional()
  @Matches(/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/, {
    message: "CIDR deve estar no formato IP/máscara (ex: 10.10.1.0/24)",
  })
  cidr?: string;

  @IsString()
  @IsOptional()
  serverTunnelIp?: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  @Max(65535)
  @Type(() => Number)
  listenPort?: number;

  @IsString()
  @IsOptional()
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message:
      "Chave publica WireGuard deve ter 44 caracteres e terminar com =",
  })
  publicKey?: string;

  @IsString()
  @IsOptional()
  dns?: string;

  @IsInt()
  @IsOptional()
  @Min(68)
  @Max(65535)
  @Type(() => Number)
  mtu?: number;

  @IsString()
  @IsOptional()
  status?: string;
}
