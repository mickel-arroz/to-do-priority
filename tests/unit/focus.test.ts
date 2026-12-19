import { describe, expect, it } from "vitest";
import { pickFocus, skipFocus } from "@/lib/focus";
import type { Task } from "@/lib/types";

const task = (id: string) => ({ id }) as Task;
const A = task("a");
const B = task("b");
const C = task("c");

describe("pickFocus", () => {
  it("sin candidatas no hay foco", () => {
    expect(pickFocus([], new Set())).toBeNull();
  });

  it("sin saltos, la primera candidata", () => {
    expect(pickFocus([A, B, C], new Set())).toEqual({ task: A, position: 1, total: 3 });
  });

  it("la primera candidata no saltada, con su posición", () => {
    expect(pickFocus([A, B, C], new Set(["a"]))).toEqual({ task: B, position: 2, total: 3 });
  });

  it("si se saltaron todas, vuelve a la primera", () => {
    expect(pickFocus([A, B], new Set(["a", "b"]))).toEqual({ task: A, position: 1, total: 2 });
  });

  it("ignora saltos de tareas que ya no son candidatas", () => {
    expect(pickFocus([B, C], new Set(["a"]))).toEqual({ task: B, position: 1, total: 2 });
  });
});

describe("skipFocus", () => {
  it("salta la tarea en foco y pasa a la siguiente", () => {
    const skipped = skipFocus([A, B, C], new Set());
    expect(pickFocus([A, B, C], skipped)?.task).toBe(B);
    expect(pickFocus([A, B, C], skipFocus([A, B, C], skipped))?.task).toBe(C);
  });

  it("tras la última vuelve a empezar", () => {
    let skipped: ReadonlySet<string> = new Set();
    for (let i = 0; i < 3; i++) skipped = skipFocus([A, B, C], skipped);
    expect(pickFocus([A, B, C], skipped)?.task).toBe(A);
  });

  it("olvida las tareas que ya no son candidatas", () => {
    expect([...skipFocus([B, C], new Set(["a"]))]).toEqual(["b"]);
  });

  it("sin candidatas no cambia nada", () => {
    expect([...skipFocus([], new Set(["a"]))]).toEqual([]);
  });
});
