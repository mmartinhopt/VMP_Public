"use client";

/**
 * Mantém a sessão autenticada disponível em todo o frontend.
 * Centraliza login, logout, hidratação do armazenamento local e fim de sessão.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  BACKEND_LOADING_MESSAGE,
  API_ACCESS_FAILED_MESSAGE,
  apiUrl,
  isBackendUnavailableResponse,
  ensureApiOk,
  isSessionEndedError,
  readApiError,
  SESSION_ENDED_MESSAGE,
} from "@/lib/api";
import { useBackendHealth } from "@/components/backend-health-provider";
import { useToast } from "@/components/toast";
import type { Role } from "@/lib/user-roles";

type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
};

type StoredAuth = {
  token: string;
  user: User;
};

type JwtPayload = {
  sub: number;
  email: string;
  role: Role;
};

type AuthContextType = {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  handleSessionEnded: () => void;
  updateCurrentUser: (user: Pick<User, "name" | "email">) => void;
  canEdit: boolean;
  canManageNetwork: boolean;
  isReady: boolean;
};

type AuthState = {
  user: User | null;
  token: string | null;
  isReady: boolean;
};

type AuthAction =
  | { type: "hydrate"; payload: StoredAuth | null }
  | { type: "login"; payload: StoredAuth }
  | { type: "updateUser"; payload: Pick<User, "name" | "email"> }
  | { type: "logout" };

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  login: async () => {},
  logout: () => {},
  handleSessionEnded: () => {},
  updateCurrentUser: () => {},
  canEdit: false,
  canManageNetwork: false,
  isReady: false,
});

const STORAGE_KEY = "vmp-auth";

function authReducer(state: AuthState, action: AuthAction): AuthState {
  // O reducer concentra as transições de sessão para manter o estado previsível.
  if (action.type === "hydrate") {
    return {
      user: action.payload?.user ?? null,
      token: action.payload?.token || null,
      isReady: true,
    };
  }

  if (action.type === "login") {
    return {
      user: action.payload.user,
      token: action.payload.token,
      isReady: true,
    };
  }

  if (action.type === "updateUser" && state.user) {
    return {
      ...state,
      user: { ...state.user, ...action.payload },
    };
  }

  if (action.type === "logout") {
    return {
      ...state,
      user: null,
      token: null,
    };
  }

  return state;
}

const roleMap: Record<JwtPayload["role"], Role> = {
  admin: "admin",
  manager: "manager",
  user: "user",
};

function parseStoredAuth(raw: string): StoredAuth | null {
  // Aceita também o formato antigo para preservar sessões após atualizações do frontend.
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAuth> & {
      name?: string;
      role?: Role;
      email?: string;
      token?: string;
      id?: number;
    };
    const token = typeof parsed.token === "string" ? parsed.token.trim() : "";

    if (!token) {
      return null;
    }

    if (parsed?.user && typeof parsed.user.name === "string" && typeof parsed.user.role === "string") {
      return {
        token,
        user: {
          id: typeof parsed.user.id === "number" ? parsed.user.id : 0,
          name: parsed.user.name,
          email: typeof parsed.user.email === "string" ? parsed.user.email : "",
          role: parsed.user.role as Role,
        },
      };
    }

    if (typeof parsed?.name === "string" && typeof parsed?.role === "string") {
      return {
        token,
        user: {
          id: typeof parsed.id === "number" ? parsed.id : 0,
          name: parsed.name,
          email: typeof parsed.email === "string" ? parsed.email : "",
          role: parsed.role as Role,
        },
      };
    }
  } catch {
    return null;
  }

  return null;
}

async function resolveUserProfile(token: string, fallbackEmail: string): Promise<User> {
  const meResponse = await fetch(apiUrl("/auth/me"), {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  await ensureApiOk(meResponse);

  const payload = (await meResponse.json()) as JwtPayload;
  const email = payload.email || fallbackEmail;
  let name = email;

  try {
    const usersResponse = await fetch(apiUrl("/users"), {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (usersResponse.ok) {
      const users = (await usersResponse.json()) as Array<{ id?: number; name?: string; email?: string }>;
      const matchedUser = users.find((entry) => entry.email === email);

      if (matchedUser?.name) {
        name = matchedUser.name;
      }
    }
  } catch {
    // Se o perfil não estiver disponível, usa os dados seguros presentes no token.
  }

  return {
    id: payload.sub,
    name,
    email,
    role: roleMap[payload.role],
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, {
    user: null,
    token: null,
    isReady: false,
  });
  const router = useRouter();
  const { show } = useToast();
  const { markUnavailable } = useBackendHealth();
  const sessionEndedHandledRef = useRef(false);

  const handleSessionEnded = useCallback(() => {
    if (sessionEndedHandledRef.current) return;

    sessionEndedHandledRef.current = true;
    dispatch({ type: "logout" });
    window.localStorage.removeItem(STORAGE_KEY);
    show(SESSION_ENDED_MESSAGE, "error");
    router.replace("/login");
  }, [router, show]);

  useEffect(() => {
    // Revalida a sessão guardada antes de permitir o acesso à aplicação.
    const hydrate = async () => {
      let storedAuth: StoredAuth | null = null;
      const json = window.localStorage.getItem(STORAGE_KEY);
      if (json) {
        try {
          storedAuth = parseStoredAuth(json);
        } catch (error) {
          console.error("Falha ao ler autenticação guardada:", error);
        }

        if (!storedAuth) {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      }

      if (storedAuth?.token) {
        try {
          const meResponse = await fetch(apiUrl("/auth/me"), {
            headers: {
              Authorization: `Bearer ${storedAuth.token}`,
            },
          });

          await ensureApiOk(meResponse);
          if (!storedAuth.user.id) {
            const nextUser = await resolveUserProfile(storedAuth.token, storedAuth.user.email);
            storedAuth = { token: storedAuth.token, user: nextUser };
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storedAuth));
          }
        } catch (error) {
          const status = error instanceof Error ? (error as { status?: number }).status : undefined;
          const message = error instanceof Error ? error.message : BACKEND_LOADING_MESSAGE;

          if (status === 401 || isSessionEndedError(error)) {
            handleSessionEnded();
          } else if (status && isBackendUnavailableResponse(status, message)) {
            markUnavailable(message);
          }

          storedAuth = null;
          window.localStorage.removeItem(STORAGE_KEY);
        }
      }

      dispatch({ type: "hydrate", payload: storedAuth });
    };

    void hydrate();
  }, [handleSessionEnded, markUnavailable]);

  const login = useCallback(async (email: string, password: string) => {
    let response: Response;

    try {
      response = await fetch(apiUrl("/auth/login"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });
    } catch {
      markUnavailable(API_ACCESS_FAILED_MESSAGE);
      throw new Error(API_ACCESS_FAILED_MESSAGE);
    }

    if (!response.ok) {
      const errorMessage = await readApiError(response);

      if (isBackendUnavailableResponse(response.status, errorMessage)) {
        markUnavailable(errorMessage);
      }

      throw new Error(errorMessage);
    }

    const payload = (await response.json()) as { accessToken: string };
    const nextToken = payload.accessToken;
    const nextUser = await resolveUserProfile(nextToken, email);

    const storedAuth = { token: nextToken, user: nextUser } satisfies StoredAuth;
    sessionEndedHandledRef.current = false;
    dispatch({ type: "login", payload: storedAuth });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storedAuth));
    show("Sessao iniciada com sucesso", "success");
  }, [markUnavailable, show]);

  const logout = useCallback(() => {
    sessionEndedHandledRef.current = false;
    dispatch({ type: "logout" });
    window.localStorage.removeItem(STORAGE_KEY);
    show("Sessao terminada", "info");
    router.replace("/login");
  }, [router, show]);

  const updateCurrentUser = useCallback((user: Pick<User, "name" | "email">) => {
    // Mantém o cabeçalho e o armazenamento local sincronizados após editar o perfil.
    if (!state.user || !state.token) return;

    const storedAuth = {
      token: state.token,
      user: { ...state.user, ...user },
    } satisfies StoredAuth;

    dispatch({ type: "updateUser", payload: user });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storedAuth));
  }, [state.token, state.user]);

  const value = useMemo(
    () => ({
      user: state.user,
      token: state.token,
      login,
      logout,
      handleSessionEnded,
      updateCurrentUser,
      canEdit: state.user?.role === "admin",
      canManageNetwork:
        state.user?.role === "admin" || state.user?.role === "manager",
      isReady: state.isReady,
    }),
    [handleSessionEnded, login, logout, state.isReady, state.token, state.user, updateCurrentUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
