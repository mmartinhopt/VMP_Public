"use client";

/**
 * Botão padrão para ações realizadas sobre registos de tabelas.
 * Cada tom comunica uma intenção: ação principal, perigo, aviso, sucesso ou neutra.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";

type TableActionTone = "primary" | "danger" | "warning" | "success" | "neutral";

const toneClasses: Record<TableActionTone, string> = {
  primary: "bg-blue-50 text-blue-600 hover:bg-blue-600",
  danger: "bg-red-50 text-red-600 hover:bg-red-600",
  warning: "bg-amber-50 text-amber-700 hover:bg-amber-600",
  success: "bg-emerald-50 text-emerald-700 hover:bg-emerald-600",
  neutral: "bg-slate-50 text-slate-600 hover:bg-slate-600",
};

type TableActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  tone?: TableActionTone;
};

export function TableActionButton({
  children,
  className = "",
  tone = "neutral",
  type = "button",
  ...props
}: TableActionButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-full border border-[var(--line)] px-2 py-1 text-xs font-semibold transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-50 ${toneClasses[tone]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
