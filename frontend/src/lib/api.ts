/**
 * Funções base de comunicação com a API.
 * Resolvem o endereço adequado ao ambiente e normalizam erros para mensagens seguras.
 */
const DEFAULT_API_PORT = "3001";
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "::1"];

const backendUnavailableFragments = [
  "db_unavailable",
  "base de dados",
  "database unavailable",
  "temporarily indisponível",
  "temporarily unavailable",
  "ligação à base de dados",
  "ligacao à base de dados",
  "ligacao a base de dados",
];

export const SESSION_ENDED_MESSAGE =
  "Sua sessão terminou, deve efetuar novamente o login";

export const BACKEND_LOADING_MESSAGE =
  "A ligação à base de dados está temporariamente indisponível. A aguardar resposta...";

export const API_ACCESS_FAILED_MESSAGE = "Falhou o acesso à API.";

export const INVALID_CREDENTIALS_MESSAGE = "Credenciais inválidas.";

const sessionErrorFragments = [
  "session is no longer active",
  "session is no longer ative",
  "jwt expired",
  "token expired",
];

export function getApiBaseUrl() {
  // Em acesso remoto, nunca reutiliza um endereço loopback configurado no servidor.
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();

  if (configuredApiUrl) {
    if (typeof window === "undefined") {
      return configuredApiUrl;
    }

    try {
      const apiUrl = new URL(configuredApiUrl);
      const browserHost = window.location.hostname;

      if (
        LOOPBACK_HOSTS.includes(apiUrl.hostname) &&
        !LOOPBACK_HOSTS.includes(browserHost)
      ) {
        apiUrl.hostname = browserHost;
        return apiUrl.toString().replace(/\/$/, "");
      }
    } catch {
      return configuredApiUrl;
    }

    return configuredApiUrl;
  }

  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:${DEFAULT_API_PORT}`;
  }

  return `http://localhost:${DEFAULT_API_PORT}`;
}

export function apiUrl(path: string) {
  return `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

function normalizeErrorMessage(message: string) {
  return message.trim().toLowerCase();
}

function sanitizeApiErrorMessage(message: string) {
  // Evita expor endereços internos ou detalhes técnicos nas mensagens apresentadas.
  const sanitized = message
    .replace(/https?:\/\/[^\s,)]+/gi, "API")
    .replace(/\bAPI URL\b:?/gi, "API")
    .trim();

  if (normalizeErrorMessage(sanitized) === "invalid credentials") {
    return INVALID_CREDENTIALS_MESSAGE;
  }

  return sanitized || API_ACCESS_FAILED_MESSAGE;
}

export function isSessionEndedErrorMessage(message: string) {
  const normalized = normalizeErrorMessage(message);
  return sessionErrorFragments.some((fragment) => normalized.includes(fragment));
}

export function isSessionEndedResponse(status: number, message: string) {
  return status === 401 && isSessionEndedErrorMessage(message);
}

export function isBackendUnavailableMessage(message: string) {
  const normalized = normalizeErrorMessage(message);
  return backendUnavailableFragments.some((fragment) => normalized.includes(fragment));
}

export function isBackendUnavailableResponse(status: number, message: string) {
  return status === 503 && isBackendUnavailableMessage(message);
}

type ApiError = Error & {
  status?: number;
  isSessionEnded?: boolean;
};

export async function readApiError(response: Response) {
  try {
    const payload = (await response.json()) as {
      message?: string | string[];
      error?: string;
    };

    if (Array.isArray(payload.message)) {
      return sanitizeApiErrorMessage(payload.message.join(", "));
    }

    if (typeof payload.message === "string") {
      return sanitizeApiErrorMessage(payload.message);
    }

    if (typeof payload.error === "string") {
      return sanitizeApiErrorMessage(payload.error);
    }
  } catch {
    // Se a resposta não for JSON, usa uma mensagem genérica com o estado HTTP.
  }

  return `Falha na chamada à API (${response.status})`;
}

export function isSessionEndedError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const apiError = error as ApiError;
  if (apiError.isSessionEnded === true) {
    return true;
  }

  return isSessionEndedErrorMessage(error.message);
}

export async function ensureApiOk(response: Response) {
  if (response.ok) {
    return;
  }

  const message = await readApiError(response);
  const error = new Error(message) as ApiError;
  error.status = response.status;
  error.isSessionEnded = isSessionEndedResponse(response.status, message);
  throw error;
}
