"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { enUS, es as esLocale } from "date-fns/locale";
import { StreakBadge } from "@/components/habits/StreakBadge";
import { SidePanel } from "@/components/layout/SidePanel";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { usePanelSummary } from "@/hooks/usePanelSummary";
import { useLocale } from "@/lib/i18n/locale-context";
import { parseDate } from "@/lib/recurrence";
import {
  activityLevel,
  weekCompletionPercent,
  type CategoryPanelSummary,
} from "@/lib/side-panel";
import { cn } from "@/lib/utils";

/**
 * Fondo de cada nivel del mapa de actividad. Mezclas opacas del color primario
 * con la tarjeta, para que sigan el tema y no dejen ver la cuadrícula.
 */
const LEVEL_CLASS = [
  "bg-muted",
  "bg-[color-mix(in_oklab,var(--primary)_30%,var(--card))]",
  "bg-[color-mix(in_oklab,var(--primary)_60%,var(--card))]",
  "bg-primary",
] as const;

/**
 * El panel "Esta lista" de la página de una lista: métricas de esa lista en
 * los últimos 30 días del usuario.
 *
 * Vive dentro del `TaskBoard` de la lista, como el de Inicio: las vencidas
 * salen de su estado y cambian al instante; el resto lo trae
 * `GET /api/side-panel/summary?scope=category`, que se vuelve a pedir con
 * cada cambio guardado del board (también los avisos en vivo y los datos
 * nuevos tras guardar el formulario, que es cuando una tarea cambia de lista)
 * y con cada cambio de día. Mientras se recarga se quedan los últimos valores.
 */
export function CategorySidePanel({ categoryId }: { categoryId: string }) {
  const { t } = useLocale();
  return (
    <SidePanel label={t.sidePanelList.title}>
      <CategorySummary categoryId={categoryId} />
    </SidePanel>
  );
}

function CategorySummary({ categoryId }: { categoryId: string }) {
  const { t } = useLocale();
  const board = useTaskBoard();
  const summary = usePanelSummary({ kind: "category", categoryId });

  const overdue = board.tasks.filter(
    (task) => task.category_id === categoryId && task.due_date < board.today
  ).length;

  const stats = summary?.window;
  const percent = stats ? weekCompletionPercent(stats) : null;

  return (
    <>
      <div className="flex items-baseline justify-between gap-2 px-0.5 pt-1">
        <h2 className="text-lg font-bold">{t.sidePanelList.title}</h2>
        <span className="text-sm text-muted-foreground">{t.sidePanelList.period}</span>
      </div>

      <div className="grid grid-cols-3 gap-2" data-testid="list-cards">
        <StatCard
          name="completed"
          label={t.sidePanelList.completed}
          value={stats ? (percent === null ? "—" : `${percent}%`) : null}
          valueClassName={percent !== null ? "text-success" : undefined}
          detail={
            stats
              ? stats.due === 0
                ? t.sidePanelList.nothingDue
                : t.sidePanelList.completedDetail(stats.completed, stats.due)
              : null
          }
        />
        <StatCard
          name="resolved"
          label={t.sidePanelList.resolved}
          value={stats ? stats.completed + stats.failed : null}
          detail={
            stats ? t.sidePanelList.resolvedDetail(stats.completed, stats.failed) : null
          }
        />
        <StatCard
          name="overdue"
          label={t.sidePanelList.overdue}
          value={overdue}
          valueClassName={overdue > 0 ? "text-failure" : undefined}
          detail={t.sidePanelList.overdueDetail}
        />
      </div>

      <ActivitySection summary={summary} />
      <RecurringSection summary={summary} />
      <HabitsSection summary={summary} />
    </>
  );
}

/**
 * Una tarjeta de cifra. `value` null significa que el primer resumen aún no
 * llegó: un skeleton del mismo alto ocupa su hueco para que nada salte. El detalle va en
 * el `title`, porque en un tercio del panel no cabe.
 */
function StatCard({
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
  detail: string | null;
}) {
  return (
    <div
      className="min-w-0 rounded-xl border bg-card px-3 py-2.5 text-card-foreground"
      data-testid={`list-card-${name}`}
      title={detail ?? undefined}
    >
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      {value === null ? (
        <Skeleton className="mt-0.5 h-8 w-12" data-testid="side-panel-skeleton" />
      ) : (
        <div className={cn("mt-0.5 truncate text-2xl font-bold tabular-nums", valueClassName)}>
          {value}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  action,
  testId,
  loading,
  children,
}: {
  title: string;
  action?: ReactNode;
  testId: string;
  /** El primer resumen aún no llegó */
  loading: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      aria-busy={loading}
      className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground"
      data-testid={testId}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id={titleId}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function ActivitySection({ summary }: { summary: CategoryPanelSummary | null }) {
  const { locale, t } = useLocale();
  const board = useTaskBoard();
  const dateLocale = locale === "es" ? esLocale : enUS;

  return (
    <Section title={t.sidePanelList.activity} testId="list-activity" loading={!summary}>
      <div
        role="img"
        aria-label={t.sidePanelList.activityLabel}
        className="grid grid-cols-7 gap-1"
      >
        {summary
          ? summary.activity.days.map((day) => {
              const future = day.date > board.today;
              const label = t.sidePanelList.activityDay(
                format(parseDate(day.date), "EEE d MMM", { locale: dateLocale }),
                day.completed
              );
              return (
                <span
                  key={day.date}
                  title={future ? undefined : label}
                  data-testid={`activity-${day.date}`}
                  data-level={future ? "future" : activityLevel(day.completed)}
                  className={cn(
                    "h-7 rounded-sm",
                    future
                      ? "border border-dashed bg-card"
                      : LEVEL_CLASS[activityLevel(day.completed)]
                  )}
                />
              );
            })
          : Array.from({ length: 35 }, (_, i) => (
              <Skeleton key={i} className="h-7 rounded-sm" data-testid="side-panel-skeleton" />
            ))}
      </div>
      <div
        aria-hidden
        className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground"
      >
        {t.sidePanelList.weekdays.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
    </Section>
  );
}

function RecurringSection({ summary }: { summary: CategoryPanelSummary | null }) {
  const { t } = useLocale();
  return (
    <Section title={t.sidePanelList.recurring} testId="list-recurring" loading={!summary}>
      {!summary ? (
        <ul className="flex flex-col">
          {[0, 1, 2].map((i) => (
            <li
              key={i}
              className="flex min-h-8 items-center justify-between gap-3"
              data-testid="side-panel-skeleton"
            >
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3.5 w-1/3" />
            </li>
          ))}
        </ul>
      ) : summary.recurring.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.sidePanelList.noRecurring}</p>
      ) : (
        <ul className="flex flex-col">
          {summary.recurring.map((series) => (
            <li
              key={series.seriesId}
              className="flex min-h-8 items-center justify-between gap-3 text-sm"
              data-testid={`recurring-${series.seriesId}`}
            >
              <span className="min-w-0 truncate">{series.title}</span>
              <span className="shrink-0 text-muted-foreground">
                {series.recurrenceType !== "none" &&
                  t.sidePanelList.cadence(series.recurrenceType, series.recurrenceInterval)}
                {" · "}
                {t.sidePanelList.timesOf(series.completed, series.due)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function HabitsSection({ summary }: { summary: CategoryPanelSummary | null }) {
  const { t } = useLocale();
  return (
    <Section
      title={t.sidePanelList.habits}
      testId="list-habits"
      loading={!summary}
      action={
        <Link
          href="/habits"
          aria-label={t.sidePanelList.seeHabitsLabel}
          className="-my-3 inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary hover:underline"
        >
          {t.sidePanelList.seeHabits}
        </Link>
      }
    >
      {!summary ? (
        <ul className="flex flex-col gap-3">
          {[0, 1].map((i) => (
            <li key={i} className="flex flex-col gap-1.5" data-testid="side-panel-skeleton">
              <div className="flex min-h-11 items-center gap-2">
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-5 w-9 rounded-full" />
              </div>
              <Skeleton className="h-1.5 w-full rounded-full" />
              <Skeleton className="h-3 w-1/3" />
            </li>
          ))}
        </ul>
      ) : summary.habits.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.sidePanelList.noHabits}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {summary.habits.map((habit) => (
            <li
              key={habit.habitId}
              className="flex flex-col gap-1.5"
              data-testid={`list-habit-${habit.habitId}`}
            >
              <div className="flex items-center gap-2">
                <Link
                  href={`/habits/${habit.habitId}`}
                  className="flex min-h-11 min-w-0 flex-1 items-center truncate hover:underline"
                >
                  {habit.habitName}
                </Link>
                <StreakBadge streak={habit.currentStreak} />
              </div>
              {habit.target !== null ? (
                <>
                  <Progress value={habit.percent ?? 0} className="h-1.5" />
                  <span className="text-xs text-muted-foreground">
                    {t.sidePanelList.habitDaysOf(habit.progress, habit.target)}
                  </span>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {t.sidePanelList.habitIndefinite(habit.progress)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
