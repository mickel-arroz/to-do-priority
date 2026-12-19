import { addDays, startOfWeek } from "date-fns";
import {
  computeHabitProgress,
  groupTaskDaysByHabit,
  type LinkedTaskDay,
} from "@/lib/habits";
import { formatDate, parseDate } from "@/lib/recurrence";
import type { Habit, HabitLog, Task, TaskStatus } from "@/lib/types";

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

/** Una tarea vinculada a un hábito que vence hoy. */
export type TodayHabitTask = Pick<Task, "id" | "title" | "status">;

/**
 * Un hábito activo que hoy pide algo: tiene al menos una tarea vinculada que
 * vence en el día del usuario. El estado de cada tarea es el de la lectura; en
 * el cliente manda el del `TaskBoard`, que cambia al instante.
 */
export type TodayHabit = {
  habitId: string;
  name: string;
  currentStreak: number;
  tasks: TodayHabitTask[];
};

/**
 * Las filas de `habit_tasks` leídas con su tarea embebida
 * (`select("habit_id, tasks!inner(id, title, status, due_date)")`).
 */
export function toHabitLinkedTasks(
  rows: { habit_id: unknown; tasks: unknown }[]
): HabitLinkedTask[] {
  return rows.map((row) => ({
    habit_id: row.habit_id as string,
    ...(row.tasks as Omit<HabitLinkedTask, "habit_id">),
  }));
}

/** Lo que el panel "Tu día" no puede derivar del estado del `TaskBoard`. */
export type HomePanelSummary = {
  week: WeekStats;
  bestStreak: BestStreak;
  todayHabits: TodayHabit[];
};

/** Una tarea vinculada a un hábito, con lo que el panel necesita mostrar. */
export type HabitLinkedTask = {
  habit_id: string;
  id: string;
  title: string;
  status: TaskStatus;
  due_date: string;
};

export type HomePanelInput = {
  /** Las tareas con vencimiento en la semana, en cualquier estado */
  tasks: Pick<Task, "status" | "due_date">[];
  habits: Habit[];
  logs: HabitLog[];
  /** El vencimiento de cada tarea vinculada de cada hábito, en cualquier estado */
  taskDays: LinkedTaskDay[];
  /**
   * Las tareas vinculadas a cada hábito, en cualquier estado; basta con las
   * que vencen hoy. Sin ellas no hay hábitos de hoy.
   */
  linkedTasks?: HabitLinkedTask[];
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
    todayHabits: habitsDueToday(input),
  };
}

/**
 * Los hábitos activos que hoy piden algo, en el orden de la lista de hábitos.
 * Un hábito sin tarea que venza hoy tiene un día neutro (ADR 0008) y no
 * aparece. Activo: ya empezó, no terminó ni pasó su fecha de fin.
 */
function habitsDueToday(input: HomePanelInput): TodayHabit[] {
  const { today } = input;
  const dueToday = new Map<string, TodayHabitTask[]>();
  for (const task of input.linkedTasks ?? []) {
    if (task.due_date !== today) continue;
    const list = dueToday.get(task.habit_id) ?? [];
    list.push({ id: task.id, title: task.title, status: task.status });
    dueToday.set(task.habit_id, list);
  }
  if (dueToday.size === 0) return [];

  const daysByHabit = groupTaskDaysByHabit(input.taskDays);
  const result: TodayHabit[] = [];
  for (const habit of input.habits) {
    const tasks = dueToday.get(habit.id);
    if (!tasks || !isActiveOn(habit, today)) continue;
    const progress = habitProgress(habit, input, daysByHabit);
    if (progress.isFinished) continue;
    result.push({
      habitId: habit.id,
      name: habit.name,
      currentStreak: progress.currentStreak,
      tasks,
    });
  }
  return result;
}

/** Ya empezó y su fecha de fin, si tiene, no pasó. */
function isActiveOn(habit: Habit, today: string): boolean {
  return habit.start_date <= today && (habit.end_date === null || habit.end_date >= today);
}

function habitProgress(
  habit: Habit,
  { logs, today }: HomePanelInput,
  daysByHabit: ReturnType<typeof groupTaskDaysByHabit>
) {
  return computeHabitProgress(
    habit,
    logs.filter((l) => l.habit_id === habit.id),
    daysByHabit.get(habit.id) ?? [],
    today
  );
}

/**
 * La racha actual más alta entre los hábitos activos: ni terminados ni con la
 * fecha de fin ya pasada. Las rachas salen de `computeHabitProgress`, con sus
 * reglas de días neutros y fallados (ADR 0005, 0008 y 0009). En un empate
 * gana el primero de la lista; sin ninguna racha viva, null.
 */
function bestCurrentStreak(input: HomePanelInput): BestStreak {
  const { habits, taskDays, today } = input;
  const daysByHabit = groupTaskDaysByHabit(taskDays);
  let best: BestStreak = null;
  for (const habit of habits) {
    if (habit.end_date !== null && habit.end_date < today) continue;
    const progress = habitProgress(habit, input, daysByHabit);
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
