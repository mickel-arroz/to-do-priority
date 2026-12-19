"use client";

import { useEffect, useState } from "react";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { api } from "@/lib/api/client";
import type { CategoryPanelSummary, HomePanelSummary } from "@/lib/side-panel";
import type { BoardScope } from "@/lib/task-board";

type PanelSummaryOf<S extends BoardScope> = S extends { kind: "category" }
  ? CategoryPanelSummary
  : HomePanelSummary;

/**
 * `GET /api/side-panel/summary` del `scope` del panel, que se vuelve a pedir
 * con cada cambio guardado del board (que incluye los avisos en vivo de otras
 * pestañas) y con cada cambio del día del usuario. Null hasta que llega el
 * primero; mientras se recarga se quedan los últimos valores. Se usa dentro
 * del panel, que sólo se monta a partir del breakpoint: por debajo no pide
 * nada.
 */
export function usePanelSummary<S extends BoardScope>(scope: S): PanelSummaryOf<S> | null {
  const board = useTaskBoard();
  const [summary, setSummary] = useState<PanelSummaryOf<S> | null>(null);
  // El scope llega como objeto nuevo en cada render: lo que cuenta es su id
  const categoryId = scope.kind === "category" ? scope.categoryId : null;

  useEffect(() => {
    let cancelled = false;
    const current: BoardScope = categoryId ? { kind: "category", categoryId } : { kind: "home" };
    api.sidePanel
      .summary(current)
      .then((data) => {
        if (!cancelled) setSummary(data as PanelSummaryOf<S>);
      })
      // Sin respuesta se quedan los últimos valores; el siguiente cambio
      // guardado lo vuelve a intentar
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [categoryId, board.completedVersion, board.today]);

  return summary;
}
