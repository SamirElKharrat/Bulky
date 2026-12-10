import { describe, expect, it } from "vitest";
import { OnceGate } from "./once";

describe("cada carta se cuenta una sola vez", () => {
  it("once", () => {
    const g = new OnceGate();
    expect(g.accept("A")).toBe(true);
    expect(g.accept("A")).toBe(false);
    expect(g.accept("B")).toBe(true);
    expect(g.accept("A")).toBe(true);
    g.reset();
    expect(g.accept("A")).toBe(true);
  });
});
