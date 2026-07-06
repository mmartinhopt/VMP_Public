/**
 * Contrato validado para registar um novo servidor WireGuard.
 */
import { IsString, Matches, MaxLength, MinLength } from "class-validator";

export class CreateServerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Nome do servidor deve conter apenas letras, numeros, - e _",
  })
  name: string;

  @IsString()
  @MaxLength(255)
  endpointHost: string;
}
