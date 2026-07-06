"use client";

/**
 * Sistema global de notificações breves.
 * Permite que qualquer fluxo apresente sucesso, informação ou erro sem acoplar páginas.
 */
import React, { createContext, useCallback, useContext, useState } from "react";

type ToastVariant = "info" | "success" | "error";

type Toast = {
  id: string;
  message: string;
  variant?: ToastVariant;
};

type ToastContextType = {
  show: (message: string, variant?: ToastVariant) => string;
  hide: (id: string) => void;
};

const ToastContext = createContext<ToastContextType>({
  show: () => "",
  hide: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback((message: string, variant: ToastVariant = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const t: Toast = { id, message, variant };
    setToasts((s) => [t, ...s]);

    // Remove automaticamente a mensagem para não acumular notificações antigas.
    setTimeout(() => {
      setToasts((s) => s.filter((x) => x.id !== id));
    }, 4000);

    return id;
  }, []);

  const hide = useCallback((id: string) => setToasts((s) => s.filter((x) => x.id !== id)), []);

  return (
    <ToastContext.Provider value={{ show, hide }}>
      {children}

      <div className="fixed top-4 right-4 z-50 flex flex-col items-end gap-3">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`max-w-sm w-auto rounded-lg border p-3 text-sm shadow-md transition-all duration-200 ` +
              (t.variant === "success"
                ? "bg-green-50 border-green-200 text-green-800"
                : t.variant === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : "bg-white border-[var(--line)] text-[var(--foreground)]")}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
