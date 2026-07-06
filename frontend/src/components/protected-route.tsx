"use client";

/**
 * Protege conteúdo autenticado e aplica autorizações por perfil.
 * Enquanto a sessão é hidratada, evita mostrar conteúdo ou redirecionar cedo demais.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import type { Role } from "@/lib/user-roles";

type ProtectedRouteProps = {
  children: React.ReactNode;
  roles?: Role[];
};

export function ProtectedRoute({ children, roles }: ProtectedRouteProps) {
  const router = useRouter();
  const { user, isReady } = useAuth();
  const isAllowed = !roles || (user ? roles.includes(user.role) : false);

  useEffect(() => {
    // Só redireciona depois de a sessão guardada ter sido verificada.
    if (isReady && !user) {
      router.replace("/login");
      return;
    }

    if (isReady && user && !isAllowed) {
      router.replace("/");
    }
  }, [isAllowed, isReady, router, user]);

  if (!isReady || !user || !isAllowed) {
    return null;
  }

  return <>{children}</>;
}
