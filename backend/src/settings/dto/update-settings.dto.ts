/**
 * Contrato validado das definições públicas que podem ser atualizadas.
 */
import { IsOptional, IsUrl, MaxLength } from "class-validator";

export class UpdateSettingsDto {
  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  publicBackendUrl?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  publicFrontendUrl?: string;
}
