/**
 * Lê e atualiza definições, validando coerência entre endereços públicos.
 */
import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { EventLogsService } from "../event-logs/event-logs.service";
import { AppSetting } from "./app-setting.entity";
import { UpdateSettingsDto } from "./dto/update-settings.dto";

export type AppSettingsPayload = {
  publicBackendUrl: string;
  publicFrontendUrl: string;
};

const DEFAULT_SETTINGS: AppSettingsPayload = {
  publicBackendUrl: "",
  publicFrontendUrl: "",
};

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as Array<keyof AppSettingsPayload>;

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(AppSetting)
    private readonly settingsRepository: Repository<AppSetting>,
    private readonly eventLogsService: EventLogsService,
  ) {}

  async getSettings(): Promise<AppSettingsPayload> {
    // As predefinições completam chaves ainda não persistidas, mantendo uma resposta estável.
    const entries = await this.settingsRepository.find();
    const byKey = new Map(entries.map((entry) => [entry.key, entry.value ?? ""]));

    return SETTING_KEYS.reduce((settings, key) => {
      const rawValue = byKey.get(key) ?? DEFAULT_SETTINGS[key];
      return {
        ...settings,
        [key]: rawValue,
      };
    }, DEFAULT_SETTINGS);
  }

  async updateSettings(payload: UpdateSettingsDto, actor?: JwtPayload) {
    const current = await this.getSettings();
    const next: AppSettingsPayload = {
      ...current,
      ...this.normalizePayload(payload),
    };

    // A transação impede que uma atualização parcial deixe definições incompatíveis entre si.
    await this.settingsRepository.manager.transaction(async (manager) => {
      for (const key of SETTING_KEYS) {
        await manager.save(AppSetting, {
          key,
          value: String(next[key] ?? ""),
        });
      }
    });

    await this.eventLogsService.logAudit({
      source: "settings",
      userId: actor?.sub ?? null,
      message: actor
        ? `Utilizador ${actor.sub} atualizou definicoes globais`
        : "Definicoes globais foram atualizadas",
    });

    return next;
  }

  async getPublicBackendUrl() {
    const settings = await this.getSettings();
    return settings.publicBackendUrl.trim();
  }

  async getPublicFrontendUrl() {
    const settings = await this.getSettings();
    return settings.publicFrontendUrl.trim();
  }

  private normalizePayload(payload: UpdateSettingsDto): Partial<AppSettingsPayload> {
    const normalized: Partial<AppSettingsPayload> = {};

    for (const [key, value] of Object.entries(payload) as Array<
      [keyof UpdateSettingsDto, string | undefined]
    >) {
      if (value === undefined) continue;

      const trimmed = value.trim();
      normalized[key] = trimmed ? this.normalizeUrl(trimmed) : "";
    }

    return normalized;
  }

  private normalizeUrl(value: string) {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) {
        throw new Error("invalid protocol");
      }
      return url.toString().replace(/\/$/, "");
    } catch {
      throw new BadRequestException("URL publico invalido");
    }
  }
}
