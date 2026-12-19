import { addDays, startOfWeek } from "date-fns";
import {
  computeHabitProgress,
  groupTaskDaysByHabit,
  type LinkedTaskDay,
} from "@/lib/habits";
import { formatDate, parseDate } from "@/lib/recurrence";
import type { Habit, HabitLog, Task } from "@/lib/types";

/** Una semana de calendario, de lunes a domingo, ambos incluidos (yyyy-MM-dd). */
export type Week = { start: string; end: string };

/**
 * La semana del día del usuario (ADR 0003): del lunes al domingo que lo
 * contienen. Se calcula sobre la fecha ya resuelta en su zona, nunca sobre
 * la del servidor.
 */
export function userWeek(today: string): Week {
  const monday = startOfWeek(parseDate(today), { weekStartsOn: 1 });
  return { start: formatDate(monday), end: formatDate(addDays(monday, 6)) };
}

/** Las cifras de la semana del usuario en la tarjeta de Cumplidas y Resueltas. */
export type WeekStats = Week & {
  /** Las que vencían en la semana hasta hoy: cumplidas + falladas + pendientes */
  due: number;
  /** Cerradas como cumplidas, con vencimiento en la semana */
  completed: number;
  /** Cerradas como falladas, con vencimiento en la semana */
  failed: number;
};

/** La racha actual más alta entre los hábitos activos, o null si no hay ninguna. */
export type BestStreak = { value: number; habitId: string; habitName: string } | null;

/** Lo que el panel "Tu día" no puede derivar del estado del `TaskBoard`. */
export type HomePanelSummary = { week: WeekStats; bestStreak: BestStreak };

export type HomePanelInput = {
  /** Las tareas con vencimiento en la semana, en cualquier estado */
  tasks: Pick<Task, "status" | "due_date">[];
  habits: Habit[];
  logs: HabitLog[];
  /** El vencimiento de cada tarea vinculada de cada hábito, en cualquier estado */
  taskDays: LinkedTaskDay[];
  /** El día del usuario, yyyy-MM-dd */
  today: string;
};

/**
 * El resumen del panel "Tu día". Recibe los datos ya leídos y no toca la
 * base, así que el endpoint sólo lee y delega.
 *
 * Una tarea pertenece a la semana por su vencimiento, igual que un día de
 * hábito (ADR 0005): cumplir el martes algo que vence el viernes cuenta esta
 * semana. Las pendientes sólo entran en el denominador cuando ya vencían, es
 * decir hasta hoy incluido; las del resto de la semana aún no se pedían.
 */
export function buildHomePanelSummary(input: HomePanelInput): HomePanelSummary {
  const week = userWeek(input.today);
  const inWeek = input.tasks.filter(
    (t) => t.due_date >= week.start && t.due_date <= week.end
  );
  const completed = inWeek.filter((t) => t.status === "yes").length;
  const failed = inWeek.filter((t) => t.status === "no").length;
  const pendingDue = inWeek.filter(
    (t) => t.status === "pending" && t.due_date <= input.today
  ).length;

  return {
    week: { ...week, due: completed + failed + pendingDue, completed, failed },
    bestStreak: bestCurrentStreak(input),
  };
}

/**
 * La racha actual más alta entre los hábitos activos: ni terminados ni con la
 * fecha de fin ya pasada. Las rachas salen de `computeHabitProgress`, con sus
 * reglas de días neutros y fallados (ADR 0005, 0008 y 0009). En un empate
 * gana el primero de la lista; sin ninguna racha viva, null.
 */
function bestCurrentStreak({ habits, logs, taskDays, today }: HomePanelInput): BestStreak {
  const daysByHabit = groupTaskDaysByHabit(taskDays);
  let best: BestStreak = null;
  for (const habit of habits) {
    if (habit.end_date !== null && habit.end_date < today) continue;
    const progress = computeHabitProgress(
      habit,
      logs.filter((l) => l.habit_id === habit.id),
      daysByHabit.get(habit.id) ?? [],
      today
    );
    if (progress.isFinished || progress.currentStreak === 0) continue;
    if (!best || progress.currentStreak > best.value) {
      best = { value: progress.currentStreak, habitId: habit.id, habitName: habit.name };
    }
  }
  return best;
}

/** El porcentaje de la tarjeta Cumplidas, o null si esta semana no vencía nada. */
export function weekCompletionPercent({
  completed,
  due,
}: Pick<WeekStats, "completed" | "due">): number | null {
  return due === 0 ? null : Math.round((completed / due) * 100);
}
