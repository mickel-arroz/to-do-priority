"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useMotionValue, useTransform } from "motion/react";
import { Check, X } from "@/components/icons";
import { cn } from "@/lib/utils";

const SWIPE_THRESHOLD = 80;

type SwipeToResolveProps = {
  /** Se llama al pasar el umbral: derecha cumplida ('yes'), izquierda fallada ('no') */
  onResolve: (status: "yes" | "no") => void;
  /** Clases de la tarjeta que se arrastra, según si se está deslizando */
  cardClassName: (swiping: boolean) => string;
  /** Estilos en línea de la tarjeta (p. ej. un color de lista), según si se desliza */
  cardStyle?: (swiping: boolean) => CSSProperties | undefined;
  /** `data-testid` del contenedor */
  testId?: string;
  /** El contenido, según si se está deslizando (arrastrando o saliendo) */
  children: (swiping: boolean) => ReactNode;
};

/**
 * El gesto de las filas de tarea: arrastrar a la derecha más allá del umbral
 * la cumple (verde), a la izquierda la falla (rojo), y la tarjeta sale por ese
 * lado. Lo comparten la fila del listado y las del panel lateral, así que el
 * umbral, los colores y la animación son los mismos en todas. El click que
 * llega al soltar un arrastre no llega al contenido: un swipe no abre nada.
 */
export function SwipeToResolve({
  onResolve,
  cardClassName,
  cardStyle,
  testId,
  children,
}: SwipeToResolveProps) {
  const x = useMotionValue(0);
  const [leaving, setLeaving] = useState<"yes" | "no" | null>(null);
  const [dragging, setDragging] = useState(false);
  const draggedRef = useRef(false);
  const yesOpacity = useTransform(x, [0, SWIPE_THRESHOLD], [0, 1]);
  const noOpacity = useTransform(x, [-SWIPE_THRESHOLD, 0], [1, 0]);

  function handleDragEnd(_: unknown, info: { offset: { x: number }; velocity: { x: number } }) {
    setDragging(false);
    const past =
      Math.abs(info.offset.x) > SWIPE_THRESHOLD ||
      Math.abs(info.velocity.x) > 500;
    if (!past) return;
    const status = info.offset.x > 0 ? "yes" : "no";
    setLeaving(status);
    onResolve(status);
  }

  const swiping = dragging || leaving !== null;

  return (
    <div className="relative overflow-hidden rounded-lg" data-testid={testId}>
      {/* Fondos que asoman detrás de la tarjeta */}
      <motion.div
        style={{ opacity: yesOpacity }}
        className="absolute inset-0 flex items-center justify-start rounded-lg bg-success px-4"
        aria-hidden
      >
        <Check className="size-6 text-on-strong" />
      </motion.div>
      <motion.div
        style={{ opacity: noOpacity }}
        className="absolute inset-0 flex items-center justify-end rounded-lg bg-failure px-4"
        aria-hidden
      >
        <X className="size-6 text-on-strong" />
      </motion.div>

      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.9}
        style={{ ...cardStyle?.(swiping), x, touchAction: "pan-y" }}
        onPointerDownCapture={() => {
          draggedRef.current = false;
        }}
        onDragStart={() => {
          setDragging(true);
          draggedRef.current = true;
        }}
        onDragEnd={handleDragEnd}
        onClickCapture={(e) => {
          if (!draggedRef.current) return;
          draggedRef.current = false;
          e.stopPropagation();
        }}
        animate={
          leaving
            ? { x: leaving === "yes" ? 500 : -500, opacity: 0 }
            : undefined
        }
        transition={{ duration: 0.25 }}
        className={cn(
          "relative flex cursor-grab items-center rounded-lg border bg-card shadow-sm transition-colors active:cursor-grabbing",
          cardClassName(swiping)
        )}
      >
        {children(swiping)}
      </motion.div>
    </div>
  );
}
