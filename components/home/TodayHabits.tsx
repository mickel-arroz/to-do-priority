"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { StreakBadge } from "@/components/habits/StreakBadge";
import { Check, X } from "@/components/icons";
import { CompletedStatusMenu } from "@/components/tasks/CompletedStatusMenu";
import { SwipeToResolve } from "@/components/tasks/SwipeToResolve";
import { TaskCompleteCheckbox } from "@/components/tasks/TaskCompleteCheckbox";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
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
        // El primer resumen aún no llegó
        <p className="text-sm text-muted-foreground">…</p>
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

const ROW_CLASSES = "min-h-12 gap-2.5 py-2 pl-2.5 pr-2";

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
  const { task } = item;
  const resolved = item.status !== "pending";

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
        {title}
      </span>
      {subtitle && (
        <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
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
      >
        {() => (
          <>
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
      className={cn("flex items-center rounded-lg border bg-card", ROW_CLASSES)}
      data-testid={`habit-task-${item.id}`}
      data-status={item.status}
    >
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
