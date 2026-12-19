"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { enUS, es as esLocale } from "date-fns/locale";
import { NextFocus } from "@/components/home/NextFocus";
import { TodayHabits } from "@/components/home/TodayHabits";
import { TodayProgressRing } from "@/components/home/TodayProgressRing";
import { WeekSummary } from "@/components/home/WeekSummary";
import { SidePanel } from "@/components/layout/SidePanel";
import { useTaskBoard } from "@/components/tasks/TaskBoard";
import { api } from "@/lib/api/client";
import { useLocale } from "@/lib/i18n/locale-context";
import { parseDate } from "@/lib/recurrence";
import type { HomePanelSummary } from "@/lib/side-panel";

type HomeSidePanelProps = {
  /** El día del usuario, yyyy-MM-dd */
  today: string;
  success: number;
  failure: number;
  pending: number;
};

/**
 * Panel "Tu día" de Inicio. Vive dentro del `TaskBoard`, así que sus cifras
 * salen del mismo estado que el contenido principal y cambian con él al
 * instante. Lo que no puede derivar de ahí lo pide al resumen, una sola vez
 * para todas las secciones.
 */
export function HomeSidePanel(props: HomeSidePanelProps) {
  const { t } = useLocale();
  return (
    <SidePanel label={t.sidePanel.yourDay}>
      <HomeSidePanelSections {...props} />
    </SidePanel>
  );
}

/** El contenido del panel: sólo existe (y pide el resumen) con el panel montado. */
function HomeSidePanelSections({ today, success, failure, pending }: HomeSidePanelProps) {
  const { locale, t } = useLocale();
  const summary = useHomePanelSummary();
  const dateLocale = locale === "es" ? esLocale : enUS;

  return (
    <>
      <div className="flex items-baseline justify-between gap-2 px-0.5 pt-1">
        <h2 className="text-lg font-bold">{t.sidePanel.yourDay}</h2>
        <span className="text-sm text-muted-foreground">
          {format(parseDate(today), "EEE d MMM", { locale: dateLocale })}
        </span>
      </div>
      <section
        className="rounded-xl border bg-card p-4 text-card-foreground"
        data-testid="side-panel-today-progress"
      >
        <TodayProgressRing success={success} failure={failure} pending={pending} />
      </section>
      <NextFocus />
      <TodayHabits summary={summary} />
      <WeekSummary summary={summary} />
    </>
  );
}

/**
 * `GET /api/side-panel/summary` de Inicio, que se vuelve a pedir con cada
 * cambio guardado del board (que incluye los avisos en vivo de otras pestañas)
 * y con cada cambio del día del usuario. Null hasta que llega el primero;
 * mientras se recarga se quedan los últimos valores. Sólo se monta con el
 * panel, así que por debajo del breakpoint no pide nada.
 */
function useHomePanelSummary(): HomePanelSummary | null {
  const board = useTaskBoard();
  const [summary, setSummary] = useState<HomePanelSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.sidePanel
      .summary({ kind: "home" })
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      // Sin respuesta se quedan los últimos valores; el siguiente cambio
      // guardado lo vuelve a intentar
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [board.completedVersion, board.today]);

  return summary;
}
