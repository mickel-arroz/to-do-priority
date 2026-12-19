"use client";

import { useId, useState } from "react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CategoryIcon } from "@/components/categories/CategoryIcon";
import { StreakBadge } from "@/components/habits/StreakBadge";
import { Check, X } from "@/components/icons";
import { CompletedStatusMenu } from "@/components/tasks/CompletedStatusMenu";
import { SwipeToResolve } from "@/components/tasks/SwipeToResolve";
import { TaskCompleteCheckbox } from "@/components/tasks/TaskCompleteCheckbox";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n/locale-context";
import type { HomePanelSummary } from "@/lib/side-panel";
import {
  resolveTodayHabits,
  type TodayHabitTaskView,
  type TodayHabitView,
} from "@/lib/today-habits";
import { cn } from "@/lib/utils";

/** Cuántos hábitos se ven antes de "Ver N más". */
const VISIBLE_HABITS = 3;

/**
 * La sección "Hábitos que piden algo hoy" del panel "Tu día": los hábitos
 * activos con alguna tarea vinculada que vence hoy (los demás tienen hoy un
 * día neutro).
 *
 * Cada fila es su tarea de hoy, con el mismo swipe y check que la fila del
 * listado y las acciones del `TaskBoard`, así que resolverla aquí la saca de
 * Pendientes en el main y resolverla allí cambia la fila aquí al instante. Qué
 * tareas son y la racha vienen del resumen, que se vuelve a pedir tras cada
 * cambio guardado; el estado, siempre del board.
 */
export function TodayHabits({ summary }: { summary: HomePanelSummary | null }) {
  const t = useT();
  const board = useTaskBoard();
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);

  const view = summary
    ? resolveTodayHabits(summary.todayHabits, {
        pending: board.tasks,
        completedToday: board.completedToday,
      })
    : null;
  const hidden = view ? Math.max(0, view.habits.length - VISIBLE_HABITS) : 0;
  const shown = view
    ? expanded
      ? view.habits
      : view.habits.slice(0, VISIBLE_HABITS)
    : [];

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={!view}
      className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground"
      data-testid="side-panel-habits"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={titleId} className="font-semibold">
          {t.sidePanelHabits.title}
        </h3>
        <Link
          href="/habits"
          aria-label={t.sidePanelHabits.seeHabitsLabel}
          className="shrink-0 text-sm font-medium text-primary hover:underline"
          data-testid="side-panel-habits-link"
        >
          {t.sidePanelHabits.seeHabits}
        </Link>
      </div>

      {view && view.total > 0 && (
        <p className="-mt-1 text-xs text-muted-foreground" data-testid="side-panel-habits-count">
          {t.sidePanelHabits.upToDate(view.done, view.total)}
        </p>
      )}

      {!view ? (
        <TodayHabitsSkeleton />
      ) : view.total === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="side-panel-habits-empty">
          {t.sidePanelHabits.empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((habit) => (
            <li key={habit.habitId}>
              <HabitRow habit={habit} />
            </li>
          ))}
        </ul>
      )}

      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="self-start rounded-md px-1 py-1 text-sm font-medium text-primary hover:underline"
          data-testid="side-panel-habits-more"
        >
          {expanded ? t.sidePanelHabits.showLess : t.sidePanelHabits.showMore(hidden)}
        </button>
      )}
    </section>
  );
}

/**
 * Mientras llega el primer resumen: la línea de "X de Y al día" y tres filas
 * con la forma de una fila de hábito (check, nombre, tarea y racha).
 */
function TodayHabitsSkeleton() {
  return (
    <>
      <Skeleton className="-mt-1 h-4 w-20" data-testid="side-panel-skeleton" />
      <ul className="flex flex-col gap-2">
        {Array.from({ length: VISIBLE_HABITS }, (_, i) => (
          <li
            key={i}
            className={cn("flex items-center rounded-lg border bg-card", ROW_CLASSES)}
            data-testid="side-panel-skeleton"
          >
            <Skeleton className="size-6 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Un hábito. Con una sola tarea hoy, la fila es esa tarea; con varias, se
 * despliega en una fila por tarea bajo el nombre del hábito.
 */
function HabitRow({ habit }: { habit: TodayHabitView }) {
  const t = useT();
  const testProps = {
    "data-testid": `habit-row-${habit.habitId}`,
    "data-status": habit.status,
  };

  if (habit.tasks.length === 1) {
    return (
      <div {...testProps}>
        <HabitTaskRow
          item={habit.tasks[0]}
          title={habit.name}
          subtitle={habit.tasks[0].title}
          streak={habit.currentStreak}
        />
      </div>
    );
  }

  const done = habit.tasks.filter((task) => task.status !== "pending").length;
  return (
    <div {...testProps} className="flex flex-col gap-1.5 rounded-lg border bg-muted p-2">
      <div className="flex items-center gap-2 px-1">
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-sm font-medium",
            habit.status !== "pending" && "text-muted-foreground line-through"
          )}
        >
          {habit.name}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {t.sidePanelHabits.tasksDone(done, habit.tasks.length)}
        </span>
        <StreakBadge streak={habit.currentStreak} />
      </div>
      {habit.tasks.map((item) => (
        <HabitTaskRow key={item.id} item={item} title={item.title} />
      ))}
    </div>
  );
}

const ROW_CLASSES = "min-h-12 gap-2.5 py-2 pl-3.5 pr-2";

/**
 * El color de la lista de la tarea, o el primario si la lista no tiene uno.
 * Tiñe la fila de forma opaca (mezclado sobre la tarjeta, como las secciones
 * de lista de Inicio) para que la cuadrícula de fondo nunca se vea.
 */
function listTint(color: string): CSSProperties {
  return {
    backgroundColor: `color-mix(in oklab, ${color} 10%, var(--card))`,
    borderColor: `color-mix(in oklab, ${color} 35%, var(--card))`,
  };
}

/**
 * Una tarea de hoy de un hábito. Pendiente: se desliza o se marca con el
 * check, como en el listado. Resuelta: el check abre el menú de estado, que
 * también la devuelve a pendiente.
 */
function HabitTaskRow({
  item,
  title,
  subtitle,
  streak,
}: {
  item: TodayHabitTaskView;
  title: string;
  subtitle?: string;
  streak?: number;
}) {
  const board = useTaskBoard();
  const t = useT();
  const { task } = item;
  const resolved = item.status !== "pending";
  const list = task ? board.categories.find((c) => c.id === task.category_id) : undefined;
  const color = list ? (list.color ?? "var(--primary)") : null;
  const listName = list ? (list.is_default ? t.categories.general : list.name) : null;

  // El icono de la lista va junto a la tarea: en la última línea de texto
  const listIcon = list && (
    <>
      <CategoryIcon
        icon={list.icon}
        color={color}
        className="mr-1.5 inline size-3.5 shrink-0 align-[-2px]"
      />
      <span className="sr-only">{listName}: </span>
    </>
  );
  // Barra del color de la lista, como la de prioridad en la fila del listado
  const bar = color && (
    <span
      className="absolute inset-y-0 left-0 w-1.5 rounded-l-lg"
      style={{ backgroundColor: color }}
      aria-hidden
      data-testid="habit-task-list-bar"
    />
  );

  const text = (onOpen?: () => void) => (
    <button
      type="button"
      className="min-w-0 flex-1 text-left"
      onClick={onOpen}
      disabled={!onOpen}
      data-testid="habit-task-title"
    >
      <span
        className={cn(
          "block truncate text-sm font-medium",
          resolved && "text-muted-foreground line-through"
        )}
      >
        {!subtitle && listIcon}
        {title}
      </span>
      {subtitle && (
        <span className="block truncate text-xs text-muted-foreground">
          {listIcon}
          {subtitle}
        </span>
      )}
    </button>
  );
  const badge = streak !== undefined && <StreakBadge streak={streak} />;

  if (task && !resolved) {
    return (
      <SwipeToResolve
        testId={`habit-task-${item.id}`}
        onResolve={(status) => board.completeTask(task, status)}
        cardClassName={(swiping) => cn(ROW_CLASSES, swiping && "border-transparent")}
        // Mientras se desliza pierde el color, como la fila del listado pierde el
        // de prioridad, para que se lea el fondo verde o rojo que asoma
        cardStyle={(swiping) => (color && !swiping ? listTint(color) : undefined)}
      >
        {(swiping) => (
          <>
            {!swiping && bar}
            <TaskCompleteCheckbox task={task} onComplete={board.completeTask} />
            {text(() => board.openDetail(task))}
            {badge}
          </>
        )}
      </SwipeToResolve>
    );
  }

  return (
    <div
      className={cn("relative flex items-center overflow-hidden rounded-lg border bg-card", ROW_CLASSES)}
      style={color ? listTint(color) : undefined}
      data-testid={`habit-task-${item.id}`}
      data-status={item.status}
    >
      {bar}
      {task ? <CompletedStatusMenu task={task} /> : <StaticMark status={item.status} />}
      {text(task ? () => board.openDetail(task) : undefined)}
      {badge}
    </div>
  );
}

/** La marca de una tarea resuelta que el board no tiene: sin acciones. */
function StaticMark({ status }: { status: "pending" | "yes" | "no" }) {
  const t = useT();
  const yes = status === "yes";
  return (
    <span
      role="img"
      aria-label={yes ? t.sidePanelHabits.statusYes : t.sidePanelHabits.statusNo}
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-md text-on-strong",
        yes ? "bg-success" : "bg-failure"
      )}
    >
      {yes ? <Check className="size-3.5" /> : <X className="size-3.5" />}
    </span>
  );
}
