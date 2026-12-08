import { beforeEach, describe, expect, it } from "vitest";
import { get } from "idb-keyval";
import { DEFAULT_COLLECTION, useStore } from "../store";
import { applySyncData, isEmptyLocal, makeSyncData, syncHash, type SyncData } from "./snapshot";

const base = useStore.getState();
beforeEach(() => {
  useStore.setState({
    entries: {}, decks: [], saleLists: [], covers: {}, cardImages: {}, cardColl: {}, theme: "system", lastBatch: null, ops: [],
    collections: [{ id: DEFAULT_COLLECTION, name: "Mi bulk", color: "#4558C9", createdAt: 0 }], sync: base.sync,
  });
});

const deck = { id: "d1", name: "Mazo", zones: { legend: {}, champion: {}, battlefields: {}, main: { "OGN-001": 3 }, runes: {}, side: {} }, updatedAt: 1 };

describe("makeSyncData", () => {
  it("no lleva fotos, aspecto ni la imagen de las colecciones", () => {
    useStore.setState({ covers: { OGN: "data:x" }, cardImages: { "OGN-1": "data:y" }, theme: "dark",
      collections: [{ id: "main", name: "Mi bulk", color: "#000", image: "data:z", createdAt: 0 }] });
    const d = makeSyncData() as unknown as Record<string, unknown>;
    expect(d).not.toHaveProperty("covers");
    expect(d).not.toHaveProperty("cardImages");
    expect(d).not.toHaveProperty("theme");
    expect((d.collections as object[])[0]).not.toHaveProperty("image");
  });
});

describe("applySyncData", () => {
  it("sustituye los datos y conserva lo de este aparato", () => {
    useStore.setState({ theme: "dark", covers: { OGN: "data:x" }, cardImages: { k: "data:y" },
      collections: [{ id: "c2", name: "Raras", color: "#f00", image: "data:img", createdAt: 1 }],
      lastBatch: { at: 1, items: [] }, entries: { "OGN-001|EN|0|c2": 1 } });
    const opsBefore = useStore.getState().ops.length;
    const remote: SyncData = {
      entries: { "OGN-002|EN|0|c2": 4 }, collections: [{ id: "c2", name: "Raras 2", color: "#0f0", createdAt: 1 }],
      decks: [deck], saleLists: [], cardColl: {}, shareBase: "https://x", priceProfile: "trend",
    };
    applySyncData(remote);
    const s = useStore.getState();
    expect(s.entries).toEqual({ "OGN-002|EN|0|c2": 4 });
    expect(s.decks).toHaveLength(1);
    expect(s.collections[0]).toMatchObject({ name: "Raras 2", image: "data:img" });
    expect(s.theme).toBe("dark");
    expect(s.covers).toEqual({ OGN: "data:x" });
    expect(s.cardImages).toEqual({ k: "data:y" });
    expect(s.lastBatch).toBeNull();
    expect(s.ops).toHaveLength(opsBefore);
    expect(s.shareBase).toBe("https://x");
  });
});

describe("syncHash", () => {
  it("no depende del orden de las claves y cambia si cambia una copia", async () => {
    useStore.setState({ entries: { a: 1, b: 2 } });
    const a = makeSyncData();
    useStore.setState({ entries: { b: 2, a: 1 } });
    const b = makeSyncData();
    expect(await syncHash(a)).toBe(await syncHash(b));
    useStore.setState({ entries: { a: 1, b: 3 } });
    expect(await syncHash(makeSyncData())).not.toBe(await syncHash(a));
  });
});

describe("isEmptyLocal", () => {
  it("vacío al empezar, no con una copia, un mazo o una lista", () => {
    expect(isEmptyLocal(makeSyncData())).toBe(true);
    useStore.setState({ entries: { "OGN-001|EN|0|main": 1 } });
    expect(isEmptyLocal(makeSyncData())).toBe(false);
    useStore.setState({ entries: {}, decks: [deck] });
    expect(isEmptyLocal(makeSyncData())).toBe(false);
    useStore.setState({ decks: [], saleLists: [{ id: "s", name: "V", round: 0, items: [], createdAt: 0, updatedAt: 0 }] });
    expect(isEmptyLocal(makeSyncData())).toBe(false);
  });
});

describe("estado de sincronización guardado", () => {
  it("dirty se guarda en el disco", async () => {
    useStore.getState().setSync({ dirty: true });
    await new Promise((r) => setTimeout(r, 50));
    const raw = JSON.parse((await get("bulksort-v1")) as string);
    expect(raw.state.sync.dirty).toBe(true);
  });
  it("la migración desde la versión 4 añade sync vacío", () => {
    const st = useStore.persist.getOptions().migrate!({ entries: {} }, 4) as { sync: unknown };
    expect(st.sync).toEqual({ email: null, deviceName: "", rev: null, hash: null, dirty: false, lastSyncAt: null, changedAt: null, lastError: null });
  });
});
