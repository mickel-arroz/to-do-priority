import { NextResponse } from "next/server";
import { isUnauthorized, jsonError, requireUser } from "@/app/api/_lib/auth";
import { toLinkedTaskDays } from "@/lib/habits";
import { getUserToday } from "@/lib/server-today";
import {
  buildHomePanelSummary,
  toHabitLinkedTasks,
  userWeek,
} from "@/lib/side-panel";
import { parseBoardScope } from "@/lib/task-board";
import type { Habit, HabitLog, Task } from "@/lib/types";

/**
 * El resumen del panel lateral: sólo lo que el cliente no puede derivar del
 * estado del `TaskBoard`. Recibe el mismo `scope` que `GET /api/tasks/board`,
 * validado con el mismo parser. Por ahora sólo `home`: las cifras de la
 * semana del usuario, la mejor racha y los hábitos que hoy piden algo. El cálculo vive en `lib/side-panel`;
 * aquí sólo se lee y se delega.
 */
export async function GET(request: Request) {
  const ctx = await requireUser();
  if (isUnauthorized(ctx)) return ctx;

  const scope = parseBoardScope(new URL(request.url).searchParams);
  if (!scope) return jsonError("invalid_scope", 400);
  if (scope.kind !== "home") return jsonError("unsupported_scope", 400);

  const { today } = await getUserToday();
  const week = userWeek(today);

  const [tasks, habits, logs, links] = await Promise.all([
    ctx.supabase
      .from("tasks")
      .select("status, due_date")
      .gte("due_date", week.start)
      .lte("due_date", week.end),
    ctx.supabase.from("habits").select("*").order("created_at"),
    ctx.supabase.from("habit_logs").select("*"),
    // Qué días pedía algo cada hábito, como en la página de hábitos: lo que
    // distingue un día fallado de uno neutro (ADR 0008). La tarea completa
    // (id, título, estado) da también los hábitos que hoy piden algo.
    ctx.supabase
      .from("habit_tasks")
      .select("habit_id, tasks!inner(id, title, status, due_date)"),
  ]);
  const error = tasks.error ?? habits.error ?? logs.error ?? links.error;
  if (error) return jsonError(error.message, 500);

  return NextResponse.json(
    buildHomePanelSummary({
      tasks: (tasks.data ?? []) as Pick<Task, "status" | "due_date">[],
      habits: (habits.data ?? []) as Habit[],
      logs: (logs.data ?? []) as HabitLog[],
      taskDays: toLinkedTaskDays(links.data ?? []),
      linkedTasks: toHabitLinkedTasks(links.data ?? []),
      today,
    })
  );
}
