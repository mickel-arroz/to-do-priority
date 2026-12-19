"use client";

import { useState } from "react";
import { addDays, format } from "date-fns";
import { enUS, es as esLocale } from "date-fns/locale";
import { Check, ChevronRight, Timer, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { pickFocus, skipFocus } from "@/lib/focus";
import { useLocale } from "@/lib/i18n/locale-context";
import { priorityClasses, priorityLabel } from "@/lib/priority";
import { formatDate, parseDate } from "@/lib/recurrence";
import { partitionTasks } from "@/lib/tasks";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Duración del pomodoro de la tarea como en el temporizador: mm:ss. */
function pomodoroTime(minutes: number): string {
  return `${String(minutes).padStart(2, "0")}:00`;
}

/**
 * "Siguiente foco" del panel "Tu día": sugiere una sola tarea, la primera de
 * Pendientes (las que vencen hasta el día del usuario, en su mismo orden).
 * Todas sus acciones son las del `TaskBoard`, así que el foco y el contenido
 * principal cambian juntos: mismos toasts, misma siguiente instancia de las
 * recurrentes y misma reversión si el guardado falla. Saltar sólo vive en el
 * estado de este componente: no se persiste ni llama a la API.
 */
export function NextFocus() {
  const { locale, t } = useLocale();
  const board = useTaskBoard();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  const dateLocale = locale === "es" ? esLocale : enUS;

  const { pending, upcoming } = partitionTasks(board.tasks, board.today);
  const focus = pickFocus(pending, skipped);

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground"
      data-testid="side-panel-focus"
      aria-labelledby="side-panel-focus-title"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="side-panel-focus-title"
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          {t.sidePanel.focusTitle}
        </h3>
        {focus && (
          <span className="text-xs text-muted-foreground" data-testid="focus-position">
            {t.sidePanel.focusPosition(focus.position, focus.total)}
          </span>
        )}
      </div>

      {focus ? (
        <FocusTask
          task={focus.task}
          canSkip={focus.total > 1}
          onSkip={() => setSkipped((prev) => skipFocus(pending, prev))}
        />
      ) : (
        <div className="flex items-center gap-2.5 text-sm">
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"
            aria-hidden="true"
          >
            <Check className="size-4" />
          </span>
          <p>
            {upcoming.length > 0
              ? t.sidePanel.focusNothingDue(
                  upcoming[0].title,
                  format(parseDate(upcoming[0].due_date), "EEE d MMM", {
                    locale: dateLocale,
                  })
                )
              : t.sidePanel.focusAllClear}
          </p>
        </div>
      )}
    </section>
  );
}

/** La tarea en foco con sus acciones. */
function FocusTask({
  task,
  canSkip,
  onSkip,
}: {
  task: Task;
  canSkip: boolean;
  onSkip: () => void;
}) {
  const { locale, t } = useLocale();
  const board = useTaskBoard();
  const dateLocale = locale === "es" ? esLocale : enUS;
  const overdue = task.due_date < board.today;
  const due = overdue
    ? task.due_date === formatDate(addDays(parseDate(board.today), -1))
      ? t.sidePanel.focusDueYesterday
      : t.sidePanel.focusDueOn(
          format(parseDate(task.due_date), "d MMM", { locale: dateLocale })
        )
    : t.sidePanel.focusDueToday;
  const hasPomodoro = task.pomodoro_minutes > 0;
  const iconButton = "size-10 shrink-0 bg-card";

  return (
    <>
      <div className="flex items-start gap-2.5">
        <span
          className={cn("h-10 w-1 shrink-0 rounded-full", priorityClasses[task.priority].bar)}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="break-words font-semibold leading-snug" data-testid="focus-title">
            {task.title}
          </div>
          <div
            className={cn(
              "mt-0.5 text-sm",
              overdue ? "font-medium text-failure" : "text-muted-foreground"
            )}
          >
            {priorityLabel(task.priority, t)} · {due}
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        {hasPomodoro ? (
          <>
            <Button className="h-10 flex-1" onClick={() => board.openPomodoro(task)}>
              <Timer className="size-4" />
              {t.sidePanel.focusPomodoro(pomodoroTime(task.pomodoro_minutes))}
            </Button>
            <Button
              variant="outline"
              size="icon"
              className={cn(iconButton, "text-success hover:text-success")}
              aria-label={t.sidePanel.focusMarkDone}
              title={t.sidePanel.focusMarkDone}
              onClick={() => board.completeTask(task, "yes")}
            >
              <Check className="size-4" />
            </Button>
          </>
        ) : (
          <>
            <Button className="h-10 flex-1" onClick={() => board.completeTask(task, "yes")}>
              <Check className="size-4" />
              {t.sidePanel.focusMarkDone}
            </Button>
            <Button
              variant="outline"
              size="icon"
              className={cn(iconButton, "text-failure hover:text-failure")}
              aria-label={t.sidePanel.focusMarkFailed}
              title={t.sidePanel.focusMarkFailed}
              onClick={() => board.completeTask(task, "no")}
            >
              <X className="size-4" />
            </Button>
          </>
        )}
        <Button
          variant="outline"
          size="icon"
          className={cn(iconButton, "text-muted-foreground")}
          aria-label={t.sidePanel.focusSkip}
          title={t.sidePanel.focusSkip}
          disabled={!canSkip}
          onClick={onSkip}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>

      {!hasPomodoro && (
        <p className="text-xs text-muted-foreground">
          {t.sidePanel.focusNoPomodoro} ·{" "}
          <button
            type="button"
            className="font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => board.openDetail(task)}
          >
            {t.sidePanel.focusAddPomodoro}
          </button>
        </p>
      )}
    </>
  );
}
