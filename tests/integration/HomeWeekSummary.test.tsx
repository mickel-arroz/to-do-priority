import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeContent } from "@/components/home/HomeContent";
import { SIDE_PANEL_MIN_WIDTH } from "@/components/layout/SidePanel";
import { PomodoroProvider } from "@/components/pomodoro/PomodoroProvider";
import { LiveSyncProvider } from "@/components/sync/LiveSync";
import { api } from "@/lib/api/client";
import type { Locale } from "@/lib/i18n";
import type { HomePanelSummary } from "@/lib/side-panel";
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

/** Miércoles: la semana va del lunes 12 al domingo 18 de octubre de 2026. */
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

function summary(partial: {
  due: number;
  completed: number;
  failed: number;
  /** El mismo tramo de la semana pasada; por defecto 1 de 3 (33 %) */
  previous?: { due: number; completed: number; failed: number };
}): HomePanelSummary {
  return {
    week: {
      start: "2026-10-12",
      end: "2026-10-18",
      due: partial.due,
      completed: partial.completed,
      failed: partial.failed,
    },
    previousWeek: {
      start: "2026-10-05",
      end: "2026-10-07",
      ...(partial.previous ?? { due: 3, completed: 1, failed: 1 }),
    },
    todayHabits: [],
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

type HomeData = { tasks?: Task[]; today?: string };

function renderHome(data: HomeData, locale: Locale = "es") {
  const live = fakeLiveSync();
  const tree = ({ tasks = [], today = TODAY }: HomeData) => (
    <LiveSyncProvider value={live.sync}>
      <PomodoroProvider>
        <HomeContent
          userName="Mickel"
          hour={9}
          today={today}
          dayOfYear={287}
          tasks={tasks}
          completedToday={[]}
          categories={[category]}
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

const card = (name: string) => screen.getByTestId(`week-card-${name}`);

async function close(task: Task, status: "yes" | "no" = "yes") {
  const row = screen.getByTestId(`task-row-${task.id}`);
  await userEvent.click(within(row).getByTestId("status-button"));
  await userEvent.click(await screen.findByTestId(`status-${status}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  setViewportWidth(SIDE_PANEL_MIN_WIDTH);
  vi.mocked(api.tasks.completed).mockResolvedValue({ tasks: [] });
  vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [] });
  vi.mocked(api.sidePanel.summary).mockResolvedValue(
    summary({ due: 3, completed: 2, failed: 1 })
  );
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("Esta semana en el panel de Inicio", { timeout: 20_000 }, () => {
  it("muestra el rango de la semana y las cuatro tarjetas con sus cifras", async () => {
    renderHome({
      tasks: [
        makeTask({ due_date: "2026-10-13" }), // vencida
        makeTask({ due_date: "2026-10-01" }), // vencida
        makeTask({ due_date: TODAY }), // de hoy: no está vencida
        makeTask({ due_date: "2026-10-20" }), // futura
      ],
    });

    const section = screen.getByRole("region", { name: "Esta semana" });
    expect(within(section).getByText("12 oct – 18 oct")).toBeInTheDocument();
    expect(api.sidePanel.summary).toHaveBeenCalledWith({ kind: "home" });

    await waitFor(() => expect(card("completed")).toHaveTextContent("67%"));
    expect(card("completed")).toHaveTextContent("2 de 3 que vencían");
    expect(card("resolved")).toHaveTextContent("3");
    expect(card("resolved")).toHaveTextContent("2 cumplidas · 1 fallada");
    expect(card("overdue")).toHaveTextContent("2");
    // 67 % frente a 33 % en el mismo tramo de la semana pasada
    expect(card("vs-last-week")).toHaveTextContent("+34 pts");
    expect(card("vs-last-week")).toHaveTextContent("33% la semana pasada");
  });

  it("la tarjeta de vencidas es sólo un contador, sin enlaces ni botones", () => {
    renderHome({ tasks: [makeTask({ due_date: "2026-10-01" })] });
    expect(within(card("overdue")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(card("overdue")).queryByRole("link")).not.toBeInTheDocument();
  });

  it("si la semana va peor que la pasada, lo marca en negativo", async () => {
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary({ due: 4, completed: 1, failed: 0, previous: { due: 2, completed: 2, failed: 0 } })
    );
    renderHome({});

    await waitFor(() => expect(card("vs-last-week")).toHaveTextContent("-75 pts"));
    expect(card("vs-last-week")).toHaveTextContent("100% la semana pasada");
  });

  it("sin nada que venciera esta semana ni la pasada, lo dice en vez de inventar cifras", async () => {
    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary({ due: 0, completed: 0, failed: 0, previous: { due: 0, completed: 0, failed: 0 } })
    );
    renderHome({});

    await waitFor(() => expect(card("completed")).toHaveTextContent("—"));
    expect(card("completed")).toHaveTextContent("Nada vencía aún");
    expect(card("vs-last-week")).toHaveTextContent("—");
    expect(card("vs-last-week")).toHaveTextContent("Sin datos de la semana pasada");
  });

  it("resolver una vencida en el main baja el contador al instante", async () => {
    const overdue = makeTask({ title: "Regar", due_date: "2026-10-10" });
    const other = makeTask({ title: "Barrer", due_date: "2026-10-11" });
    // La respuesta nunca llega: el contador no depende del servidor
    vi.mocked(api.tasks.complete).mockReturnValue(new Promise(() => {}));
    renderHome({ tasks: [overdue, other] });

    expect(card("overdue")).toHaveTextContent("2");
    await close(overdue);
    expect(card("overdue")).toHaveTextContent("1");
  });

  it("borrar una vencida baja el contador", async () => {
    const overdue = makeTask({ title: "Regar", due_date: "2026-10-10" });
    vi.mocked(api.tasks.remove).mockResolvedValue({ ok: true });
    const { serverRefresh } = renderHome({ tasks: [overdue] });

    expect(card("overdue")).toHaveTextContent("1");
    const row = screen.getByTestId(`task-row-${overdue.id}`);
    await userEvent.click(within(row).getByTestId("task-title"));
    await userEvent.click(await screen.findByTestId("task-delete"));
    await userEvent.click(await screen.findByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    serverRefresh({ tasks: [] });

    await waitFor(() => expect(card("overdue")).toHaveTextContent("0"));
  });

  it("borrar desde el formulario también vuelve a pedir el resumen", async () => {
    const task = makeTask({ title: "Regar", due_date: TODAY });
    vi.mocked(api.tasks.remove).mockResolvedValue({ ok: true });
    const { serverRefresh } = renderHome({ tasks: [task] });
    await waitFor(() => expect(card("completed")).toHaveTextContent("67%"));

    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary({ due: 2, completed: 2, failed: 0 })
    );
    const row = screen.getByTestId(`task-row-${task.id}`);
    await userEvent.click(within(row).getByTestId("task-title"));
    await userEvent.click(await screen.findByTestId("task-delete"));
    await userEvent.click(await screen.findByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    serverRefresh({ tasks: [] });

    await waitFor(() => expect(card("completed")).toHaveTextContent("100%"));
  });

  it("al cambiar el día sube el contador y se vuelve a pedir el resumen", async () => {
    const task = makeTask({ due_date: TODAY });
    const { serverRefresh } = renderHome({ tasks: [task] });
    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(1));
    expect(card("overdue")).toHaveTextContent("0");

    serverRefresh({ tasks: [task], today: "2026-10-15" });

    expect(card("overdue")).toHaveTextContent("1");
    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(2));
  });

  it("tras un cambio guardado vuelve a pedir el resumen sin vaciar las tarjetas", async () => {
    const task = makeTask({ title: "Regar", due_date: TODAY });
    const closed = { ...task, status: "yes" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [closed] });
    renderHome({ tasks: [task] });
    await waitFor(() => expect(card("completed")).toHaveTextContent("67%"));

    const next = deferred<HomePanelSummary>();
    vi.mocked(api.sidePanel.summary).mockReturnValue(next.promise);
    await close(task);

    await waitFor(() => expect(api.sidePanel.summary).toHaveBeenCalledTimes(2));
    // Mientras llega la respuesta siguen los últimos valores
    expect(card("completed")).toHaveTextContent("67%");
    expect(card("completed")).toHaveTextContent("2 de 3 que vencían");

    next.resolve(summary({ due: 3, completed: 3, failed: 0 }));
    await waitFor(() => expect(card("completed")).toHaveTextContent("100%"));
    expect(card("resolved")).toHaveTextContent("3 cumplidas · 0 falladas");
  });

  it("un aviso en vivo de otra pestaña vuelve a pedir el resumen", async () => {
    const { live } = renderHome({});
    await waitFor(() => expect(card("completed")).toHaveTextContent("67%"));

    vi.mocked(api.sidePanel.summary).mockResolvedValue(
      summary({ due: 4, completed: 1, failed: 0 })
    );
    live.emit("otra-pestaña");
    await settle();

    await waitFor(() => expect(card("completed")).toHaveTextContent("25%"));
    expect(card("completed")).toHaveTextContent("1 de 4 que vencían");
  });

  it("sale en inglés", async () => {
    renderHome({ tasks: [makeTask({ due_date: "2026-10-01" })] }, "en");

    const section = screen.getByRole("region", { name: "This week" });
    expect(within(section).getByText("Oct 12 – Oct 18")).toBeInTheDocument();
    await waitFor(() => expect(card("completed")).toHaveTextContent("2 of 3 due"));
    expect(card("resolved")).toHaveTextContent("2 completed · 1 failed");
    expect(card("overdue")).toHaveTextContent("Overdue");
    expect(card("vs-last-week")).toHaveTextContent("+34 pts");
    expect(card("vs-last-week")).toHaveTextContent("33% last week");
  });
});
