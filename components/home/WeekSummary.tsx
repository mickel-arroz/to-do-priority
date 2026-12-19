"use client";

import { useId, type ReactNode } from "react";
import { format } from "date-fns";
import { enUS, es as esLocale } from "date-fns/locale";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/locale-context";
import { parseDate } from "@/lib/recurrence";
import {
  userWeek,
  weekCompletionPercent,
  weekDeltaPoints,
  type HomePanelSummary,
} from "@/lib/side-panel";
import { cn } from "@/lib/utils";

/**
 * La sección "Esta semana" del panel "Tu día": cumplidas, resueltas, vencidas
 * y la comparación con el mismo tramo de la semana pasada.
 *
 * Las vencidas salen del estado del `TaskBoard`, así que cambian al instante
 * con lo que se resuelve o borra, y nunca del resumen, que podría llegar
 * atrasado. El resto viene del resumen que pide el panel (null mientras
 * llega el primero).
 */
export function WeekSummary({ summary }: { summary: HomePanelSummary | null }) {
  const { locale, t } = useLocale();
  const board = useTaskBoard();
  const titleId = useId();

  const overdue = board.tasks.filter((task) => task.due_date < board.today).length;

  // El rango sale del día del usuario que ya tiene el cliente, para no
  // esperar al servidor ni mostrar la semana anterior tras cambiar de día
  const week = userWeek(board.today);
  const dateLocale = locale === "es" ? esLocale : enUS;
  const dayFormat = locale === "es" ? "d MMM" : "MMM d";
  const range = `${format(parseDate(week.start), dayFormat, { locale: dateLocale })} – ${format(
    parseDate(week.end),
    dayFormat,
    { locale: dateLocale }
  )}`;

  const stats = summary?.week;
  const percent = stats ? weekCompletionPercent(stats) : null;
  const previous = summary?.previousWeek;
  const previousPercent = previous ? weekCompletionPercent(previous) : null;
  const delta = stats && previous ? weekDeltaPoints(stats, previous) : null;

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={!summary}
      className="rounded-xl border bg-card p-4 text-card-foreground"
      data-testid="side-panel-week"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 id={titleId} className="font-semibold">
          {t.sidePanelWeek.title}
        </h3>
        <span className="text-sm text-muted-foreground">{range}</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <WeekCard
          name="completed"
          label={t.sidePanelWeek.completed}
          value={stats ? (percent === null ? "—" : `${percent}%`) : null}
          valueClassName="text-success"
          detail={
            stats &&
            (stats.due === 0
              ? t.sidePanelWeek.nothingDue
              : t.sidePanelWeek.completedDetail(stats.completed, stats.due))
          }
        />
        <WeekCard
          name="resolved"
          label={t.sidePanelWeek.resolved}
          value={stats ? stats.completed + stats.failed : null}
          detail={stats && t.sidePanelWeek.resolvedDetail(stats.completed, stats.failed)}
        />
        <WeekCard
          name="overdue"
          label={t.sidePanelWeek.overdue}
          value={overdue}
          valueClassName={overdue > 0 ? "text-failure" : undefined}
          detail={t.sidePanelWeek.overdueDetail}
        />
        <WeekCard
          name="vs-last-week"
          label={t.sidePanelWeek.vsLastWeek}
          value={summary ? (delta === null ? "—" : t.sidePanelWeek.deltaPoints(delta)) : null}
          valueClassName={
            delta === null || delta === 0
              ? undefined
              : delta > 0
                ? "text-success"
                : "text-failure"
          }
          detail={
            summary &&
            (previousPercent === null
              ? t.sidePanelWeek.noLastWeek
              : t.sidePanelWeek.lastWeekDetail(previousPercent))
          }
        />
      </div>
    </section>
  );
}

/**
 * Una tarjeta de cifra. `value` o `detail` null significa que el primer
 * resumen aún no llegó: un skeleton del mismo alto ocupa su hueco para que
 * nada salte al llegar. Va en el color de la tarjeta, que contrasta con su
 * fondo `muted`.
 */
function WeekCard({
  name,
  label,
  value,
  valueClassName,
  detail,
}: {
  name: string;
  label: string;
  value: ReactNode | null;
  valueClassName?: string;
  detail: ReactNode | null;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-muted p-3" data-testid={`week-card-${name}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      {value === null ? (
        <Skeleton className="mt-1 h-7 w-14 bg-card" data-testid="side-panel-skeleton" />
      ) : (
        <div className={cn("mt-1 truncate text-xl font-bold tabular-nums", valueClassName)}>
          {value}
        </div>
      )}
      {detail === null ? (
        <Skeleton className="mt-0.5 h-4 w-24 bg-card" data-testid="side-panel-skeleton" />
      ) : (
        <div
          className="mt-0.5 truncate text-xs text-muted-foreground"
          title={typeof detail === "string" ? detail : undefined}
        >
          {detail}
        </div>
      )}
    </div>
  );
}
