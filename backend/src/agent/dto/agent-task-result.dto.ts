/**
 * Contrato do resultado comunicado pelo agent após executar uma tarefa.
 */
import { IsIn, IsObject, IsOptional, IsString } from "class-validator";

export class AgentTaskResultDto {
  @IsIn(["success", "failed"])
  status: string;

  @IsOptional()
  @IsObject()
  result?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  error?: string;
}
