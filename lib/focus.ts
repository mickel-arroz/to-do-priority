import type { Task } from "@/lib/types";

/** La tarea sugerida por "Siguiente foco" y su posición entre las candidatas. */
export type Focus = { task: Task; position: number; total: number };

/**
 * La primera candidata que no se saltó, o la primera de todas si ya se
 * saltaron todas (Saltar da la vuelta). Las candidatas llegan ya en el orden de
 * Pendientes; los saltos de tareas que ya no son candidatas no cuentan.
 */
export function pickFocus(
  candidates: Task[],
  skipped: ReadonlySet<string>
): Focus | null {
  if (candidates.length === 0) return null;
  const index = Math.max(
    0,
    candidates.findIndex((task) => !skipped.has(task.id))
  );
  return { task: candidates[index], position: index + 1, total: candidates.length };
}

/**
 * Los saltos tras saltar la tarea en foco. Sólo guarda candidatas, y al
 * saltarlas todas vuelve a empezar desde la primera.
 */
export function skipFocus(
  candidates: Task[],
  skipped: ReadonlySet<string>
): ReadonlySet<string> {
  const focus = pickFocus(candidates, skipped);
  if (!focus) return new Set();
  const next = new Set(
    candidates
      .map((task) => task.id)
      .filter((id) => skipped.has(id) || id === focus.task.id)
  );
  return next.size === candidates.length ? new Set() : next;
}
