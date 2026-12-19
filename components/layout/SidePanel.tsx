"use client";

import type { ReactNode } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/**
 * Ancho mínimo de ventana a partir del cual se monta el panel: deja fuera
 * móviles, tablets y laptops de 13 a 15 pulgadas. Con el panel, el contenido
 * (832 + 32 de padding a cada lado) y el panel (64 de separación desde el
 * contenido + 320) se centran juntos en lo que deja la barra lateral
 * colapsada (64): a 1728 px quedan 224 px libres a cada lado.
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
 * contenido de la página, cuyo contenedor debe ser `relative`, y se coloca a
 * su derecha con posicionamiento absoluto: el contenido no cambia de ancho.
 * Su marca `data-side-panel` hace que el contenedor del `AppShell` se corra a
 * la izquierda para centrar contenido y panel juntos, sin que cada página
 * tenga que saberlo. Por debajo del breakpoint no se monta (no sólo se
 * oculta): sus secciones no calculan ni piden nada que nadie vaya a ver.
 * El `aside` lleva el fondo de la página para tapar la cuadrícula; cada sección
 * es su propia tarjeta. Su scroll propio no muestra barra.
 */
export function SidePanel({ label, children }: SidePanelProps) {
  const wide = useMediaQuery(SIDE_PANEL_QUERY);
  if (!wide) return null;

  return (
    // La columna ocupa todo el alto del contenido para que el panel pueda ir
    // sticky dentro de ella. 4rem = el padding horizontal del contenedor de
    // AppShell (md:px-8) + 32 px de separación con el main.
    <div data-side-panel className="absolute inset-y-0 left-[calc(100%+4rem)] w-80">
      <aside
        aria-label={label}
        data-testid="side-panel"
        className="sticky top-6 flex max-h-[calc(100dvh-3rem)] flex-col gap-3 overflow-y-auto bg-background scrollbar-none"
      >
        {children}
      </aside>
    </div>
  );
}
