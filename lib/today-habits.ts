import type { TodayHabit } from "@/lib/side-panel";
import type { Task, TaskStatus } from "@/lib/types";

/** Una tarea de hoy de un hábito, con el estado que manda en el cliente. */
export type TodayHabitTaskView = {
  id: string;
  title: string;
  status: TaskStatus;
  /**
   * La tarea del `TaskBoard`, sobre la que actúan el swipe y el check. Null
   * si el board no la tiene (resuelta fuera del día del usuario): entonces se
   * muestra con el estado de la lectura, sin acciones.
   */
  task: Task | null;
};

/** Un hábito de hoy con su día derivado de sus tareas. */
export type TodayHabitView = Omit<TodayHabit, "tasks"> & {
  tasks: TodayHabitTaskView[];
  /**
   * Pendiente mientras le quede alguna tarea pendiente; cumplido sólo si todas
   * quedaron cumplidas; si no, fallado. El hábito nunca se marca directamente.
   */
  status: TaskStatus;
};

export type TodayHabitsView = {
  /** Los pendientes primero; dentro de cada grupo, el orden del resumen */
  habits: TodayHabitView[];
  /** Hábitos ya cumplidos hoy */
  done: number;
  total: number;
};

/**
 * Los hábitos que hoy piden algo, con el estado de cada tarea tomado del
 * `TaskBoard`: lo que se resuelve o deshace en el contenido principal cambia
 * aquí al instante, sin esperar al resumen, que sólo aporta qué tareas son y
 * la racha.
 *
 * Una tarea que la lectura daba por pendiente y que el board ya no tiene se
 * borró o dejó de vencer hoy: desaparece, y el hábito con ella si no le queda
 * ninguna.
 */
export function resolveTodayHabits(
  habits: TodayHabit[],
  board: { pending: Task[]; completedToday: Task[] }
): TodayHabitsView {
  const pending = new Map(board.pending.map((t) => [t.id, t]));
  const completed = new Map(board.completedToday.map((t) => [t.id, t]));

  const views: TodayHabitView[] = [];
  for (const habit of habits) {
    const tasks: TodayHabitTaskView[] = [];
    for (const read of habit.tasks) {
      const task = pending.get(read.id) ?? completed.get(read.id);
      if (task) {
        tasks.push({ id: task.id, title: task.title, status: task.status, task });
      } else if (read.status !== "pending") {
        tasks.push({ ...read, task: null });
      }
    }
    if (tasks.length === 0) continue;
    views.push({ ...habit, tasks, status: habitDayStatus(tasks) });
  }

  return {
    habits: [
      ...views.filter((h) => h.status === "pending"),
      ...views.filter((h) => h.status !== "pending"),
    ],
    done: views.filter((h) => h.status === "yes").length,
    total: views.length,
  };
}

function habitDayStatus(tasks: TodayHabitTaskView[]): TaskStatus {
  if (tasks.some((t) => t.status === "pending")) return "pending";
  return tasks.every((t) => t.status === "yes") ? "yes" : "no";
}
