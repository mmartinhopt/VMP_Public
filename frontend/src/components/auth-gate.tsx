"use client";

/**
 * Decide se a rota atual é pública ou se deve passar pela proteção de sessão.
 * Este ponto central evita repetir a verificação de autenticação em cada página.
 */
import { usePathname } from "next/navigation";
import { ProtectedRoute } from "./protected-route";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // A página de login tem de continuar acessível mesmo sem sessão iniciada.
  const publicPaths = ["/login", "/login/"];

  if (publicPaths.some((p) => pathname?.startsWith(p))) {
    return <>{children}</>;
  }

  return <ProtectedRoute>{children}</ProtectedRoute>;
}
