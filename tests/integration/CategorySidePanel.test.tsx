import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CategoryContent } from "@/components/categories/CategoryContent";
import { SIDE_PANEL_MIN_WIDTH } from "@/components/layout/SidePanel";
import { PomodoroProvider } from "@/components/pomodoro/PomodoroProvider";
import { LiveSyncProvider } from "@/components/sync/LiveSync";
import { api } from "@/lib/api/client";
import type { Locale } from "@/lib/i18n";
import type { CategoryPanelSummary } from "@/lib/side-panel";
import type { Category, Task } from "@/lib/types";
import {
  deferred,
  fakeLiveSync,
  makeTask,
  renderWithProviders,
  routerMock,
  settle,
  withProviders,
} from "./helpers";

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/categories/c1",
}));

vi.mock("@/lib/api/client", () => ({
  api: {
    tasks: {
      completed: vi.fn(),
      complete: vi.fn(),
      setStatus: vi.fn(),
      board: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    sidePanel: { summary: vi.fn() },
  },
  ApiError: class extends Error {},
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock("@/components/feedback/celebrate", () => ({ celebrate: vi.fn() }));

/** Miércoles 14 de octubre de 2026. */
const TODAY = "2026-10-14";

const exercises: Category = {
  id: "c1",
  user_id: "u1",
  name: "Ejercicios",
  is_default: false,
  position: 1,
  icon: "list",
  color: null,
  created_at: "",
};
const other: Category = { ...exercises, id: "c2", name: "Casa", position: 2 };

/** Las 35 casillas del mapa, del lunes 14 de septiembre al domingo 18 de octubre. */
function activityDays(completed: Record<string, number> = {}) {
  const days = [];
  const start = new Date("2026-09-14T00:00:00Z");
  for (let i = 0; i < 35; i++) {
    const date = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    days.push({ date, completed: completed[date] ?? 0 });
  }
  return days;
}

function summary(partial: Partial<CategoryPanelSummary> = {}): CategoryPanelSummary {
  return {
    window: { start: "2026-09-15", end: TODAY, due: 17, completed: 14, failed: 2 },
    activity: {
      start: "2026-09-14",
      end: "2026-10-18",
      days: activityDays({ "2026-10-12": 1, "2026-10-13": 3 }),
    },
    recurring: [
      {
        seriesId: "legs",
        title: "Rutina de piernas",
        recurrenceType: "weekly",
        recurrenceInterval: 1,
        completed: 3,
        due: 4,
      },
    ],
    habits: [
      {
        habitId: "h1",
        habitName: "Entrenar",
        currentStreak: 5,
        progress: 18,
        target: 60,
        percent: 30,
      },
    ],
    ...partial,
  };
}

/** Simula una ventana de `width` px para los media queries de ancho mínimo. */
function setViewportWidth(width: number) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: min ? width >= Number(min[1]) : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  });
}

const originalMatchMedia = window.matchMedia;

type ListData = { tasks?: Task[]; today?: string };

function renderList(data: ListData, locale: Locale = "es") {
  const live = fakeLiveSync();
  const tree = ({ tasks = [], today = TODAY }: ListData) => (
    <LiveSyncProvider value={live.sync}>
      <PomodoroProvider>
        <CategoryContent
          category={exercises}
          tasks={tasks}
          categories={[exercises, other]}
          today={today}
        />
      </PomodoroProvider>
    </LiveSyncProvider>
  );
  const view = renderWithProviders(tree(data), { locale });
  return {
    live,
    /** Lo que hace `router.refresh()`: el servidor entrega props nuevas. */
    serverRefresh: (next: ListData) => view.rerender(withProviders(tree(next), locale)),
  };
}

const card = (name: string) => screen.getByTestId(`list-card-${name}`);

async function close(task: Task, status: "yes" | "no" = "yes") {
  const row = screen.getByTestId(`task-row-${task.id}`);
  await userEvent.click(within(row).getByTestId("status-button"));
  await userEvent.click(await screen.findByTestId(`status-${status}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  setViewportWidth(SIDE_PANEL_MIN_WIDTH);
  vi.mocked(api.tasks.completed).mockResolvedValue({ tasks: [] });
  vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [] });
  vi.mocked(api.sidePanel.summary).mockResolvedValue(summary());
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("Panel Esta lista", { timeout: 20_000 }, () => {
  it("mientras llega el resumen cada sección muestra su skeleton", async () => {
    const pending = deferred<CategoryPanelSummary>();
    vi.mocked(api.sidePanel.summary).mockReturnValue(pending.promise);
    renderList({ tasks: [makeTask({ category_id: "c1", due_date: "2026-10-10" })] });

    for (const id of ["list-activity", "list-recurring", "list-habits"]) {
      const section = screen.getByTestId(id);
      expect(section).toHaveAttribute("aria-busy", "true");
      expect(within(section).getAllByTestId("side-panel-skeleton").length).toBeGreaterThan(0);
    }
    expect(within(card("completed")).getByTestId("side-panel-skeleton")).toBeInTheDocument();
    expect(within(card("resolved")).getByTestId("side-panel-skeleton")).toBeInTheDocument();
    // Las vencidas salen del board: nunca esperan
    expect(within(card("overdue")).queryByTestId("side-panel-skeleton")).not.toBeInTheDocument();
    expect(card("overdue")).toHaveTextContent("1");

    pending.resolve(summary());
    await waitFor(() => expect(card("completed")).toHaveTextContent("82%"));
    const panel = screen.getByRole("complementary", { name: "Esta lista" });
    expect(within(panel).queryAllByTestId("side-panel-skeleton")).toHaveLength(0);
    expect(screen.getByTestId("list-habits")).toHaveAttribute("aria-busy", "false");
  });

  it("muestra las métricas de esa lista en los últimos 30 días", async () => {
    renderList({
      tasks: [
        makeTask({ category_id: "c1", due_date: "2026-10-10" }), // vencida
        makeTask({ category_id: "c1", due_date: TODAY }), // de hoy
        makeTask({ category_id: "c1", due_date: "2026-10-20" }), // futura
      ],
    });

    const panel = screen.getByRole("complementary", { name: "Esta lista" });
    expect(within(panel).getByText("últimos 30 días")).toBeInTheDocument();
    expect(api.sidePanel.summary).toHaveBeenCalledWith({ kind: "category", categoryId: "c1" });

    // Las vencidas salen del board: no esperan al resumen
    expect(card("overdue")).toHaveTextContent("1");
    await waitFor(() => expect(card("completed")).toHaveTextContent("82%"));
    expect(card("completed")).toHaveAttribute("title", "14 de 17 que vencían");
    expect(card("resolved")).toHaveTextContent("16");

    const activity = screen.getByRole("img", {
      name: "Días con tareas cumplidas en esta lista durante las últimas cinco semanas",
    });
    expect(within(activity).getByTestId("activity-2026-10-12")).toHaveAttribute("data-level", "1");
    expect(within(activity).getByTestId("activity-2026-10-13")).toHaveAttribute("data-level", "3");
    expect(within(activity).getByTestId("activity-2026-10-11")).toHaveAttribute("data-level", "0");
    // Lo que aún no llegó no es un día sin actividad
    expect(within(activity).getByTestId("activity-2026-10-15")).toHaveAttribute(
      "data-level",
      "future"
    );

    const recurring = screen.getByRole("region", { name: "Recurrentes" });
    expect(within(recurring).getByText("Rutina de piernas")).toBeInTheDocument();
    expect(within(recurring).getByText("semanal · 3 de 4")).toBeInTheDocument();

    const habits = screen.getByRole("region", { name: "Hábitos con tareas aquí" });
    expect(within(habits).getByRole("link", { name: "Entrenar" })).toHaveAttribute(
      "href",
      "/habits/h1"
    );
    expect(within(habits).getByTestId("streak-badge")).toHaveTextContent("5");
    expect(within(habits).getByText("18 de 60 días")).toBeInTheDocument();
    expect(within(habits).getByRole("link", { name: "Ver hábitos" })).toHaveAttribute(
      "href",
      "/habits"
    );
  });

  it("no se monta por debajo del breakpoint ni pide nada", () => {
    setViewportWidth(SIDE_PANEL_MIN_WIDTH - 1);
    renderList({ tasks: [makeTask({ category_id: "c1" })] });

    expect(screen.getByTestId("category-page")).toBeInTheDocument();
    expect(screen.queryByTestId("side-panel")).not.toBeInTheDocument();
    expect(api.sidePanel.summary).not.toHaveBeenCalled();
  });

  it("resolver una vencida baja el contador al instante y vuelve a pedir el resumen", async () => {
    const late = makeTask({ title: "Comprar bandas", category_id: "c1", due_date: "2026-10-10" });
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: late, nextTask: null });
    renderList({ tasks: [late] });
    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(1));
    expect(card("overdue")).toHaveTextContent("1");

    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary({ window: { start: "2026-09-15", end: TODAY, due: 17, completed: 15, failed: 2 } })
    );
    await close(late);

    expect(card("overdue")).toHaveTextContent("0");
    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(card("resolved")).toHaveTextContent("17"));
  });

  it("conserva los últimos valores mientras llega el resumen nuevo", async () => {
    const { live } = renderList({});
    await waitFor(() => expect(card("completed")).toHaveTextContent("82%"));

    const next = deferred<CategoryPanelSummary>();
    vi.mocked(api.sidePanel.summary).mockReturnValue(next.promise);
    live.emit("otra-pestaña");
    await settle();

    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(2));
    expect(card("completed")).toHaveTextContent("82%");

    next.resolve(
      summary({ window: { start: "2026-09-15", end: TODAY, due: 10, completed: 5, failed: 0 } })
    );
    await waitFor(() => expect(card("completed")).toHaveTextContent("50%"));
  });

  it("una tarea movida a otra lista deja de contar aquí", async () => {
    const moved = makeTask({ category_id: "c1", due_date: "2026-10-10" });
    const { serverRefresh } = renderList({ tasks: [moved] });
    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(1));
    expect(card("overdue")).toHaveTextContent("1");

    // Guardar el formulario con otra lista refresca la ruta: la tarea ya no viene
    serverRefresh({ tasks: [] });

    expect(card("overdue")).toHaveTextContent("0");
    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(2));
  });

  it("muestra los estados vacíos sin recurrentes ni hábitos", async () => {
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary({
        window: { start: "2026-09-15", end: TODAY, due: 0, completed: 0, failed: 0 },
        recurring: [],
        habits: [],
      })
    );
    renderList({});

    expect(
      await screen.findByText("No hay tareas recurrentes en esta lista.")
    ).toBeInTheDocument();
    expect(screen.getByText("Ningún hábito tiene tareas en esta lista.")).toBeInTheDocument();
    expect(card("completed")).toHaveTextContent("—");
    expect(card("completed")).toHaveAttribute("title", "Nada vencía");
  });

  it("habla inglés con el idioma en inglés", async () => {
    renderList({}, "en");

    const panel = screen.getByRole("complementary", { name: "This list" });
    expect(within(panel).getByText("last 30 days")).toBeInTheDocument();
    expect(await within(panel).findByText("weekly · 3 of 4")).toBeInTheDocument();
    expect(within(panel).getByText("18 of 60 days")).toBeInTheDocument();
  });
});
