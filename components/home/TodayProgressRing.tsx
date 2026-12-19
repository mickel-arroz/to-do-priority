"use client";

import { useT } from "@/lib/i18n/locale-context";
import { cn } from "@/lib/utils";

const SIZE = 84;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Progreso del día del usuario como anillo: cumplidas y falladas sobre el
 * total, con las tres cifras al lado. Recibe las mismas cifras que la barra de
 * progreso de Pendientes, así que las dos coinciden siempre.
 */
export function TodayProgressRing({
  success,
  failure,
  pending,
}: {
  /** Tareas cerradas como cumplidas (status "yes") en el día del usuario */
  success: number;
  /** Tareas cerradas como falladas (status "no") en el día del usuario */
  failure: number;
  /** Pendientes que vencen hasta el día del usuario (vencidas incluidas) */
  pending: number;
}) {
  const t = useT();
  const done = success + failure;
  const total = done + pending;
  const arc = (count: number) => (total === 0 ? 0 : (count / total) * CIRCUMFERENCE);
  const successArc = arc(success);
  const failureArc = arc(failure);

  const legend = [
    { key: "success", label: t.home.progressCompleted(success), dot: "bg-success" },
    { key: "failure", label: t.home.progressFailed(failure), dot: "bg-failure" },
    { key: "pending", label: t.home.progressPending(pending), dot: "bg-muted ring-1 ring-border" },
  ];

  return (
    <div className="flex items-center gap-4">
      <svg
        role="img"
        aria-label={t.sidePanel.progressRingLabel(done, total)}
        data-testid="side-panel-progress-ring"
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="shrink-0"
      >
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-muted"
        />
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {successArc > 0 && (
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeDasharray={`${successArc} ${CIRCUMFERENCE}`}
              className="stroke-success transition-all"
            />
          )}
          {failureArc > 0 && (
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeDasharray={`${failureArc} ${CIRCUMFERENCE}`}
              strokeDashoffset={-successArc}
              className="stroke-failure transition-all"
            />
          )}
        </g>
        <text
          x={SIZE / 2}
          y={SIZE / 2}
          textAnchor="middle"
          dominantBaseline="central"
          aria-hidden="true"
          className="fill-foreground text-lg font-bold tabular-nums"
        >
          {done}/{total}
        </text>
      </svg>

      <div className="flex min-w-0 flex-col gap-1.5 text-sm">
        <div className="font-semibold">{t.sidePanel.todayProgress}</div>
        {legend.map(({ key, label, dot }) => (
          <div
            key={key}
            className="flex items-center gap-2 text-muted-foreground"
            data-testid={`side-panel-progress-${key}`}
          >
            <span className={cn("size-2 shrink-0 rounded-full", dot)} aria-hidden="true" />
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
