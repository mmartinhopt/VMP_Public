"use client";

/**
 * Expõe um contrato comum para comunicar indisponibilidade temporária da API.
 * Atualmente não bloqueia a interface; permite que cada fluxo apresente o seu erro.
 */
import { createContext, useCallback, useContext, useMemo } from "react";

type BackendHealthContextType = {
  isReady: boolean;
  message: string;
  markUnavailable: (message?: string) => void;
  recheck: () => Promise<void>;
};

const BackendHealthContext = createContext<BackendHealthContextType>({
  isReady: true,
  message: "",
  markUnavailable: () => {},
  recheck: async () => {},
});

export function BackendHealthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const markUnavailable = useCallback(() => {
    // A interface já não bloqueia quando o backend ou a base de dados falham.
  }, []);

  const recheck = useCallback(async () => {
    // A verificação global foi removida para não prender a interface.
  }, []);

  const value = useMemo(
    () => ({
      isReady: true,
      message: "",
      markUnavailable,
      recheck,
    }),
    [markUnavailable, recheck],
  );

  return (
    <BackendHealthContext.Provider value={value}>
      {children}
    </BackendHealthContext.Provider>
  );
}

export function useBackendHealth() {
  return useContext(BackendHealthContext);
}
