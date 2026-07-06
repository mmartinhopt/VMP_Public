/**
 * Cartão compacto para apresentar um indicador principal e o respetivo contexto.
 * O índice cria uma entrada escalonada quando vários indicadores surgem em conjunto.
 */
type MetricCardProps = {
  label: string;
  value: string;
  delta: string;
  index: number;
};

export function MetricCard({ label, value, delta, index }: MetricCardProps) {
  return (
    <article
      className="shadcn-card kpi-pop p-4"
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        {label}
      </p>
      <p className="mt-2 text-3xl font-bold text-[var(--foreground)]">{value}</p>
      <p className="mt-2 font-mono text-xs text-[var(--brand-strong)]">{delta}</p>
    </article>
  );
}
