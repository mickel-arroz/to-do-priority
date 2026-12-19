"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { format } from "date-fns";
import { enUS, es as esLocale } from "date-fns/locale";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { api } from "@/lib/api/client";
import { useLocale } from "@/lib/i18n/locale-context";
import { parseDate } from "@/lib/recurrence";
import {
  userWeek,
  weekCompletionPercent,
  type HomePanelSummary,
} from "@/lib/side-panel";
import { cn } from "@/lib/utils";

/**
 * La sección "Esta semana" del panel "Tu día": cumplidas, resueltas, vencidas
 * y mejor racha.
 *
 * Las vencidas salen del estado del `TaskBoard`, así que cambian al instante
 * con lo que se resuelve o borra, y nunca del resumen, que podría llegar
 * atrasado. El resto lo trae `GET /api/side-panel/summary`, que se vuelve a
 * pedir con cada cambio guardado del board (que incluye los avisos en vivo de
 * otras pestañas) y con cada cambio del día del usuario. Mientras se recarga
 * se quedan los últimos valores.
 */
export function WeekSummary() {
  const { locale, t } = useLocale();
  const board = useTaskBoard();
  const titleId = useId();
  const [summary, setSummary] = useState<HomePanelSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.sidePanel
      .summary({ kind: "home" })
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      // Sin respuesta se quedan los últimos valores; el siguiente cambio
      // guardado lo vuelve a intentar
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [board.completedVersion, board.today]);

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
  const streak = summary?.bestStreak;

  return (
    <section
      aria-labelledby={titleId}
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
          name="streak"
          label={t.sidePanelWeek.bestStreak}
          value={
            summary ? (streak ? t.sidePanelWeek.streakDays(streak.value) : "—") : null
          }
          valueClassName={streak ? "text-streak" : undefined}
          detail={summary && (streak ? streak.habitName : t.sidePanelWeek.noStreak)}
        />
      </div>
    </section>
  );
}

/**
 * Una tarjeta de cifra. `value` null significa que el primer resumen aún no
 * llegó: se reserva el hueco para que nada salte al llegar.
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
      <div
        className={cn(
          "mt-1 truncate text-xl font-bold tabular-nums",
          value === null && "text-muted-foreground",
          valueClassName
        )}
      >
        {value ?? "…"}
      </div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground" title={typeof detail === "string" ? detail : undefined}>
        {detail ?? "\u00a0"}
      </div>
    </div>
  );
}
