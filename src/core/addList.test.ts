import { beforeEach, describe, expect, it } from "vitest";
import { set as idbSet, get as idbGet } from "idb-keyval";
import { addScanned, confirmItem, pendingCount, persistAddList, restoreAddList, saveAddList, useAddList, ADD_LIST_KEY } from "./addList";
import { useStore } from "./store";
import { testCatalog } from "./scan/testCatalog";

const cat = testCatalog();
const card = (k: string) => cat.byKey.get(k)!;
const add = (k: string) => addScanned({ kind: "add", card: card(k) }, "EN", false);

beforeEach(() => { useAddList.setState({ list: [] }); useStore.setState({ entries: {} }); });

describe("lista de añadir", () => {
  it("addScanned_suma_misma_fila", () => {
    add("OGN-001"); add("OGN-017"); add("OGN-001");
    const l = useAddList.getState().list;
    expect(l.map((i) => [i.card.key, i.qty])).toEqual([["OGN-001", 2], ["OGN-017", 1]]);
  });
  it("addScanned_pendiente_no_se_junta", () => {
    add("OGN-007");
    addScanned({ kind: "ask", card: card("OGN-007"), options: [card("OGN-007"), card("OGN-007A")], why: "variant" }, "EN", false);
    const l = useAddList.getState().list;
    expect(l).toHaveLength(2);
    expect(l[0].options?.map((c) => c.key)).toEqual(["OGN-007", "OGN-007A"]);
    expect(pendingCount()).toBe(1);
  });
  it("confirmItem_quita_pendiente_y_junta", () => {
    add("OGN-007A");
    addScanned({ kind: "ask", card: card("OGN-007"), options: [card("OGN-007"), card("OGN-007A")], why: "variant" }, "EN", false);
    confirmItem(0, card("OGN-007A"));
    const l = useAddList.getState().list;
    expect(l.map((i) => [i.card.key, i.qty, i.options])).toEqual([["OGN-007A", 2, undefined]]);
    expect(pendingCount()).toBe(0);
  });
  it("guardar_con_pendientes_se_niega", () => {
    addScanned({ kind: "ask", card: card("OGN-299"), options: [card("OGN-299"), card("OGN-299*")], why: "price" }, "EN", false);
    expect(saveAddList("main")).toEqual({ ok: false, pending: 1 });
    expect(useStore.getState().entries).toEqual({});
    expect(useAddList.getState().list).toHaveLength(1);
  });
  it("guardar_sin_pendientes", () => {
    add("OGN-001");
    const r = saveAddList("main");
    expect(r.ok).toBe(true);
    expect(useAddList.getState().list).toEqual([]);
    expect(Object.values(useStore.getState().entries)).toEqual([1]);
  });
});

describe("guardar solo las marcadas", () => {
  const ask = (k: string, alt: string) => addScanned({ kind: "ask", card: card(k), options: [card(k), card(alt)], why: "variant" }, "EN", false);
  it("solo_marcadas_se_guardan", () => {
    add("OGN-017"); add("OGN-007"); add("OGN-007"); add("OGN-001"); // lista: [001×1, 007×2, 017×1]
    const r = saveAddList("main", [0, 2]);
    expect(r).toEqual({ ok: true, text: expect.stringContaining("2 copias de 2 cartas") });
    expect(useAddList.getState().list.map((i) => [i.card.key, i.qty])).toEqual([["OGN-007", 2]]);
    expect(Object.keys(useStore.getState().entries).map((k) => k.split("|")[0]).sort()).toEqual(["OGN-001", "OGN-017"]);
  });
  it("solo_marcadas_con_pendiente_no_guarda", () => {
    add("OGN-001"); ask("OGN-007", "OGN-007A"); // lista: [007?, 001]
    expect(saveAddList("main", [0])).toEqual({ ok: false, pending: 1 });
    expect(useStore.getState().entries).toEqual({});
    expect(useAddList.getState().list).toHaveLength(2);
  });
  it("una_pendiente_sin_marcar_no_impide_guardar", () => {
    add("OGN-001"); ask("OGN-007", "OGN-007A"); // lista: [007?, 001]
    expect(saveAddList("main", [1]).ok).toBe(true);
    expect(useAddList.getState().list.map((i) => i.card.key)).toEqual(["OGN-007"]);
  });
  it("solo_marcadas_ignora_indices_que_no_existen", () => {
    add("OGN-017"); add("OGN-001");
    expect(saveAddList("main", [0, 9]).ok).toBe(true);
    expect(useAddList.getState().list.map((i) => i.card.key)).toEqual(["OGN-017"]);
  });
});

describe("la lista sobrevive al cierre", () => {
  it("guarda_y_restaura", async () => {
    add("OGN-001");
    addScanned({ kind: "ask", card: card("OGN-007"), options: [card("OGN-007"), card("OGN-007A")], why: "variant" }, "FR", true);
    await persistAddList();
    useAddList.setState({ list: [] });
    await restoreAddList(cat);
    const l = useAddList.getState().list;
    expect(l.map((i) => [i.card.key, i.lang, i.foil, i.qty, i.options?.map((c) => c.key)])).toEqual([
      ["OGN-007", "FR", true, 1, ["OGN-007", "OGN-007A"]],
      ["OGN-001", "EN", false, 1, undefined],
    ]);
  });
  it("restaurar_ignora_claves_desconocidas", async () => {
    await idbSet(ADD_LIST_KEY, [{ key: "XXX-001", lang: "EN", foil: false, qty: 1 }, { key: "OGN-017", lang: "EN", foil: false, qty: 3 }]);
    await restoreAddList(cat);
    expect(useAddList.getState().list.map((i) => [i.card.key, i.qty])).toEqual([["OGN-017", 3]]);
    expect(await idbGet(ADD_LIST_KEY)).toBeDefined();
  });
});
