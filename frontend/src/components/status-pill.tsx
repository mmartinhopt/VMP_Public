/**
 * Traduz estados operacionais, tarefas e níveis de risco para etiquetas consistentes.
 * As cores são centralizadas aqui para não divergirem entre páginas.
 */
type OperationalStatus = "active" | "degraded" | "online" | "offline";
type TaskStatus = "pending" | "success" | "failed";
type AlertSeverity = "critical" | "warning" | "info";
type RiskLevel = "baixo" | "medio" | "alto";

type PillVariant = OperationalStatus | TaskStatus | AlertSeverity | RiskLevel;

type StatusPillProps = {
  value: PillVariant;
};

function getPillColors(value: PillVariant): string {
  switch (value) {
    case "active":
    case "online":
    case "success":
    case "baixo":
      return "bg-[#e5f6eb] text-[#155f3d] border-[#b7dfc6]";
    case "pending":
    case "degraded":
    case "warning":
    case "medio":
      return "bg-[#fff2da] text-[#8b5a10] border-[#f1d29e]";
    case "failed":
    case "critical":
    case "offline":
    case "alto":
      return "bg-[#ffe4e2] text-[#952a27] border-[#f1b9b5]";
    case "info":
      return "bg-[#deefff] text-[#1f537f] border-[#b6d5f3]";
    default:
      return "bg-gray-100 text-gray-700 border-gray-200";
  }
}

export function StatusPill({ value }: StatusPillProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${getPillColors(
        value,
      )}`}
    >
      {value}
    </span>
  );
}
