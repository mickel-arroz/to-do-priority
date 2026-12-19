import { describe, expect, it } from "vitest";
import { buildHomePanelSummary, userWeek, weekCompletionPercent } from "@/lib/side-panel";
import type { Habit, HabitLog, TaskStatus } from "@/lib/types";

/** Miércoles: la semana va del lunes 12 al domingo 18 de octubre de 2026. */
const TODAY = "2026-10-14";

function task(status: TaskStatus, due_date: string) {
  return { status, due_date };
}

function summary(
  tasks: { status: TaskStatus; due_date: string }[],
  habitsData: { habits?: Habit[]; logs?: HabitLog[]; taskDays?: { habit_id: string; due_date: string }[] } = {}
) {
  return buildHomePanelSummary({
    tasks,
    habits: habitsData.habits ?? [],
    logs: habitsData.logs ?? [],
    taskDays: habitsData.taskDays ?? [],
    today: TODAY,
  });
}

describe("userWeek", () => {
  it("va del lunes al domingo de la semana del día del usuario", () => {
    // Miércoles 14 de octubre de 2026
    expect(userWeek("2026-10-14")).toEqual({ start: "2026-10-12", end: "2026-10-18" });
  });

  it("un lunes abre su semana y un domingo la cierra", () => {
    expect(userWeek("2026-10-12")).toEqual({ start: "2026-10-12", end: "2026-10-18" });
    expect(userWeek("2026-10-18")).toEqual({ start: "2026-10-12", end: "2026-10-18" });
  });

  it("cruza el cambio de mes y de año", () => {
    // Jueves 31 de diciembre de 2026
    expect(userWeek("2026-12-31")).toEqual({ start: "2026-12-28", end: "2027-01-03" });
  });
});

describe("buildHomePanelSummary: la semana", () => {
  it("devuelve el rango de la semana del usuario", () => {
    expect(summary([]).week).toMatchObject({ start: "2026-10-12", end: "2026-10-18" });
  });

  it("cuenta cumplidas y falladas cuyo vencimiento cae en la semana", () => {
    const week = summary([
      task("yes", "2026-10-12"),
      task("yes", "2026-10-14"),
      task("no", "2026-10-13"),
      // Cumplida antes de tiempo: vence el viernes, pero ya está resuelta
      task("yes", "2026-10-16"),
    ]).week;
    expect(week).toMatchObject({ completed: 3, failed: 1, due: 4 });
  });

  it("suma al denominador las pendientes que vencían en la semana hasta hoy", () => {
    const week = summary([
      task("yes", "2026-10-12"),
      task("pending", "2026-10-13"), // vencida de esta semana
      task("pending", "2026-10-14"), // vence hoy
      task("pending", "2026-10-15"), // vence mañana: todavía no vencía
    ]).week;
    expect(week).toMatchObject({ completed: 1, failed: 0, due: 3 });
  });

  it("deja fuera lo que vence antes del lunes o después del domingo", () => {
    const week = summary([
      task("yes", "2026-10-11"), // domingo anterior
      task("no", "2026-10-19"), // lunes siguiente
      task("pending", "2026-10-05"), // vencida de la semana pasada
      task("yes", "2026-10-18"), // domingo de esta semana: dentro
    ]).week;
    expect(week).toMatchObject({ completed: 1, failed: 0, due: 1 });
  });
});

describe("weekCompletionPercent", () => {
  it("es cumplidas sobre las que vencían, redondeado", () => {
    expect(weekCompletionPercent({ completed: 2, due: 3 })).toBe(67);
    expect(weekCompletionPercent({ completed: 4, due: 4 })).toBe(100);
  });

  it("no hay porcentaje si no vencía nada", () => {
    expect(weekCompletionPercent({ completed: 0, due: 0 })).toBeNull();
  });
});

function habit(partial: Partial<Habit> & { id: string }): Habit {
  return {
    user_id: "u1",
    name: partial.id,
    description: null,
    start_date: "2026-10-01",
    target_days: null,
    end_date: null,
    punishment_enabled: false,
    created_at: "",
    ...partial,
  };
}

function logs(habitId: string, ...dates: string[]): HabitLog[] {
  return dates.map((log_date) => ({
    id: `${habitId}-${log_date}`,
    habit_id: habitId,
    log_date,
    status: "completed",
  }));
}

function dueOn(habitId: string, ...dates: string[]) {
  return dates.map((due_date) => ({ habit_id: habitId, due_date }));
}

describe("buildHomePanelSummary: la mejor racha", () => {
  it("sin hábitos no hay mejor racha", () => {
    expect(summary([]).bestStreak).toBeNull();
  });

  it("es la racha actual más alta, con el nombre de su hábito", () => {
    const { bestStreak } = summary([], {
      habits: [habit({ id: "leer", name: "Leer" }), habit({ id: "correr", name: "Correr" })],
      logs: [
        ...logs("leer", "2026-10-12", "2026-10-13"),
        ...logs("correr", "2026-10-11", "2026-10-12", "2026-10-13"),
      ],
      taskDays: [
        ...dueOn("leer", "2026-10-12", "2026-10-13"),
        ...dueOn("correr", "2026-10-11", "2026-10-12", "2026-10-13"),
      ],
    });
    expect(bestStreak).toEqual({ value: 3, habitId: "correr", habitName: "Correr" });
  });

  it("los días neutros no rompen la racha", () => {
    // Una tarea lunes, miércoles y viernes: martes y jueves no piden nada
    const { bestStreak } = summary([], {
      habits: [habit({ id: "gym", name: "Gym" })],
      logs: logs("gym", "2026-10-05", "2026-10-07", "2026-10-09", "2026-10-12"),
      taskDays: dueOn("gym", "2026-10-05", "2026-10-07", "2026-10-09", "2026-10-12", "2026-10-14"),
    });
    expect(bestStreak).toEqual({ value: 4, habitId: "gym", habitName: "Gym" });
  });

  it("un día fallado corta la racha actual", () => {
    const { bestStreak } = summary([], {
      habits: [habit({ id: "gym", name: "Gym" })],
      logs: logs("gym", "2026-10-10", "2026-10-11", "2026-10-13"),
      taskDays: dueOn("gym", "2026-10-10", "2026-10-11", "2026-10-12", "2026-10-13"),
    });
    expect(bestStreak?.value).toBe(1);
  });

  it("no cuenta los hábitos terminados", () => {
    const { bestStreak } = summary([], {
      habits: [
        // Alcanzó su objetivo de 3 días
        habit({ id: "hecho", target_days: 3 }),
        // Su fecha de fin ya pasó
        habit({ id: "acabado", end_date: "2026-10-13" }),
        habit({ id: "vivo", name: "Vivo" }),
      ],
      logs: [
        ...logs("hecho", "2026-10-11", "2026-10-12", "2026-10-13"),
        ...logs("acabado", "2026-10-11", "2026-10-12", "2026-10-13"),
        ...logs("vivo", "2026-10-13"),
      ],
      taskDays: [
        ...dueOn("hecho", "2026-10-11", "2026-10-12", "2026-10-13"),
        ...dueOn("acabado", "2026-10-11", "2026-10-12", "2026-10-13"),
        ...dueOn("vivo", "2026-10-13"),
      ],
    });
    expect(bestStreak).toEqual({ value: 1, habitId: "vivo", habitName: "Vivo" });
  });

  it("si ningún hábito activo lleva racha, no hay mejor racha", () => {
    const { bestStreak } = summary([], {
      habits: [habit({ id: "gym" })],
      taskDays: dueOn("gym", "2026-10-13"),
    });
    expect(bestStreak).toBeNull();
  });
});

function linked(habitId: string, id: string, due_date: string, status: TaskStatus = "pending") {
  return { habit_id: habitId, id, title: `Tarea ${id}`, status, due_date };
}

function todayHabitsOf(
  data: {
    habits: Habit[];
    logs?: HabitLog[];
    linkedTasks: ReturnType<typeof linked>[];
  }
) {
  return buildHomePanelSummary({
    tasks: [],
    habits: data.habits,
    logs: data.logs ?? [],
    taskDays: data.linkedTasks.map(({ habit_id, due_date }) => ({ habit_id, due_date })),
    linkedTasks: data.linkedTasks,
    today: TODAY,
  }).todayHabits;
}

describe("buildHomePanelSummary: los hábitos que piden algo hoy", () => {
  it("sólo trae los hábitos con una tarea vinculada que vence hoy", () => {
    const result = todayHabitsOf({
      habits: [
        habit({ id: "leer", name: "Leer" }),
        // Hoy es un día neutro para él: su tarea vence mañana
        habit({ id: "gym", name: "Gym" }),
        // Sin tareas vinculadas
        habit({ id: "agua", name: "Agua" }),
      ],
      linkedTasks: [
        linked("leer", "t-leer", TODAY),
        linked("leer", "t-leer-ayer", "2026-10-13", "yes"),
        linked("gym", "t-gym", "2026-10-15"),
      ],
    });
    expect(result).toEqual([
      {
        habitId: "leer",
        name: "Leer",
        currentStreak: 0,
        tasks: [{ id: "t-leer", title: "Tarea t-leer", status: "pending" }],
      },
    ]);
  });

  it("incluye cada tarea de hoy del hábito, en cualquier estado", () => {
    const [ingles] = todayHabitsOf({
      habits: [habit({ id: "ingles" })],
      linkedTasks: [
        linked("ingles", "t-1", TODAY, "yes"),
        linked("ingles", "t-2", TODAY),
      ],
    });
    expect(ingles.tasks.map((t) => [t.id, t.status])).toEqual([
      ["t-1", "yes"],
      ["t-2", "pending"],
    ]);
  });

  it("lleva la racha actual del hábito", () => {
    const [leer] = todayHabitsOf({
      habits: [habit({ id: "leer" })],
      logs: logs("leer", "2026-10-12", "2026-10-13"),
      linkedTasks: [
        linked("leer", "lun", "2026-10-12", "yes"),
        linked("leer", "mar", "2026-10-13", "yes"),
        linked("leer", "hoy", TODAY),
      ],
    });
    expect(leer.currentStreak).toBe(2);
  });

  it("deja fuera los hábitos terminados, acabados o que aún no empiezan", () => {
    const result = todayHabitsOf({
      habits: [
        habit({ id: "hecho", target_days: 2 }),
        habit({ id: "acabado", end_date: "2026-10-13" }),
        habit({ id: "futuro", start_date: "2026-10-20" }),
        habit({ id: "vivo" }),
      ],
      logs: [...logs("hecho", "2026-10-12", "2026-10-13")],
      linkedTasks: [
        linked("hecho", "h1", "2026-10-12", "yes"),
        linked("hecho", "h2", "2026-10-13", "yes"),
        linked("hecho", "h3", TODAY),
        linked("acabado", "a", TODAY),
        linked("futuro", "f", TODAY),
        linked("vivo", "v", TODAY),
      ],
    });
    expect(result.map((h) => h.habitId)).toEqual(["vivo"]);
  });

  it("respeta el orden de la lista de hábitos", () => {
    const result = todayHabitsOf({
      habits: [habit({ id: "b" }), habit({ id: "a" })],
      linkedTasks: [linked("a", "ta", TODAY), linked("b", "tb", TODAY)],
    });
    expect(result.map((h) => h.habitId)).toEqual(["b", "a"]);
  });

  it("sin tareas vinculadas leídas no hay hábitos de hoy", () => {
    expect(summary([], { habits: [habit({ id: "leer" })] }).todayHabits).toEqual([]);
  });
});
