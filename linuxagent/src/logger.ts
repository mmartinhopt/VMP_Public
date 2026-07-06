/**
 * Regista atividade simultaneamente na consola do serviço e no ficheiro configurado.
 */
import { appendFile, mkdir } from "fs/promises";
import path from "path";

export class Logger {
  private logPath: string | null;

  constructor(logPath?: string) {
    this.logPath = logPath ?? null;
  }

  async init() {
    if (!this.logPath) return;
    await mkdir(path.dirname(this.logPath), { recursive: true });
  }

  info(message: string) {
    this.write("INFO", message);
  }

  warn(message: string) {
    this.write("WARN", message);
  }

  error(message: string) {
    this.write("ERROR", message);
  }

  private async write(level: string, message: string) {
    const line = `${new Date().toISOString()} [${level}] ${message}`;
    if (level === "ERROR") {
      console.error(line);
    } else if (level === "WARN") {
      console.warn(line);
    } else {
      console.log(line);
    }

    if (!this.logPath) return;
    try {
      await appendFile(this.logPath, `${line}\n`, "utf8");
    } catch {
      // Uma falha de escrita do log nunca deve interromper a gestão das redes.
    }
  }
}
