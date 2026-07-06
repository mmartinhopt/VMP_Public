/**
 * Contratos validados das métricas e estados enviados periodicamente pelo agent.
 */
import { Type } from "class-transformer";
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
  IsBoolean,
} from "class-validator";

export class AgentSyncMetricsDto {
  @IsNumber()
  @Min(0)
  cpu: number;

  @IsNumber()
  @Min(0)
  ram: number;

  @IsNumber()
  @Min(0)
  disk: number;

  @IsInt()
  @Min(0)
  uptime: number;

  @IsInt()
  @Min(0)
  peerCount: number;

  @IsInt()
  @Min(0)
  peersOnline: number;

  @IsNumber()
  @Min(0)
  rxTotal: number;

  @IsNumber()
  @Min(0)
  txTotal: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  rxRateBps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  txRateBps?: number;
}

export class AgentPeerMetricsDto {
  @IsString()
  interfaceName: string;

  @IsString()
  publicKey: string;

  @IsInt()
  @Min(0)
  latestHandshake: number;

  @IsNumber()
  @Min(0)
  rxBytes: number;

  @IsNumber()
  @Min(0)
  txBytes: number;

  @IsBoolean()
  online: boolean;
}

export class AgentNetworkMetricsDto {
  @IsString()
  interfaceName: string;

  @IsIn(["up", "down", "unknown"])
  status: string;

  @IsInt()
  @Min(0)
  peerCount: number;

  @IsInt()
  @Min(0)
  peersOnline: number;

  @IsNumber()
  @Min(0)
  rxTotal: number;

  @IsNumber()
  @Min(0)
  txTotal: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentPeerMetricsDto)
  peers?: AgentPeerMetricsDto[];
}

export class AgentSyncDto {
  @IsIn(["online", "offline", "degraded"])
  status: string;

  @ValidateNested()
  @Type(() => AgentSyncMetricsDto)
  metrics: AgentSyncMetricsDto;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentNetworkMetricsDto)
  networks?: AgentNetworkMetricsDto[];
}
