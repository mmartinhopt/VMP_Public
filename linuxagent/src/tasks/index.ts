/**
 * Coordena a execução ordenada das tarefas recebidas e comunica cada resultado ao backend.
 */
import { AgentConfig, AgentTaskPayload, TaskResultPayload } from "../types";
import { Logger } from "../logger";
import { executeTask } from "./handlers";

export async function handleTasks(
  tasks: AgentTaskPayload[],
  config: AgentConfig,
  logger: Logger,
  reportResult: (taskId: number, result: TaskResultPayload) => Promise<void>,
) {
  // O processamento sequencial evita alterações concorrentes sobre a mesma interface.
  for (const task of tasks) {
    logger.info(`Received task ${task.id} (${task.type})`);
    const result = await executeTask(task, config, logger);
    await reportResult(task.id, result);
  }
}
