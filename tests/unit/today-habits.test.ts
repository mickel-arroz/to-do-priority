import { describe, expect, it } from "vitest";
import type { TodayHabit } from "@/lib/side-panel";
import { resolveTodayHabits } from "@/lib/today-habits";
import type { Task, TaskStatus } from "@/lib/types";

function task(id: string, status: TaskStatus = "pending"): Task {
  return {
    id,
    user_id: "u1",
    category_id: "c1",
    title: `Tarea ${id}`,
    description: null,
    link: null,
    due_date: "2026-10-14",
    priority: 1,
    status,
    completed_at: status === "pending" ? null : "2026-10-14T12:00:00Z",
    pomodoro_minutes: 0,
    recurrence_type: "none",
    recurrence_weekdays: null,
    recurrence_interval: 1,
    recurrence_parent_id: null,
    created_at: "",
    updated_at: "",
  };
}

function habit(id: string, ...tasks: [string, TaskStatus?][]): TodayHabit {
  return {
    habitId: id,
    name: id,
    currentStreak: 1,
    tasks: tasks.map(([taskId, status = "pending"]) => ({
      id: taskId,
      title: `Tarea ${taskId}`,
      status,
    })),
  };
}

describe("resolveTodayHabits", () => {
  it("el estado de cada tarea sale del board, no de la lectura del resumen", () => {
    const { habits } = resolveTodayHabits(
      [habit("leer", ["t1", "pending"]), habit("gym", ["t2", "yes"])],
      // t1 ya se cumplió en el main; t2 se devolvió a pendiente
      { pending: [task("t2")], completedToday: [task("t1", "yes")] }
    );
    const byId = Object.fromEntries(habits.map((h) => [h.habitId, h]));
    expect(byId.leer.status).toBe("yes");
    expect(byId.leer.tasks[0].task?.status).toBe("yes");
    expect(byId.gym.status).toBe("pending");
    expect(byId.gym.tasks[0].status).toBe("pending");
  });

  it("ordena los pendientes primero y deja el resto en su orden", () => {
    const { habits } = resolveTodayHabits(
      [habit("a", ["ta"]), habit("b", ["tb"]), habit("c", ["tc"])],
      { pending: [task("tb")], completedToday: [task("ta", "yes"), task("tc", "no")] }
    );
    expect(habits.map((h) => h.habitId)).toEqual(["b", "a", "c"]);
  });

  it("un hábito sólo está cumplido si todas sus tareas de hoy lo están", () => {
    const { habits } = resolveTodayHabits(
      [
        habit("todas", ["t1"], ["t2"]),
        habit("una-fallada", ["t3"], ["t4"]),
        habit("a-medias", ["t5"], ["t6"]),
      ],
      {
        pending: [task("t6")],
        completedToday: [
          task("t1", "yes"),
          task("t2", "yes"),
          task("t3", "yes"),
          task("t4", "no"),
          task("t5", "yes"),
        ],
      }
    );
    const status = Object.fromEntries(habits.map((h) => [h.habitId, h.status]));
    expect(status).toEqual({ todas: "yes", "una-fallada": "no", "a-medias": "pending" });
  });

  it("cuenta los hábitos al día: los cumplidos sobre el total", () => {
    const result = resolveTodayHabits(
      [habit("a", ["ta"]), habit("b", ["tb"]), habit("c", ["tc"])],
      { pending: [task("tb")], completedToday: [task("ta", "yes"), task("tc", "no")] }
    );
    expect(result).toMatchObject({ done: 1, total: 3 });
  });

  it("una tarea resuelta fuera del día del board conserva el estado de la lectura", () => {
    const { habits } = resolveTodayHabits([habit("leer", ["t1", "yes"])], {
      pending: [],
      completedToday: [],
    });
    expect(habits[0]).toMatchObject({ status: "yes" });
    expect(habits[0].tasks[0]).toMatchObject({ id: "t1", status: "yes", task: null });
  });

  it("una tarea pendiente que ya no está en el board (borrada) desaparece, y su hábito si no le queda ninguna", () => {
    const result = resolveTodayHabits(
      [habit("leer", ["t1"], ["t2"]), habit("gym", ["t3"])],
      { pending: [task("t2")], completedToday: [] }
    );
    expect(result.habits.map((h) => [h.habitId, h.tasks.map((t) => t.id)])).toEqual([
      ["leer", ["t2"]],
    ]);
    expect(result.total).toBe(1);
  });
});
