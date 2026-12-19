// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { requireUser } from "@/app/api/_lib/auth";
import { GET } from "@/app/api/side-panel/summary/route";
import { applyFilters, fakeSupabase } from "./fake-supabase";

vi.mock("@/app/api/_lib/auth", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/app/api/_lib/auth")>();
  return { ...mod, requireUser: vi.fn() };
});

// El día del usuario sale de la cookie `tz`, como en producción: un usuario
// en Caracas (UTC−4).
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "tz" ? { value: "America/Caracas" } : undefined,
  }),
  headers: async () => ({ get: () => null }),
}));

const C1 = "11111111-1111-4111-8111-111111111111";

type TaskRow = { id: string; status: string; due_date: string };

const TASKS: TaskRow[] = [
  { id: "dom-anterior", status: "yes", due_date: "2026-10-11" },
  { id: "lun", status: "yes", due_date: "2026-10-12" },
  { id: "mar", status: "no", due_date: "2026-10-13" },
  { id: "mar-pendiente", status: "pending", due_date: "2026-10-13" },
  { id: "hoy", status: "pending", due_date: "2026-10-14" },
  { id: "vie", status: "pending", due_date: "2026-10-16" },
  { id: "dom", status: "yes", due_date: "2026-10-18" },
  { id: "lun-siguiente", status: "no", due_date: "2026-10-19" },
];

const HABITS = [
  {
    id: "h-gym",
    user_id: "u1",
    name: "Gym",
    description: null,
    start_date: "2026-10-01",
    target_days: null,
    end_date: null,
    punishment_enabled: false,
    created_at: "",
  },
  {
    id: "h-leer",
    user_id: "u1",
    name: "Leer",
    description: null,
    start_date: "2026-10-01",
    target_days: null,
    end_date: null,
    punishment_enabled: false,
    created_at: "",
  },
];

const LOGS = ["2026-10-11", "2026-10-12", "2026-10-13"].map((log_date) => ({
  id: log_date,
  habit_id: "h-leer",
  log_date,
  status: "completed",
}));

// Lo que devuelve `habit_tasks` con la tarea embebida
const LINKS = [
  ...["2026-10-11", "2026-10-12", "2026-10-13"].map((due_date) => ({
    habit_id: "h-leer",
    tasks: { id: `leer-${due_date}`, title: "Leer 20 min", status: "yes", due_date },
  })),
  {
    habit_id: "h-leer",
    tasks: { id: "leer-hoy", title: "Leer 20 min", status: "pending", due_date: "2026-10-14" },
  },
  // Un hábito cuyo día de hoy es neutro: su tarea vence el viernes
  {
    habit_id: "h-gym",
    tasks: { id: "gym-vie", title: "Rutina", status: "pending", due_date: "2026-10-16" },
  },
];

function withDb() {
  const fake = fakeSupabase((op) => {
    switch (op.table) {
      case "tasks":
        return applyFilters(TASKS, op);
      case "habits":
        return HABITS;
      case "habit_logs":
        return LOGS;
      case "habit_tasks":
        return LINKS;
      default:
        return null;
    }
  });
  vi.mocked(requireUser).mockResolvedValue(fake.ctx);
  return fake;
}

const get = (query: string) =>
  GET(new Request(`http://test/api/side-panel/summary${query}`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 10:00 del miércoles 14 de octubre en Caracas.
  vi.setSystemTime(new Date("2026-10-14T14:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/side-panel/summary", () => {
  it("responde 401 sin sesión", async () => {
    vi.mocked(requireUser).mockResolvedValue(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
    expect((await get("?scope=home")).status).toBe(401);
  });

  it("rechaza un alcance inválido con el mismo parser que el board", async () => {
    withDb();
    expect((await get("")).status).toBe(400);
    expect((await get("?scope=todo")).status).toBe(400);
    expect((await get("?scope=category&categoryId=c2")).status).toBe(400);
  });

  it("todavía no tiene resumen de una lista", async () => {
    withDb();
    const res = await get(`?scope=category&categoryId=${C1}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unsupported_scope" });
  });

  describe("alcance home", () => {
    it("devuelve las cifras de la semana del usuario y la mejor racha", async () => {
      withDb();
      const res = await get("?scope=home");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        week: {
          start: "2026-10-12",
          end: "2026-10-18",
          // lun + dom cumplidas, mar fallada, mar-pendiente y hoy que vencían
          due: 5,
          completed: 2,
          failed: 1,
        },
        bestStreak: { value: 3, habitId: "h-leer", habitName: "Leer" },
        todayHabits: [
          {
            habitId: "h-leer",
            name: "Leer",
            currentStreak: 3,
            tasks: [{ id: "leer-hoy", title: "Leer 20 min", status: "pending" }],
          },
        ],
      });
    });

    it("calcula la semana en el día del usuario, no en el del servidor", async () => {
      // Lunes 12 a las 03:00 UTC: en Caracas aún es el domingo 11 a las 23:00
      vi.setSystemTime(new Date("2026-10-12T03:00:00Z"));
      withDb();
      const body = await (await get("?scope=home")).json();
      expect(body.week).toMatchObject({
        start: "2026-10-05",
        end: "2026-10-11",
        due: 1,
        completed: 1,
      });
    });
  });
});
