import { NextResponse } from "next/server";
import {
  isUnauthorized,
  jsonError,
  requireUser,
  type AuthContext,
} from "@/app/api/_lib/auth";
import { toLinkedTaskDays } from "@/lib/habits";
import { getUserToday } from "@/lib/server-today";
import {
  activityRange,
  buildCategoryPanelSummary,
  buildHomePanelSummary,
  categoryWindow,
  previousWeekSpan,
  toHabitLinkedTasks,
  userWeek,
  type CategoryHabitLink,
  type CategoryPanelTask,
} from "@/lib/side-panel";
import { userDayRange } from "@/lib/timezone";
import { parseBoardScope } from "@/lib/task-board";
import type { Habit, HabitLog, Task } from "@/lib/types";

/**
 * El resumen del panel lateral: sólo lo que el cliente no puede derivar del
 * estado del `TaskBoard`. Recibe el mismo `scope` que `GET /api/tasks/board`,
 * validado con el mismo parser: `home` (las cifras de la semana del usuario y
 * del mismo tramo de la anterior, y los hábitos que hoy piden algo) o `category` (las métricas
 * de esa lista en los últimos 30 días). El cálculo vive en `lib/side-panel`;
 * aquí sólo se lee y se delega.
 */
export async function GET(request: Request) {
  const ctx = await requireUser();
  if (isUnauthorized(ctx)) return ctx;

  const scope = parseBoardScope(new URL(request.url).searchParams);
  if (!scope) return jsonError("invalid_scope", 400);
  if (scope.kind === "category") return categorySummary(ctx, scope.categoryId);

  const { today } = await getUserToday();
  const week = userWeek(today);
  // Desde el lunes de la semana pasada, para compararla con esta
  const previous = previousWeekSpan(today);

  const [tasks, habits, logs, links] = await Promise.all([
    ctx.supabase
      .from("tasks")
      .select("status, due_date")
      .gte("due_date", previous.start)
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

const TASK_COLUMNS =
  "id, title, category_id, status, due_date, completed_at, recurrence_type, recurrence_interval, recurrence_parent_id";

/**
 * El resumen de una lista. Lee sólo sus tareas: las que vencen en los últimos
 * 30 días, las cumplidas dentro del mapa de actividad y las recurrentes
 * pendientes (las series activas). Una id que no es de ninguna lista del
 * usuario no encuentra nada (RLS) y devuelve ceros.
 */
async function categorySummary(ctx: AuthContext, categoryId: string) {
  const { today, timeZone } = await getUserToday();
  const window = categoryWindow(today);
  const activity = activityRange(today);
  const tasksOfList = () =>
    ctx.supabase.from("tasks").select(TASK_COLUMNS).eq("category_id", categoryId);

  const [due, done, series, habits, logs, links] = await Promise.all([
    tasksOfList().gte("due_date", window.start).lte("due_date", window.end),
    tasksOfList()
      .eq("status", "yes")
      .gte("completed_at", userDayRange(activity.start, timeZone).start),
    tasksOfList()
      .eq("status", "pending")
      .in("recurrence_type", ["daily", "weekly", "monthly", "yearly"]),
    ctx.supabase.from("habits").select("*").order("created_at"),
    ctx.supabase.from("habit_logs").select("*"),
    ctx.supabase.from("habit_tasks").select("habit_id, tasks!inner(due_date, category_id)"),
  ]);
  const error =
    due.error ?? done.error ?? series.error ?? habits.error ?? logs.error ?? links.error;
  if (error) return jsonError(error.message, 500);

  // Las tres lecturas se solapan: cada tarea una sola vez
  const tasks = new Map<string, CategoryPanelTask>();
  for (const t of [
    ...(due.data ?? []),
    ...(done.data ?? []),
    ...(series.data ?? []),
  ] as CategoryPanelTask[]) {
    tasks.set(t.id, t);
  }

  return NextResponse.json(
    buildCategoryPanelSummary({
      categoryId,
      tasks: [...tasks.values()],
      habits: (habits.data ?? []) as Habit[],
      logs: (logs.data ?? []) as HabitLog[],
      links: (links.data ?? []).map((row) => {
        const task = row.tasks as unknown as { due_date: string; category_id: string };
        return {
          habit_id: row.habit_id as string,
          due_date: task.due_date,
          category_id: task.category_id,
        } satisfies CategoryHabitLink;
      }),
      today,
      timeZone,
    })
  );
}
