/**
 * Hook comum para chamadas autenticadas à API.
 * Uniformiza cabeçalhos, leitura de erros, indisponibilidade do backend e fim de sessão.
 */
import { useCallback } from "react";
import { useAuth } from "@/components/auth-provider";
import {
  API_ACCESS_FAILED_MESSAGE,
  apiUrl,
  isBackendUnavailableResponse,
  isSessionEndedError,
  readApiError,
} from "@/lib/api";
import { useBackendHealth } from "@/components/backend-health-provider";

type FetchOptions = RequestInit & {
  includeAuth?: boolean;
};

type ProtectedFetchResult<T> = {
  data: T | null;
  error: string | null;
  isSessionEnded: boolean;
};

export function useProtectedFetch() {
  const { token, handleSessionEnded } = useAuth();
  const { markUnavailable } = useBackendHealth();

  const protectedFetch = useCallback(
    async <T,>(
      path: string,
      options: FetchOptions = {},
    ): Promise<ProtectedFetchResult<T>> => {
      const { includeAuth = true, ...fetchOptions } = options;

      if (includeAuth && !token) {
        // Falha cedo para não enviar pedidos protegidos sem credenciais.
        return {
          data: null,
          error: "Sem autenticação",
          isSessionEnded: false,
        };
      }

      const headers = new Headers(fetchOptions.headers || {});

      if (includeAuth && token) {
        headers.set("Authorization", `Bearer ${token}`);
      }

      try {
        const response = await fetch(apiUrl(path), {
          ...fetchOptions,
          headers,
        });

        if (!response.ok) {
          // Converte as diferentes respostas de erro numa mensagem utilizável.
          const message = await readApiError(response);

          if (isBackendUnavailableResponse(response.status, message)) {
            markUnavailable(message);
          }

          if (response.status === 401 || isSessionEndedError(message)) {
            handleSessionEnded();
            return {
              data: null,
              error: null,
              isSessionEnded: true,
            };
          }

          return {
            data: null,
            error: message,
            isSessionEnded: false,
          };
        }

        const responseText = await response.text();
        const data = responseText ? (JSON.parse(responseText) as T) : null;

        return {
          data,
          error: null,
          isSessionEnded: false,
        };
      } catch (err) {
        const errorMessage = API_ACCESS_FAILED_MESSAGE;

        markUnavailable(errorMessage);

        if (isSessionEndedError(err)) {
          handleSessionEnded();
          return {
            data: null,
            error: null,
            isSessionEnded: true,
          };
        }

        return {
          data: null,
          error: errorMessage,
          isSessionEnded: false,
        };
      }
    },
    [handleSessionEnded, markUnavailable, token],
  );

  return protectedFetch;
}
