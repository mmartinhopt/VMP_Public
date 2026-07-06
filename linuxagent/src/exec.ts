/**
 * Disponibiliza uma execução controlada de comandos externos sem recorrer a uma shell.
 */
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export async function runCommand(command: string, args: string[]) {
  // execFile mantém argumentos separados e reduz o risco de interpretação indevida pela shell.
  const { stdout } = await execFileAsync(command, args, {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });

  return stdout.trim();
}
