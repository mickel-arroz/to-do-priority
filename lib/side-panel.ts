import { addDays, subDays, startOfWeek } from "date-fns";
import {
  computeHabitProgress,
  groupTaskDaysByHabit,
  type LinkedTaskDay,
} from "@/lib/habits";
import { formatDate, parseDate } from "@/lib/recurrence";
import { recurrenceSeriesKey } from "@/lib/tasks";
import type { Habit, HabitLog, Task, TaskStatus } from "@/lib/types";

/**
 * Un tramo de días, ambos incluidos (yyyy-MM-dd). `userWeek` da la semana de
 * calendario, de lunes a domingo; `previousWeekSpan`, un trozo de la anterior.
 */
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

/**
 * El mismo tramo de la semana anterior: de su lunes al mismo día de la semana
 * que hoy. Comparar con la semana pasada entera castigaría cada lunes.
 */
export function previousWeekSpan(today: string): Week {
  const { start } = userWeek(today);
  return {
    start: formatDate(subDays(parseDate(start), 7)),
    end: formatDate(subDays(parseDate(today), 7)),
  };
}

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
  /**
   * El mismo tramo de la semana anterior (`previousWeekSpan`): todo lo que
   * vencía en él, en cualquier estado, porque ya vencía
   */
  previousWeek: WeekStats;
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
  /** Las tareas con vencimiento en la semana o en la anterior, en cualquier estado */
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

  const previous = previousWeekSpan(input.today);
  const inPrevious = input.tasks.filter(
    (t) => t.due_date >= previous.start && t.due_date <= previous.end
  );

  return {
    week: { ...week, due: completed + failed + pendingDue, completed, failed },
    previousWeek: {
      ...previous,
      due: inPrevious.length,
      completed: inPrevious.filter((t) => t.status === "yes").length,
      failed: inPrevious.filter((t) => t.status === "no").length,
    },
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

/**
 * Un hábito activo hoy: ya empezó y su fecha de fin, si tiene, no pasó. Los
 * terminados por objetivo se descartan aparte, con su progreso. La misma regla
 * en todas las secciones del panel.
 */
function isActiveOn(habit: Habit, today: string): boolean {
  return habit.start_date <= today && (habit.end_date === null || habit.end_date >= today);
}

/** `computeHabitProgress` de un hábito con sus logs y sus días con tarea. */
function habitProgress(
  habit: Habit,
  { logs, today }: { logs: HabitLog[]; today: string },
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
 * Puntos de diferencia entre el porcentaje de cumplidas de esta semana y el
 * del mismo tramo de la anterior, ya redondeados como se muestran; null si en
 * alguna de las dos no vencía nada.
 */
export function weekDeltaPoints(
  current: Pick<WeekStats, "completed" | "due">,
  previous: Pick<WeekStats, "completed" | "due">
): number | null {
  const now = weekCompletionPercent(current);
  const before = weekCompletionPercent(previous);
  return now === null || before === null ? null : now - before;
}

/** El porcentaje de la tarjeta Cumplidas, o null si esta semana no vencía nada. */
export function weekCompletionPercent({
  completed,
  due,
}: Pick<WeekStats, "completed" | "due">): number | null {
  return due === 0 ? null : Math.round((completed / due) * 100);
}

// ---------------------------------------------------------------------------
// Panel "Esta lista"
// ---------------------------------------------------------------------------

/** Lo que el resumen de una lista lee de cada tarea. */
export type CategoryPanelTask = Pick<
  Task,
  | "id"
  | "title"
  | "category_id"
  | "status"
  | "due_date"
  | "completed_at"
  | "recurrence_type"
  | "recurrence_interval"
  | "recurrence_parent_id"
>;

/** Un vínculo de hábito con la lista y el vencimiento de su tarea. */
export type CategoryHabitLink = { habit_id: string; category_id: string; due_date: string };

/** Días que mira el panel de una lista, hoy incluido. */
export const CATEGORY_WINDOW_DAYS = 30;
/** Semanas del mapa de actividad, la última la del día del usuario. */
export const ACTIVITY_WEEKS = 5;

/** Los últimos 30 días del usuario, hoy incluido (yyyy-MM-dd). */
export function categoryWindow(today: string): Week {
  return {
    start: formatDate(addDays(parseDate(today), -(CATEGORY_WINDOW_DAYS - 1))),
    end: today,
  };
}

/** Las semanas del mapa de actividad: de lunes a domingo, la última la del usuario. */
export function activityRange(today: string): Week {
  const { start, end } = userWeek(today);
  return { start: formatDate(addDays(parseDate(start), -7 * (ACTIVITY_WEEKS - 1))), end };
}

/** Cumplidas, falladas y que vencían en la ventana de la lista. */
export type CategoryWindowStats = WeekStats;

export type ActivityDay = { date: string; completed: number };

export type RecurringSeriesStats = {
  /** La clave de la serie: el id de su primera instancia */
  seriesId: string;
  title: string;
  recurrenceType: Task["recurrence_type"];
  recurrenceInterval: number;
  /** Cumplidas con vencimiento en la ventana */
  completed: number;
  /** Las que vencían en la ventana hasta hoy, en cualquier estado */
  due: number;
};

export type CategoryHabitStats = {
  habitId: string;
  habitName: string;
  currentStreak: number;
  progress: number;
  /** Días objetivo, o null si el hábito es indefinido */
  target: number | null;
  percent: number | null;
};

/** Lo que el panel "Esta lista" no puede derivar del estado del `TaskBoard`. */
export type CategoryPanelSummary = {
  window: CategoryWindowStats;
  activity: Week & { days: ActivityDay[] };
  recurring: RecurringSeriesStats[];
  habits: CategoryHabitStats[];
};

export type CategoryPanelInput = {
  categoryId: string;
  /**
   * Tareas de la lista: las que vencen en la ventana o se cumplieron dentro
   * del mapa de actividad, en cualquier estado, y las recurrentes pendientes
   */
  tasks: CategoryPanelTask[];
  habits: Habit[];
  logs: HabitLog[];
  /** Todos los vínculos de cada hábito, con la lista de su tarea */
  links: CategoryHabitLink[];
  /** El día del usuario, yyyy-MM-dd */
  today: string;
  /** La zona del usuario, para saber en qué día suyo se cerró cada tarea */
  timeZone: string;
};

/** El día del usuario en el que cae un instante. */
function userDayOf(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}

/**
 * El resumen del panel "Esta lista". Como el de Inicio, recibe los datos ya
 * leídos y no toca la base.
 *
 * Las cifras sólo cuentan tareas que hoy están en la lista: una movida a otra
 * deja de contar aquí. Una tarea entra en la ventana por su vencimiento, igual
 * que en la semana de Inicio; las pendientes sólo cuando ya vencían. El mapa
 * de actividad, en cambio, pinta el día del usuario en que se cumplió cada
 * tarea: es cuándo actuó, no cuándo se le pedía.
 */
export function buildCategoryPanelSummary(input: CategoryPanelInput): CategoryPanelSummary {
  const { today } = input;
  const tasks = input.tasks.filter((t) => t.category_id === input.categoryId);
  const window = categoryWindow(today);
  const dueInWindow = (t: CategoryPanelTask) =>
    t.due_date >= window.start &&
    t.due_date <= window.end &&
    // Una cumplida antes de tiempo aún no vencía
    t.due_date <= today;

  const inWindow = tasks.filter(dueInWindow);
  const completed = inWindow.filter((t) => t.status === "yes").length;
  const failed = inWindow.filter((t) => t.status === "no").length;
  const pending = inWindow.filter((t) => t.status === "pending").length;

  return {
    window: { ...window, due: completed + failed + pending, completed, failed },
    activity: buildActivity(tasks, today, input.timeZone),
    recurring: buildRecurring(tasks, dueInWindow),
    habits: buildCategoryHabits(input),
  };
}

function buildActivity(tasks: CategoryPanelTask[], today: string, timeZone: string) {
  const range = activityRange(today);
  const counts = new Map<string, number>();
  for (const t of tasks) {
    if (t.status !== "yes" || !t.completed_at) continue;
    const day = userDayOf(t.completed_at, timeZone);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const days: ActivityDay[] = [];
  for (let i = 0; i < ACTIVITY_WEEKS * 7; i++) {
    const date = formatDate(addDays(parseDate(range.start), i));
    days.push({ date, completed: counts.get(date) ?? 0 });
  }
  return { ...range, days };
}

/** Intensidad de un día del mapa: 0 sin nada, 3 con tres o más cumplidas. */
export function activityLevel(completed: number): 0 | 1 | 2 | 3 {
  return Math.min(3, Math.max(0, completed)) as 0 | 1 | 2 | 3;
}

/**
 * Las series recurrentes de la lista: las que vencían algo en la ventana o
 * siguen activas con una instancia pendiente. El título y la cadencia son los
 * de su instancia más reciente, por si se editaron. Por título.
 */
function buildRecurring(
  tasks: CategoryPanelTask[],
  dueInWindow: (t: CategoryPanelTask) => boolean
): RecurringSeriesStats[] {
  const bySeries = new Map<string, { latest: CategoryPanelTask; stats: RecurringSeriesStats }>();
  for (const t of tasks) {
    if (t.recurrence_type === "none") continue;
    const counts = dueInWindow(t);
    if (!counts && t.status !== "pending") continue;
    const seriesId = recurrenceSeriesKey(t);
    const entry = bySeries.get(seriesId) ?? {
      latest: t,
      stats: {
        seriesId,
        title: t.title,
        recurrenceType: t.recurrence_type,
        recurrenceInterval: t.recurrence_interval,
        completed: 0,
        due: 0,
      },
    };
    if (t.due_date > entry.latest.due_date) entry.latest = t;
    if (counts) {
      entry.stats.due += 1;
      if (t.status === "yes") entry.stats.completed += 1;
    }
    bySeries.set(seriesId, entry);
  }
  return [...bySeries.values()]
    .map(({ latest, stats }) => ({
      ...stats,
      title: latest.title,
      recurrenceType: latest.recurrence_type,
      recurrenceInterval: latest.recurrence_interval,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * Los hábitos activos con alguna tarea vinculada en la lista. Su racha y su
 * progreso salen de `computeHabitProgress` con todas sus tareas vinculadas,
 * también las de otras listas: es el mismo hábito que en su página.
 */
function buildCategoryHabits({
  categoryId,
  habits,
  logs,
  links,
  today,
}: CategoryPanelInput): CategoryHabitStats[] {
  const here = new Set(links.filter((l) => l.category_id === categoryId).map((l) => l.habit_id));
  const daysByHabit = groupTaskDaysByHabit(links);
  const result: CategoryHabitStats[] = [];
  for (const habit of habits) {
    if (!here.has(habit.id)) continue;
    if (!isActiveOn(habit, today)) continue;
    const progress = habitProgress(habit, { logs, today }, daysByHabit);
    if (progress.isFinished) continue;
    result.push({
      habitId: habit.id,
      habitName: habit.name,
      currentStreak: progress.currentStreak,
      progress: progress.progress,
      target: progress.target,
      percent: progress.percent,
    });
  }
  return result;
}
