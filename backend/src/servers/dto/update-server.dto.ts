/**
 * Contrato parcial para atualizar identificação e endpoint de um servidor.
 */
import {
	IsEnum,
	IsOptional,
	IsString,
	Matches,
	MaxLength,
	MinLength,
} from "class-validator";
import { ServerStatus } from "../server.entity";

export class UpdateServerDto {
	@IsOptional()
	@IsString()
	@MinLength(2)
	@MaxLength(20)
	@Matches(/^[A-Za-z0-9_-]+$/, {
		message: "Nome do servidor deve conter apenas letras, numeros, - e _",
	})
	name?: string;

	@IsOptional()
	@IsString()
	@MaxLength(255)
	endpointHost?: string;

	@IsOptional()
	@IsEnum(ServerStatus)
	serverStatus?: ServerStatus;
}
