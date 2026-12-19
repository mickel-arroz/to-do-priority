import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeContent } from "@/components/home/HomeContent";
import { SIDE_PANEL_MIN_WIDTH } from "@/components/layout/SidePanel";
import { PomodoroProvider } from "@/components/pomodoro/PomodoroProvider";
import { api } from "@/lib/api/client";
import type { Locale } from "@/lib/i18n";
import type { Category, Task } from "@/lib/types";
import { makeTask, renderWithProviders, routerMock, withProviders } from "./helpers";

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
    // El resumen de la semana tiene su propio test: aquí nunca contesta
    sidePanel: { summary: vi.fn(() => new Promise(() => {})) },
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

const TODAY = "2026-10-12";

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

type HomeData = { tasks?: Task[]; completedToday?: Task[] };

function homeTree({ tasks = [], completedToday = [] }: HomeData) {
  return (
    <PomodoroProvider>
      <HomeContent
        userName="Mickel"
        hour={9}
        today={TODAY}
        dayOfYear={285}
        tasks={tasks}
        completedToday={completedToday}
        categories={[category]}
        advice={null}
      />
    </PomodoroProvider>
  );
}

function renderHome(data: HomeData, locale: Locale = "es") {
  const view = renderWithProviders(homeTree(data), { locale });
  return {
    ...view,
    /** Lo que hace `router.refresh()`: el servidor entrega props nuevas. */
    serverRefresh: (next: HomeData) =>
      view.rerender(withProviders(homeTree(next), locale)),
  };
}

async function close(task: Task, status: "yes" | "no" = "yes") {
  const row = screen.getByTestId(`task-row-${task.id}`);
  await userEvent.click(within(row).getByTestId("status-button"));
  await userEvent.click(await screen.findByTestId(`status-${status}`));
}

const panel = () => screen.getByRole("complementary", { name: "Tu día" });
const ring = () => within(panel()).getByTestId("side-panel-progress-ring");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.tasks.completed).mockResolvedValue({ tasks: [] });
  vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [] });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("panel lateral de Inicio", { timeout: 20_000 }, () => {
  it("no se monta por debajo del breakpoint", () => {
    setViewportWidth(SIDE_PANEL_MIN_WIDTH - 1);
    renderHome({ tasks: [makeTask({ due_date: TODAY })] });

    expect(screen.getByTestId("home")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("aparece desde el breakpoint con el progreso de hoy", () => {
    setViewportWidth(SIDE_PANEL_MIN_WIDTH);
    const done = makeTask({
      due_date: TODAY,
      status: "yes",
      completed_at: `${TODAY}T08:00:00Z`,
    });
    const failed = makeTask({
      due_date: TODAY,
      status: "no",
      completed_at: `${TODAY}T09:00:00Z`,
    });
    renderHome({
      tasks: [
        makeTask({ due_date: TODAY }),
        makeTask({ due_date: "2026-10-01" }), // vencida: cuenta como pendiente
        makeTask({ due_date: "2026-10-20" }), // futura: no cuenta
      ],
      completedToday: [done, failed],
    });

    expect(ring()).toHaveAccessibleName(/2\/4/);
    expect(within(panel()).getByText("1 completada")).toBeInTheDocument();
    expect(within(panel()).getByText("1 fallada")).toBeInTheDocument();
    expect(within(panel()).getByText("2 pendientes")).toBeInTheDocument();

    // Las mismas cifras que la barra de progreso de Pendientes
    expect(screen.getByTestId("today-progress")).toHaveAccessibleName(/^2\/4/);
  });

  it("el anillo cambia al completar una tarea en el contenido principal", async () => {
    setViewportWidth(1920);
    const task = makeTask({ title: "Regar", due_date: TODAY });
    const other = makeTask({ title: "Barrer", due_date: TODAY });
    const closed = { ...task, status: "yes" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    // La reconciliación tras guardar devuelve el mismo estado que el servidor
    vi.mocked(api.tasks.board).mockResolvedValue({
      tasks: [other],
      completedToday: [closed],
    });
    renderHome({ tasks: [task, other] });

    expect(ring()).toHaveAccessibleName(/0\/2/);

    await close(task);

    await waitFor(() => expect(ring()).toHaveAccessibleName(/1\/2/));
    expect(within(panel()).getByText("1 completada")).toBeInTheDocument();
    expect(within(panel()).getByText("1 pendiente")).toBeInTheDocument();
  });

  it("marcar fallada en el main suma a las falladas del panel", async () => {
    setViewportWidth(1920);
    const task = makeTask({ title: "Regar", due_date: TODAY });
    const closed = { ...task, status: "no" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [closed] });
    renderHome({ tasks: [task] });

    await close(task, "no");

    await waitFor(() =>
      expect(within(panel()).getByText("1 fallada")).toBeInTheDocument()
    );
    expect(ring()).toHaveAccessibleName(/1\/1/);
  });

  it("borrar una pendiente en el main la quita del total del anillo", async () => {
    setViewportWidth(1920);
    const task = makeTask({ title: "Regar", due_date: TODAY });
    const other = makeTask({ title: "Barrer", due_date: TODAY });
    vi.mocked(api.tasks.remove).mockResolvedValue({ ok: true });
    const { serverRefresh } = renderHome({ tasks: [task, other] });

    expect(ring()).toHaveAccessibleName(/0\/2/);

    const row = screen.getByTestId(`task-row-${task.id}`);
    await userEvent.click(within(row).getByTestId("task-title"));
    await userEvent.click(await screen.findByTestId("task-delete"));
    await userEvent.click(await screen.findByRole("button", { name: "Eliminar" }));

    // Borrar refresca la ruta y el board adopta las tareas nuevas del servidor
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    serverRefresh({ tasks: [other] });

    await waitFor(() => expect(ring()).toHaveAccessibleName(/0\/1/));
  });

  it("deshacer una cumplida desde Completados la devuelve a pendiente", async () => {
    setViewportWidth(1920);
    const task = makeTask({
      title: "Regar",
      due_date: TODAY,
      status: "yes",
      completed_at: `${TODAY}T10:00:00Z`,
    });
    const reopened = { ...task, status: "pending" as const, completed_at: null };
    vi.mocked(api.tasks.setStatus).mockResolvedValue({ task: reopened });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [reopened], completedToday: [] });
    renderHome({ completedToday: [task] });

    expect(ring()).toHaveAccessibleName(/1\/1/);

    await userEvent.click(screen.getByTestId("section-completed"));
    const row = await screen.findByTestId(`completed-row-${task.id}`);
    await userEvent.click(within(row).getByTestId("status-button"));
    await userEvent.click(await screen.findByTestId("status-pending"));

    await waitFor(() => expect(ring()).toHaveAccessibleName(/0\/1/));
    expect(within(panel()).getByText("1 pendiente")).toBeInTheDocument();
  });

  it("sale en inglés", () => {
    setViewportWidth(1920);
    renderHome({ tasks: [makeTask({ due_date: TODAY })] }, "en");

    const aside = screen.getByRole("complementary", { name: "Your day" });
    expect(within(aside).getByText("Today's progress")).toBeInTheDocument();
    expect(within(aside).getByText("1 pending")).toBeInTheDocument();
  });
});
