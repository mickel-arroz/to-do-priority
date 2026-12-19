"use client";

import type { ReactNode } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/**
 * Ancho mínimo de ventana en el que el panel cabe en el margen derecho sin
 * desplazar el contenido principal. El contenedor (896) va centrado en lo que
 * deja la barra lateral colapsada (64), así que cada margen mide
 * (ancho − 64 − 896) / 2, y el derecho debe alojar 32 de separación + 320 de
 * panel + 32 de aire: (1728 − 960) / 2 = 384.
 */
export const SIDE_PANEL_MIN_WIDTH = 1728;
const SIDE_PANEL_QUERY = `(min-width: ${SIDE_PANEL_MIN_WIDTH}px)`;

type SidePanelProps = {
  /** Nombre accesible del `aside` (p. ej. "Tu día") */
  label: string;
  children: ReactNode;
};

/**
 * Panel lateral derecho de las pantallas anchas. Se renderiza dentro del
 * contenido de la página, cuyo contenedor debe ser `relative`, y se coloca en
 * el margen con posicionamiento absoluto: el contenido principal no cambia de
 * sitio ni de ancho. Por debajo del breakpoint no se monta (no sólo se oculta):
 * sus secciones no calculan ni piden nada que nadie vaya a ver.
 * El `aside` lleva el fondo de la página para tapar la cuadrícula; cada sección
 * es su propia tarjeta.
 */
export function SidePanel({ label, children }: SidePanelProps) {
  const wide = useMediaQuery(SIDE_PANEL_QUERY);
  if (!wide) return null;

  return (
    // La columna ocupa todo el alto del contenido para que el panel pueda ir
    // sticky dentro de ella. 4rem = el padding horizontal del contenedor de
    // AppShell (md:px-8) + 32 px de separación con el main.
    <div className="absolute inset-y-0 left-[calc(100%+4rem)] w-80">
      <aside
        aria-label={label}
        data-testid="side-panel"
        className="sticky top-6 flex max-h-[calc(100dvh-3rem)] flex-col gap-3 overflow-y-auto bg-background"
      >
        {children}
      </aside>
    </div>
  );
}
