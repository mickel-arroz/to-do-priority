import { describe, expect, it } from "vitest";
import {
  activityLevel,
  buildCategoryPanelSummary,
  categoryWindow,
  type CategoryPanelTask,
  type CategoryHabitLink,
} from "@/lib/side-panel";
import type { Habit, HabitLog, TaskStatus } from "@/lib/types";

/** Miércoles 14 de octubre de 2026, en Caracas (UTC−4). */
const TODAY = "2026-10-14";
const TZ = "America/Caracas";
const LIST = "list-ejercicios";
const OTHER = "list-otra";

let seq = 0;
function task(
  status: TaskStatus,
  due_date: string,
  extra: Partial<CategoryPanelTask> = {}
): CategoryPanelTask {
  seq += 1;
  return {
    id: `t${seq}`,
    title: `Tarea ${seq}`,
    category_id: LIST,
    status,
    due_date,
    completed_at: status === "pending" ? null : `${due_date}T15:00:00Z`,
    recurrence_type: "none",
    recurrence_interval: 1,
    recurrence_parent_id: null,
    ...extra,
  };
}

function habit(id: string, name: string, extra: Partial<Habit> = {}): Habit {
  return {
    id,
    user_id: "u1",
    name,
    description: null,
    start_date: "2026-10-01",
    target_days: null,
    end_date: null,
    punishment_enabled: false,
    created_at: "",
    ...extra,
  };
}

function summary(
  tasks: CategoryPanelTask[],
  data: { habits?: Habit[]; logs?: HabitLog[]; links?: CategoryHabitLink[] } = {}
) {
  return buildCategoryPanelSummary({
    categoryId: LIST,
    tasks,
    habits: data.habits ?? [],
    logs: data.logs ?? [],
    links: data.links ?? [],
    today: TODAY,
    timeZone: TZ,
  });
}

describe("categoryWindow", () => {
  it("son los últimos 30 días del usuario, hoy incluido", () => {
    expect(categoryWindow(TODAY)).toEqual({ start: "2026-09-15", end: "2026-10-14" });
  });
});

describe("buildCategoryPanelSummary: la ventana de 30 días", () => {
  it("cuenta cumplidas, falladas y las que vencían en la ventana", () => {
    const { window } = summary([
      task("yes", "2026-10-01"),
      task("yes", "2026-10-14"),
      task("no", "2026-09-20"),
      task("pending", "2026-10-10"),
      task("pending", "2026-10-14"),
    ]);
    expect(window).toEqual({
      start: "2026-09-15",
      end: "2026-10-14",
      due: 5,
      completed: 2,
      failed: 1,
    });
  });

  it("deja fuera lo que vencía antes de la ventana y las pendientes futuras", () => {
    const { window } = summary([
      task("yes", "2026-09-14"),
      task("no", "2026-09-01"),
      task("pending", "2026-10-15"),
      // Cumplida antes de tiempo: no vencía aún, no entra en la ventana
      task("yes", "2026-10-20"),
      task("yes", "2026-09-15"),
    ]);
    expect(window).toMatchObject({ due: 1, completed: 1, failed: 0 });
  });

  it("sólo cuenta las tareas de esa lista", () => {
    const { window } = summary([
      task("yes", "2026-10-01"),
      task("yes", "2026-10-02", { category_id: OTHER }),
      task("no", "2026-10-03", { category_id: OTHER }),
    ]);
    expect(window).toMatchObject({ due: 1, completed: 1, failed: 0 });
  });
});

describe("buildCategoryPanelSummary: actividad de 5 semanas", () => {
  it("cubre 5 semanas de lunes a domingo, la última la del usuario", () => {
    const { activity } = summary([]);
    expect(activity.start).toBe("2026-09-14");
    expect(activity.end).toBe("2026-10-18");
    expect(activity.days).toHaveLength(35);
    expect(activity.days[0]).toEqual({ date: "2026-09-14", completed: 0 });
    expect(activity.days[34]).toEqual({ date: "2026-10-18", completed: 0 });
  });

  it("cuenta las cumplidas por el día del usuario en que se cerraron", () => {
    const { activity } = summary([
      // 02:00 UTC del 13 = 22:00 del 12 en Caracas
      task("yes", "2026-10-01", { completed_at: "2026-10-13T02:00:00Z" }),
      task("yes", "2026-10-12", { completed_at: "2026-10-12T15:00:00Z" }),
      task("yes", "2026-10-13", { completed_at: "2026-10-13T15:00:00Z" }),
      // Las falladas no son actividad
      task("no", "2026-10-13", { completed_at: "2026-10-13T16:00:00Z" }),
      // Otra lista
      task("yes", "2026-10-13", {
        category_id: OTHER,
        completed_at: "2026-10-13T17:00:00Z",
      }),
      // Antes del mapa
      task("yes", "2026-09-10", { completed_at: "2026-09-13T15:00:00Z" }),
    ]);
    const byDate = Object.fromEntries(activity.days.map((d) => [d.date, d.completed]));
    expect(byDate["2026-10-12"]).toBe(2);
    expect(byDate["2026-10-13"]).toBe(1);
    expect(activity.days.reduce((n, d) => n + d.completed, 0)).toBe(3);
  });

  it("gradúa la intensidad en cuatro niveles", () => {
    expect([0, 1, 2, 3, 7].map(activityLevel)).toEqual([0, 1, 2, 3, 3]);
  });
});

describe("buildCategoryPanelSummary: recurrentes", () => {
  const legs = { recurrence_type: "weekly" as const, recurrence_parent_id: "legs" };

  it("agrupa cada serie y cuenta cumplidas sobre las que vencían en la ventana", () => {
    const { recurring } = summary([
      task("yes", "2026-09-16", { ...legs, id: "legs", recurrence_parent_id: null, title: "Rutina de piernas" }),
      task("yes", "2026-09-23", { ...legs, title: "Rutina de piernas" }),
      task("no", "2026-09-30", { ...legs, title: "Rutina de piernas" }),
      task("pending", "2026-10-07", { ...legs, title: "Rutina de piernas" }),
      // Antes de la ventana: no cuenta
      task("yes", "2026-09-09", { ...legs, title: "Rutina de piernas" }),
      // Una tarea única no es una serie
      task("yes", "2026-10-01"),
    ]);
    expect(recurring).toEqual([
      {
        seriesId: "legs",
        title: "Rutina de piernas",
        recurrenceType: "weekly",
        recurrenceInterval: 1,
        completed: 2,
        due: 4,
      },
    ]);
  });

  it("toma el título y la cadencia de la instancia más reciente", () => {
    const { recurring } = summary([
      task("yes", "2026-10-01", { ...legs, title: "Piernas" }),
      task("pending", "2026-10-21", {
        ...legs,
        title: "Rutina de piernas",
        recurrence_interval: 2,
      }),
    ]);
    expect(recurring[0]).toMatchObject({
      title: "Rutina de piernas",
      recurrenceInterval: 2,
      completed: 1,
      due: 1,
    });
  });

  it("incluye una serie activa aunque aún no venciera nada, y ordena por título", () => {
    const { recurring } = summary([
      task("pending", "2026-10-20", {
        id: "run",
        title: "Correr 5 km",
        recurrence_type: "daily",
      }),
      task("yes", "2026-10-01", { ...legs, title: "Rutina de piernas" }),
    ]);
    expect(recurring.map((r) => [r.title, r.completed, r.due])).toEqual([
      ["Correr 5 km", 0, 0],
      ["Rutina de piernas", 1, 1],
    ]);
  });

  it("una instancia movida a otra lista deja de contar aquí", () => {
    const { recurring } = summary([
      task("yes", "2026-10-01", { ...legs, title: "Rutina de piernas" }),
      task("pending", "2026-10-08", { ...legs, title: "Rutina de piernas", category_id: OTHER }),
    ]);
    expect(recurring[0]).toMatchObject({ completed: 1, due: 1 });
  });
});

describe("buildCategoryPanelSummary: hábitos con tareas aquí", () => {
  const logs = (habitId: string, days: string[]): HabitLog[] =>
    days.map((log_date) => ({ id: `${habitId}-${log_date}`, habit_id: habitId, log_date, status: "completed" }));

  it("lista los hábitos vinculados a tareas de la lista con su racha y su progreso", () => {
    const result = summary([], {
      habits: [
        habit("h-train", "Entrenar", { target_days: 60 }),
        habit("h-read", "Leer"),
      ],
      logs: [...logs("h-train", ["2026-10-12", "2026-10-13"]), ...logs("h-read", ["2026-10-13"])],
      links: [
        { habit_id: "h-train", category_id: LIST, due_date: "2026-10-12" },
        { habit_id: "h-train", category_id: LIST, due_date: "2026-10-13" },
        { habit_id: "h-read", category_id: OTHER, due_date: "2026-10-13" },
      ],
    });
    expect(result.habits).toEqual([
      {
        habitId: "h-train",
        habitName: "Entrenar",
        currentStreak: 2,
        progress: 2,
        target: 60,
        percent: 3,
      },
    ]);
  });

  it("calcula el progreso con todas las tareas del hábito, también las de otras listas", () => {
    const result = summary([], {
      habits: [habit("h-train", "Entrenar")],
      logs: logs("h-train", ["2026-10-12"]),
      links: [
        { habit_id: "h-train", category_id: LIST, due_date: "2026-10-12" },
        // Fallado por una tarea de otra lista: rompe la racha
        { habit_id: "h-train", category_id: OTHER, due_date: "2026-10-13" },
      ],
    });
    expect(result.habits[0]).toMatchObject({ currentStreak: 0, progress: 1, target: null, percent: null });
  });

  it("deja fuera los hábitos terminados o con la fecha de fin ya pasada", () => {
    const result = summary([], {
      habits: [
        habit("h-done", "Hecho", { target_days: 1 }),
        habit("h-old", "Viejo", { start_date: "2026-09-01", end_date: "2026-09-30" }),
      ],
      logs: logs("h-done", ["2026-10-12"]),
      links: [
        { habit_id: "h-done", category_id: LIST, due_date: "2026-10-12" },
        { habit_id: "h-old", category_id: LIST, due_date: "2026-09-12" },
      ],
    });
    expect(result.habits).toEqual([]);
  });

  it("deja fuera los hábitos que aún no empiezan, como en Tu día", () => {
    const result = summary([], {
      habits: [habit("h-futuro", "Futuro", { start_date: "2026-10-20" })],
      links: [{ habit_id: "h-futuro", category_id: LIST, due_date: "2026-10-20" }],
    });
    expect(result.habits).toEqual([]);
  });
});
