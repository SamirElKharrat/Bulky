import { del } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { AUTO_KEY, backupOf, dailyCopy, listAutoCopies, restoreSafely } from "./autoBackup";
import { makeBackup } from "./backup";
import { DEFAULT_COLLECTION, useStore } from "./store";

const DAY = 86400000;
const T = new Date(2026, 11, 20, 12).getTime();
const put = (n: number) => useStore.setState({ entries: { "OGN-001|EN|0|main": n } });
beforeEach(async () => {
  await del(AUTO_KEY);
  useStore.setState({ entries: {}, decks: [], saleLists: [], covers: {}, cardImages: {}, collections: [{ id: DEFAULT_COLLECTION, name: "Mi bulk", color: "#4558C9", createdAt: 0, image: "data:foto" }] });
});

describe("copias automáticas", () => {
  it("una_al_dia_y_solo_si_algo_cambio", async () => {
    await dailyCopy(T);
    expect(await listAutoCopies()).toHaveLength(0); // vacía: no se guarda
    put(1); await dailyCopy(T); put(2); await dailyCopy(T + 1000);
    expect(await listAutoCopies()).toHaveLength(1);
    await dailyCopy(T + DAY); await dailyCopy(T + 2 * DAY);
    expect((await listAutoCopies()).map((c) => Object.values(c.backup.entries)[0])).toEqual([2, 1]);
  });
  it("guarda_como_mucho_siete", async () => {
    for (let i = 0; i < 10; i++) { put(i + 1); await dailyCopy(T + i * DAY); }
    const l = await listAutoCopies();
    expect(l).toHaveLength(7);
    expect(Object.values(l[0].backup.entries)[0]).toBe(10);
  });
  it("reemplazar_guarda_antes_lo_que_habia_y_se_puede_volver", async () => {
    put(1); const old = makeBackup();
    put(9); useStore.setState({ covers: { OGN: "data:mia" } });
    await restoreSafely(old, "replace", T);
    expect(useStore.getState().entries).toEqual({ "OGN-001|EN|0|main": 1 });
    const [c] = await listAutoCopies();
    expect(c.kind).toBe("restore");
    await restoreSafely(backupOf(c), "replace", T + 1);
    expect(useStore.getState().entries).toEqual({ "OGN-001|EN|0|main": 9 });
    expect(useStore.getState().covers).toEqual({ OGN: "data:mia" });
  });
  it("la_del_dia_va_sin_fotos_y_al_restaurarla_se_quedan_las_de_ahora", async () => {
    put(1); useStore.setState({ cardImages: { k: "data:x" } });
    await dailyCopy(T);
    const [c] = await listAutoCopies();
    expect(JSON.stringify(c)).not.toContain("data:");
    expect(backupOf(c)).toMatchObject({ cardImages: { k: "data:x" }, collections: [{ image: "data:foto" }] });
  });
});
