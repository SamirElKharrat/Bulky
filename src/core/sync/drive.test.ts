import { expect, it } from "vitest";
import { recentOlds } from "./drive";

it("solo_se_ensenan_las_de_los_ultimos_5_dias_de_nueva_a_vieja", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const old = (rev: number, days: number) => { const d = new Date(now - days * 86400000).toISOString(); return { id: `${rev}`, rev, savedAt: d, replacedAt: d, deviceName: "PC" }; };
  expect(recentOlds([old(1, 6), old(2, 4.9), old(3, 0)], now).map((o) => o.rev)).toEqual([3, 2]);
});
