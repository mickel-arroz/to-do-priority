"use client";

import { format } from "date-fns";
import { enUS, es as esLocale } from "date-fns/locale";
import { NextFocus } from "@/components/home/NextFocus";
import { TodayHabits } from "@/components/home/TodayHabits";
import { TodayProgressRing } from "@/components/home/TodayProgressRing";
import { WeekSummary } from "@/components/home/WeekSummary";
import { SidePanel } from "@/components/layout/SidePanel";
import { usePanelSummary } from "@/hooks/usePanelSummary";
import { useLocale } from "@/lib/i18n/locale-context";
import { parseDate } from "@/lib/recurrence";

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
  const summary = usePanelSummary({ kind: "home" });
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

