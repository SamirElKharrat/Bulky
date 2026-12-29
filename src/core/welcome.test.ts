import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "./store";
import { endWelcome, isFirstRun } from "./welcome";

describe("primer inicio", () => {
  beforeEach(() => localStorage.clear());
  const s = useStore.getInitialState();

  it("sale en una instalación nueva y no vuelve al terminarlo", () => {
    expect(isFirstRun(s)).toBe(true);
    endWelcome();
    expect(isFirstRun(s)).toBe(false);
  });

  it("no sale a quien ya usa Bulky", () => {
    expect(isFirstRun({ ...s, entries: { "OGN-001|EN|0|bulk": 1 } })).toBe(false);
    expect(isFirstRun({ ...s, collections: [...s.collections, { ...s.collections[0], id: "x" }] })).toBe(false);
    expect(isFirstRun({ ...s, sync: { ...s.sync, email: "a@b.c" } })).toBe(false);
  });
});
