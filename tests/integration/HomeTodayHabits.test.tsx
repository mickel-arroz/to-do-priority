import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeContent } from "@/components/home/HomeContent";
import { SIDE_PANEL_MIN_WIDTH } from "@/components/layout/SidePanel";
import { PomodoroProvider } from "@/components/pomodoro/PomodoroProvider";
import { LiveSyncProvider } from "@/components/sync/LiveSync";
import { api } from "@/lib/api/client";
import type { Locale } from "@/lib/i18n";
import type { HomePanelSummary, TodayHabit } from "@/lib/side-panel";
import type { Category, Task } from "@/lib/types";
import {
  deferred,
  fakeLiveSync,
  makeTask,
  renderWithProviders,
  routerMock,
  withProviders,
} from "./helpers";

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/",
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

const category: Category = {
  id: "c1",
  user_id: "u1",
  name: "Casa",
  is_default: true,
  position: 0,
  icon: "list",
  color: null,
  created_at: "",
};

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

type HomeData = {
  tasks?: Task[];
  completedToday?: Task[];
  today?: string;
  categories?: Category[];
};

function renderHome(data: HomeData, locale: Locale = "es") {
  const live = fakeLiveSync();
  const tree = ({
    tasks = [],
    completedToday = [],
    today = TODAY,
    categories = [category],
  }: HomeData) => (
    <LiveSyncProvider value={live.sync}>
      <PomodoroProvider>
        <HomeContent
          userName="Mickel"
          hour={9}
          today={today}
          dayOfYear={287}
          tasks={tasks}
          completedToday={completedToday}
          categories={categories}
          advice={null}
        />
      </PomodoroProvider>
    </LiveSyncProvider>
  );
  const view = renderWithProviders(tree(data), { locale });
  return {
    live,
    /** Lo que hace `router.refresh()`: el servidor entrega props nuevas. */
    serverRefresh: (next: HomeData) => view.rerender(withProviders(tree(next), locale)),
  };
}

function summary(todayHabits: TodayHabit[]): HomePanelSummary {
  return {
    week: { start: "2026-10-12", end: "2026-10-18", due: 0, completed: 0, failed: 0 },
    previousWeek: { start: "2026-10-05", end: "2026-10-07", due: 0, completed: 0, failed: 0 },
    todayHabits,
  };
}

function habit(id: string, name: string, tasks: Task[], currentStreak = 2): TodayHabit {
  return {
    habitId: id,
    name,
    currentStreak,
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status })),
  };
}

const panel = () => screen.getByRole("region", { name: "Hábitos que piden algo hoy" });
const habitRow = (id: string) => within(panel()).getByTestId(`habit-row-${id}`);
const main = () => screen.getByTestId("home");

/** Abre el check de `container` y elige un estado. */
async function pick(container: HTMLElement, status: "yes" | "no" | "pending") {
  await userEvent.click(within(container).getByTestId("status-button"));
  await userEvent.click(await screen.findByTestId(`status-${status}`));
}

const mainRow = (task: Task) =>
  within(main()).queryAllByTestId(`task-row-${task.id}`).find((row) => !panel().contains(row));

beforeEach(() => {
  vi.clearAllMocks();
  setViewportWidth(SIDE_PANEL_MIN_WIDTH);
  vi.mocked(api.tasks.completed).mockResolvedValue({ tasks: [] });
  vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [] });
  // Las respuestas de guardar no llegan: lo que se ve no depende del servidor
  vi.mocked(api.tasks.complete).mockReturnValue(new Promise(() => {}));
  vi.mocked(api.tasks.setStatus).mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("Hábitos que piden algo hoy en el panel de Inicio", { timeout: 20_000 }, () => {
  it("cada fila lleva el color y el icono de la lista de su tarea", async () => {
    const gym: Category = {
      ...category,
      id: "c-gym",
      name: "Ejercicios",
      is_default: false,
      color: "#22a559",
    };
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    const piernas = makeTask({ title: "Piernas", due_date: TODAY, category_id: gym.id });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary([habit("h-leer", "Leer", [leer]), habit("h-gym", "Entrenar", [piernas])])
    );
    renderHome({ tasks: [leer, piernas], categories: [category, gym] });

    const gymRow = await waitFor(() => within(habitRow("h-gym")).getByTestId(`habit-task-${piernas.id}`));
    expect(within(gymRow).getByTestId("habit-task-list-bar")).toHaveStyle({
      backgroundColor: "rgb(34, 165, 89)",
    });
    expect(gymRow).toHaveTextContent("Ejercicios:");
    // Una lista sin color usa el primario
    const leerRow = within(habitRow("h-leer")).getByTestId(`habit-task-${leer.id}`);
    expect(within(leerRow).getByTestId("habit-task-list-bar").style.backgroundColor).toBe(
      "var(--primary)"
    );
    expect(leerRow).toHaveTextContent("General:");
  });

  it("mientras llega el resumen, Hábitos y Esta semana muestran skeletons", async () => {
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    const pending = deferred<HomePanelSummary>();
    vi.mocked(api.sidePanel.summary).mockReturnValue(pending.promise);
    renderHome({ tasks: [leer] });

    expect(panel()).toHaveAttribute("aria-busy", "true");
    expect(within(panel()).getAllByTestId("side-panel-skeleton").length).toBeGreaterThan(0);
    const week = screen.getByTestId("side-panel-week");
    expect(within(week).getAllByTestId("side-panel-skeleton").length).toBeGreaterThan(0);
    // Lo que sale del board no espera: ni el progreso de hoy ni las vencidas
    expect(
      within(screen.getByTestId("side-panel-today-progress")).queryByTestId("side-panel-skeleton")
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("week-card-overdue")).queryByTestId("side-panel-skeleton")
    ).not.toBeInTheDocument();

    pending.resolve(summary([habit("h-leer", "Leer", [leer])]));
    await waitFor(() => habitRow("h-leer"));
    expect(screen.getByTestId("side-panel").querySelectorAll('[data-testid="side-panel-skeleton"]')).toHaveLength(0);
    expect(panel()).toHaveAttribute("aria-busy", "false");
  });

  it("lista cada hábito con su tarea de hoy y su racha", async () => {
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary([habit("h-leer", "Leer", [leer], 12)])
    );
    renderHome({ tasks: [leer] });

    const row = await waitFor(() => habitRow("h-leer"));
    expect(row).toHaveTextContent("Leer");
    expect(row).toHaveTextContent("Leer 20 min");
    expect(within(row).getByTestId("streak-badge")).toHaveTextContent("12");
    expect(within(panel()).getByTestId("side-panel-habits-count")).toHaveTextContent(
      "0 de 1 al día"
    );
    expect(within(panel()).getByRole("link", { name: "Ver la página de hábitos" })).toHaveAttribute(
      "href",
      "/habits"
    );
  });

  it("marcar la tarea en el panel la saca de Pendientes en el main", async () => {
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(summary([habit("h-leer", "Leer", [leer])]));
    renderHome({ tasks: [leer] });
    await waitFor(() => habitRow("h-leer"));
    expect(mainRow(leer)).toBeDefined();

    await pick(habitRow("h-leer"), "yes");

    expect(api.tasks.complete).toHaveBeenCalledWith(leer.id, "yes");
    expect(mainRow(leer)).toBeUndefined();
    expect(habitRow("h-leer")).toHaveAttribute("data-status", "yes");
    expect(within(panel()).getByTestId("side-panel-habits-count")).toHaveTextContent(
      "1 de 1 al día"
    );
  });

  it("el check también la marca fallada", async () => {
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(summary([habit("h-leer", "Leer", [leer])]));
    renderHome({ tasks: [leer] });
    await waitFor(() => habitRow("h-leer"));

    await pick(habitRow("h-leer"), "no");

    expect(api.tasks.complete).toHaveBeenCalledWith(leer.id, "no");
    expect(habitRow("h-leer")).toHaveAttribute("data-status", "no");
    expect(within(panel()).getByTestId("side-panel-habits-count")).toHaveTextContent(
      "0 de 1 al día"
    );
  });

  it("resolver la tarea en el main cambia la fila al instante, y deshacer la devuelve", async () => {
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(summary([habit("h-leer", "Leer", [leer])]));
    renderHome({ tasks: [leer] });
    await waitFor(() => habitRow("h-leer"));

    await pick(mainRow(leer)!, "yes");
    expect(habitRow("h-leer")).toHaveAttribute("data-status", "yes");

    // Deshacer desde el panel la devuelve a Pendientes en los dos sitios
    await pick(habitRow("h-leer"), "pending");
    expect(habitRow("h-leer")).toHaveAttribute("data-status", "pending");
    expect(mainRow(leer)).toBeDefined();
  });

  it("muestra como máximo 3, pendientes primero, y Ver N más despliega el resto", async () => {
    const tasks = ["A", "B", "C", "D", "E"].map((name) =>
      makeTask({ title: `Tarea ${name}`, due_date: TODAY })
    );
    const done = { ...tasks[0], status: "yes" as const, completed_at: `${TODAY}T08:00:00Z` };
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary(tasks.map((t, i) => habit(`h${i}`, `Hábito ${i}`, [t])))
    );
    renderHome({ tasks: tasks.slice(1), completedToday: [done] });

    await waitFor(() => within(panel()).getByTestId("habit-row-h1"));
    const ids = () =>
      within(panel())
        .getAllByTestId(/^habit-row-/)
        .map((row) => row.dataset.testid);
    expect(ids()).toEqual(["habit-row-h1", "habit-row-h2", "habit-row-h3"]);
    expect(within(panel()).getByTestId("side-panel-habits-count")).toHaveTextContent(
      "1 de 5 al día"
    );

    await userEvent.click(within(panel()).getByRole("button", { name: "Ver 2 más" }));
    // El ya cumplido, al final
    expect(ids()).toEqual([
      "habit-row-h1",
      "habit-row-h2",
      "habit-row-h3",
      "habit-row-h4",
      "habit-row-h0",
    ]);
    await userEvent.click(within(panel()).getByRole("button", { name: "Ver menos" }));
    expect(ids()).toHaveLength(3);
  });

  it("un hábito con varias tareas hoy se despliega en una fila por tarea", async () => {
    const t1 = makeTask({ title: "Lección", due_date: TODAY });
    const t2 = makeTask({ title: "Podcast", due_date: TODAY });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary([habit("h-ingles", "Inglés", [t1, t2])])
    );
    renderHome({ tasks: [t1, t2] });

    const row = await waitFor(() => habitRow("h-ingles"));
    expect(row).toHaveTextContent("0/2 tareas");
    const first = within(row).getByTestId(`habit-task-${t1.id}`);
    expect(within(row).getByTestId(`habit-task-${t2.id}`)).toHaveTextContent("Podcast");

    // Una cumplida no basta: el hábito sigue pendiente hasta cumplir todas
    await pick(first, "yes");
    expect(habitRow("h-ingles")).toHaveAttribute("data-status", "pending");
    expect(habitRow("h-ingles")).toHaveTextContent("1/2 tareas");

    await pick(within(habitRow("h-ingles")).getByTestId(`habit-task-${t2.id}`), "yes");
    expect(habitRow("h-ingles")).toHaveAttribute("data-status", "yes");
  });

  it("la racha se actualiza con el refresco del resumen tras un cambio guardado", async () => {
    const leer = makeTask({ title: "Leer 20 min", due_date: TODAY });
    const closed = { ...leer, status: "yes" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [closed] });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary([habit("h-leer", "Leer", [leer], 4)])
    );
    renderHome({ tasks: [leer] });
    await waitFor(() =>
      expect(within(habitRow("h-leer")).getByTestId("streak-badge")).toHaveTextContent("4")
    );

    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary([habit("h-leer", "Leer", [closed], 5)])
    );
    await pick(habitRow("h-leer"), "yes");

    await waitFor(() =>
      expect(within(habitRow("h-leer")).getByTestId("streak-badge")).toHaveTextContent("5")
    );
  });

  it("sin hábitos que pidan algo hoy lo dice", async () => {
    vi.mocked(api.sidePanel.summary).mockResolvedValue(summary([]));
    renderHome({});
    expect(
      await within(panel()).findByText("Hoy ningún hábito te pide nada.")
    ).toBeInTheDocument();
  });

  it("sale en inglés", async () => {
    const leer = makeTask({ title: "Read 20 min", due_date: TODAY });
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary([habit("h-leer", "Read", [leer])])
    );
    renderHome({ tasks: [leer] }, "en");

    const section = screen.getByRole("region", { name: "Habits asking for something today" });
    await waitFor(() =>
      expect(within(section).getByTestId("side-panel-habits-count")).toHaveTextContent(
        "0 of 1 on track"
      )
    );
  });
});
