import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeContent } from "@/components/home/HomeContent";
import { PomodoroProvider } from "@/components/pomodoro/PomodoroProvider";
import { api } from "@/lib/api/client";
import type { Locale } from "@/lib/i18n";
import type { Category, Task } from "@/lib/types";
import { deferred, makeTask, renderWithProviders, routerMock, withProviders } from "./helpers";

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
const YESTERDAY = "2026-10-11";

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

/** Una ventana ancha: el panel lateral sólo se monta desde su breakpoint. */
function setWideViewport() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: /min-width/.test(query),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

const originalMatchMedia = window.matchMedia;

function homeTree(tasks: Task[]) {
  return (
    <PomodoroProvider>
      <HomeContent
        userName="Mickel"
        hour={9}
        today={TODAY}
        dayOfYear={285}
        tasks={tasks}
        completedToday={[]}
        categories={[category]}
        advice={null}
      />
    </PomodoroProvider>
  );
}

function renderHome(tasks: Task[], locale: Locale = "es") {
  const view = renderWithProviders(homeTree(tasks), { locale });
  return {
    ...view,
    /** Lo que hace `router.refresh()` tras guardar o borrar en el formulario. */
    serverRefresh: (next: Task[]) => view.rerender(withProviders(homeTree(next), locale)),
  };
}

const focus = () => screen.getByTestId("side-panel-focus");
const focusTitle = () => within(focus()).getByTestId("focus-title");
const focusPosition = () => within(focus()).getByTestId("focus-position");

async function closeInMain(task: Task, status: "yes" | "no" = "yes") {
  const row = screen.getByTestId(`task-row-${task.id}`);
  await userEvent.click(within(row).getByTestId("status-button"));
  await userEvent.click(await screen.findByTestId(`status-${status}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  setWideViewport();
  vi.mocked(api.tasks.completed).mockResolvedValue({ tasks: [] });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("Siguiente foco", { timeout: 20_000 }, () => {
  it("sigue el orden de Pendientes", () => {
    const p2Overdue = makeTask({ title: "P2 vencida", priority: 2, due_date: YESTERDAY });
    const p1Today = makeTask({ title: "P1 de hoy", priority: 1, due_date: TODAY });
    const p1Overdue = makeTask({ title: "P1 vencida", priority: 1, due_date: "2026-10-03" });
    const future = makeTask({ title: "Futura", priority: 1, due_date: "2026-10-20" });
    renderHome([p2Overdue, p1Today, future, p1Overdue]);

    expect(focusTitle()).toHaveTextContent("P1 vencida");
    expect(focusPosition()).toHaveTextContent("1 de 3");
    expect(within(focus()).getByText(/venció el 3 oct/)).toBeInTheDocument();
    expect(within(focus()).getByText(/Urgente e importante/)).toBeInTheDocument();
  });

  it("Saltar pasa a la siguiente candidata sin llamar a la API", async () => {
    const first = makeTask({ title: "Primera", priority: 1, due_date: TODAY });
    const second = makeTask({ title: "Segunda", priority: 2, due_date: TODAY });
    renderHome([first, second]);

    await userEvent.click(within(focus()).getByRole("button", { name: "Saltar a la siguiente tarea" }));

    expect(focusTitle()).toHaveTextContent("Segunda");
    expect(focusPosition()).toHaveTextContent("2 de 2");
    expect(within(focus()).getByText(/Importante, no urgente · vence hoy/)).toBeInTheDocument();

    // Tras la última vuelve a la primera
    await userEvent.click(within(focus()).getByRole("button", { name: "Saltar a la siguiente tarea" }));
    expect(focusTitle()).toHaveTextContent("Primera");
    expect(focusPosition()).toHaveTextContent("1 de 2");

    expect(api.tasks.complete).not.toHaveBeenCalled();
    expect(api.tasks.setStatus).not.toHaveBeenCalled();
    expect(api.tasks.update).not.toHaveBeenCalled();
  });

  it("con pomodoro abre el pomodoro compartido con sus minutos", async () => {
    renderHome([makeTask({ title: "Informe", due_date: TODAY, pomodoro_minutes: 45 })]);

    expect(within(focus()).queryByRole("button", { name: "Marcar fallada" })).not.toBeInTheDocument();
    await userEvent.click(within(focus()).getByRole("button", { name: "Pomodoro 45:00" }));

    expect(await screen.findByTestId("pomodoro-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("pomodoro-time")).toHaveTextContent("45:00");
  });

  it("sin pomodoro ofrece cumplida, fallada y añadir uno, que abre el detalle", async () => {
    renderHome([makeTask({ title: "Pagar la tarjeta", due_date: TODAY, pomodoro_minutes: 0 })]);

    expect(within(focus()).getByRole("button", { name: "Marcar cumplida" })).toBeInTheDocument();
    expect(within(focus()).getByRole("button", { name: "Marcar fallada" })).toBeInTheDocument();
    expect(within(focus()).queryByRole("button", { name: /Pomodoro/ })).not.toBeInTheDocument();

    await userEvent.click(within(focus()).getByRole("button", { name: "añadir uno" }));

    expect(await screen.findByRole("dialog", { name: "Editar tarea" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("Pagar la tarjeta")).toBeInTheDocument();
  });

  it("cumplir el foco lo quita de Pendientes y pasa a la siguiente", async () => {
    const first = makeTask({ title: "Primera", priority: 1, due_date: TODAY, pomodoro_minutes: 0 });
    const second = makeTask({ title: "Segunda", priority: 2, due_date: TODAY });
    const closed = { ...first, status: "yes" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [second], completedToday: [closed] });
    renderHome([first, second]);

    await userEvent.click(within(focus()).getByRole("button", { name: "Marcar cumplida" }));

    expect(api.tasks.complete).toHaveBeenCalledWith(first.id, "yes");
    expect(screen.queryByTestId(`task-row-${first.id}`)).not.toBeInTheDocument();
    expect(focusTitle()).toHaveTextContent("Segunda");
    expect(focusPosition()).toHaveTextContent("1 de 1");
    await waitFor(() => expect(api.tasks.board).toHaveBeenCalled());
    expect(focusTitle()).toHaveTextContent("Segunda");
  });

  it("fallar el foco lo quita de Pendientes con el toast de siempre", async () => {
    const task = makeTask({ title: "Primera", due_date: TODAY, pomodoro_minutes: 0 });
    const closed = { ...task, status: "no" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [], completedToday: [closed] });
    renderHome([task]);

    await userEvent.click(within(focus()).getByRole("button", { name: "Marcar fallada" }));

    expect(api.tasks.complete).toHaveBeenCalledWith(task.id, "no");
    expect(toast).toHaveBeenCalled();
    expect(screen.queryByTestId(`task-row-${task.id}`)).not.toBeInTheDocument();
    expect(within(focus()).getByText("No tienes tareas pendientes.")).toBeInTheDocument();
  });

  it("completar en el main la tarea en foco recalcula el foco", async () => {
    const first = makeTask({ title: "Primera", priority: 1, due_date: TODAY });
    const second = makeTask({ title: "Segunda", priority: 2, due_date: TODAY });
    const closed = { ...first, status: "yes" as const, completed_at: `${TODAY}T10:00:00Z` };
    vi.mocked(api.tasks.complete).mockResolvedValue({ task: closed, nextTask: null });
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [second], completedToday: [closed] });
    renderHome([first, second]);

    await closeInMain(first);

    expect(focusTitle()).toHaveTextContent("Segunda");
    expect(focusPosition()).toHaveTextContent("1 de 1");
  });

  it("editar la prioridad o la fecha, o borrar, en el main recalcula el foco", () => {
    const first = makeTask({ title: "Primera", priority: 1, due_date: TODAY });
    const second = makeTask({ title: "Segunda", priority: 2, due_date: TODAY });
    const { serverRefresh } = renderHome([first, second]);
    expect(focusTitle()).toHaveTextContent("Primera");

    // Prioridad bajada: la otra pasa delante
    serverRefresh([{ ...first, priority: 3 }, second]);
    expect(focusTitle()).toHaveTextContent("Segunda");
    expect(focusPosition()).toHaveTextContent("1 de 2");

    // Fecha movida al futuro: deja de ser candidata
    serverRefresh([first, { ...second, due_date: "2026-10-20" }]);
    expect(focusTitle()).toHaveTextContent("Primera");
    expect(focusPosition()).toHaveTextContent("1 de 1");

    // Borrada
    serverRefresh([second]);
    expect(focusTitle()).toHaveTextContent("Segunda");
  });

  it("si el guardado falla, el panel y el main vuelven al mismo estado", async () => {
    const task = makeTask({ title: "Primera", due_date: TODAY, pomodoro_minutes: 0 });
    const save = deferred<never>();
    vi.mocked(api.tasks.complete).mockReturnValue(save.promise);
    vi.mocked(api.tasks.board).mockResolvedValue({ tasks: [task], completedToday: [] });
    renderHome([task]);

    await userEvent.click(within(focus()).getByRole("button", { name: "Marcar cumplida" }));
    expect(screen.queryByTestId(`task-row-${task.id}`)).not.toBeInTheDocument();
    expect(within(focus()).getByText("No tienes tareas pendientes.")).toBeInTheDocument();

    save.reject(new Error("boom"));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(await screen.findByTestId(`task-row-${task.id}`)).toBeInTheDocument();
    expect(focusTitle()).toHaveTextContent("Primera");
  });

  it("si nada vence hasta hoy, muestra la próxima con su fecha", () => {
    renderHome([
      makeTask({ title: "Más tarde", priority: 1, due_date: "2026-10-25" }),
      makeTask({ title: "Rutina de espalda", priority: 4, due_date: "2026-10-20" }),
    ]);

    expect(within(focus()).getByText(/Nada vence hoy/)).toHaveTextContent(
      "Nada vence hoy. Próxima: Rutina de espalda, mar 20 oct."
    );
    expect(within(focus()).queryByRole("button")).not.toBeInTheDocument();
    expect(within(focus()).queryByTestId("focus-position")).not.toBeInTheDocument();
  });

  it("sin pendientes, un mensaje sin acciones", () => {
    renderHome([]);

    expect(within(focus()).getByText("No tienes tareas pendientes.")).toBeInTheDocument();
    expect(within(focus()).queryByRole("button")).not.toBeInTheDocument();
  });

  it("sale en inglés", () => {
    renderHome([makeTask({ title: "Report", due_date: YESTERDAY, pomodoro_minutes: 0 })], "en");

    expect(within(focus()).getByText("Next focus")).toBeInTheDocument();
    expect(focusPosition()).toHaveTextContent("1 of 1");
    expect(within(focus()).getByText(/was due yesterday/)).toBeInTheDocument();
    expect(within(focus()).getByRole("button", { name: "Mark done" })).toBeInTheDocument();
  });
});
