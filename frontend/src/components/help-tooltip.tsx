"use client";

/**
 * Tooltip reutilizável para explicar campos sem sobrecarregar os formulários.
 * É renderizado num portal para não ser cortado pelos limites dos cartões e painéis laterais.
 */
import { CircleHelp } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type TooltipPosition = {
  left: number;
  top: number;
};

export function HelpTooltip({ help, label = "Ajuda" }: { help: string; label?: string }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<TooltipPosition>({ left: 8, top: 8 });

  useLayoutEffect(() => {
    if (!visible || !triggerRef.current || !tooltipRef.current) return;

    // Mantém o tooltip dentro da área visível, inclusive junto às margens do ecrã.
    const margin = 8;
    const gap = 8;
    const trigger = triggerRef.current.getBoundingClientRect();
    const tooltip = tooltipRef.current.getBoundingClientRect();
    const maxLeft = Math.max(margin, window.innerWidth - tooltip.width - margin);
    const left = Math.min(Math.max(trigger.left, margin), maxLeft);
    const fitsBelow = trigger.bottom + gap + tooltip.height <= window.innerHeight - margin;
    const top = fitsBelow
      ? trigger.bottom + gap
      : Math.max(margin, trigger.top - gap - tooltip.height);

    setPosition({ left, top });
  }, [visible, help]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={visible}
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => setVisible(true)}
        onBlur={() => setVisible(false)}
        onClick={() => setVisible((current) => !current)}
        className="inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded-full text-[var(--muted)] outline-none transition hover:text-[var(--brand)] focus:text-[var(--brand)]"
      >
        <CircleHelp className="h-4 w-4" />
      </button>
      {visible && typeof document !== "undefined"
        ? createPortal(
            <span
              ref={tooltipRef}
              role="tooltip"
              style={{ left: position.left, top: position.top }}
              className="pointer-events-none fixed z-[100] max-h-[min(20rem,calc(100vh-1rem))] w-[min(18rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--foreground)] px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-white shadow-lg"
            >
              {help}
            </span>,
            document.body,
          )
        : null}
    </>
  );
}
