"use client";

import { Link2, ListChecks, Timer } from "@/components/icons";
import { PriorityTag } from "@/components/tasks/PriorityTag";
import { SwipeToResolve } from "@/components/tasks/SwipeToResolve";
import { TaskCompleteCheckbox } from "@/components/tasks/TaskCompleteCheckbox";
import { TaskDueDate } from "@/components/tasks/TaskDueDate";
import { priorityClasses } from "@/lib/priority";
import { useLocale } from "@/lib/i18n/locale-context";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type TaskRowProps = {
  task: Task;
  today: string;
  onComplete: (task: Task, status: "yes" | "no") => void;
  onOpenPomodoro: (task: Task) => void;
  onOpenDetail: (task: Task) => void;
};

/**
 * Swipeable task row. Dragging right past the threshold completes it
 * satisfactorily ('yes', green), left completes it unsatisfactorily ('no',
 * red). The leading checkbox opens a menu with the same actions (mark
 * done/failed); the priority is a small colored tag next to the due date.
 */
export function TaskRow({
  task,
  today,
  onComplete,
  onOpenPomodoro,
  onOpenDetail,
}: TaskRowProps) {
  const { t } = useLocale();
  const p = priorityClasses[task.priority];

  const doneSubtasks = task.subtasks?.filter((s) => s.is_done).length ?? 0;
  const totalSubtasks = task.subtasks?.length ?? 0;

  return (
    <SwipeToResolve
      testId={`task-row-${task.id}`}
      onResolve={(status) => onComplete(task, status)}
      // While swiping (or leaving) the priority chrome disappears completely:
      // no colored border, no thick side bar
      cardClassName={(swiping) =>
        cn("gap-3 py-3 pl-4 pr-3", swiping ? "border-transparent" : cn(p.soft, p.ring))
      }
    >
      {(swiping) => (
        <>
          {/* Thick priority bar: the color must not go unnoticed (hidden while swiping) */}
          {!swiping && (
            <div
              className={cn("absolute inset-y-0 left-0 w-1.5 rounded-l-lg", p.bar)}
              aria-hidden
            />
          )}

          {/* Checkbox: opens a menu to mark the task done or failed */}
          <TaskCompleteCheckbox task={task} onComplete={onComplete} />

          <button
            className="min-w-0 flex-1 text-left"
            onClick={() => onOpenDetail(task)}
            data-testid="task-title"
          >
            <span className="block truncate text-sm font-medium">{task.title}</span>
            <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              <PriorityTag priority={task.priority} />
              <TaskDueDate task={task} today={today} />
              {totalSubtasks > 0 && (
                <span className="flex items-center gap-1">
                  <ListChecks className="size-3.5" />
                  {doneSubtasks}/{totalSubtasks}
                </span>
              )}
              {task.link && <Link2 className="size-3.5" />}
            </span>
          </button>

          {task.pomodoro_minutes > 0 && (
            <button
              onClick={() => onOpenPomodoro(task)}
              aria-label={t.pomodoro.title}
              className="shrink-0 rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-primary"
              data-testid="pomodoro-button"
            >
              <Timer className="size-5" />
            </button>
          )}
        </>
      )}
    </SwipeToResolve>
  );
}
