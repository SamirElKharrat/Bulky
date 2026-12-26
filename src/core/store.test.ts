import { set } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_COLLECTION, EMPTY_SYNC, foilByCard, useStore } from "./store";

const g = () => useStore.getState();
const K = "OGN-001|EN|0|main";
const colls = [{ id: DEFAULT_COLLECTION, name: "Mi bulk", color: "#4558C9", createdAt: 0 }, { id: "b", name: "Raras", color: "#f00", createdAt: 1 }];
const list = () => ({ id: "v", name: "Feria", round: 0, items: [], createdAt: 0, updatedAt: 0 });
beforeEach(() => { useStore.setState({ entries: { [K]: 4 }, collections: colls, saleLists: [], cardColl: {}, lastBatch: null, ops: [] }); });

describe("deshacer", () => {
  it("quita_solo_lo_que_se_acaba_de_anadir", () => {
    g().addMany([{ key: K, qty: 2 }]);
    g().undoLastBatch();
    expect(g().entries[K]).toBe(4);
  });
  it("tras_un_cambio_a_mano_en_esa_carta_ya_no_borra_nada", () => {
    g().addMany([{ key: K, qty: 2 }]);
    g().setQty(K, 1);
    expect(g().lastBatch).toBeNull();
    g().undoLastBatch();
    expect(g().entries[K]).toBe(1);
  });
  it("cambiar_otra_carta_no_impide_deshacer", () => {
    g().deleteEntries([K]);
    g().setQty("OGN-002|EN|0|main", 1);
    g().undoLastBatch();
    expect(g().entries).toEqual({ [K]: 4, "OGN-002|EN|0|main": 1 });
  });
  it("poner_en_venta_copias_del_lote_tampoco_deja_deshacer", () => {
    g().saveSaleList(list());
    g().addToSale("v", [{ entry: K, qty: 1 }]);
    g().addMany([{ key: K, qty: 2 }]);
    g().setSaleQty("v", g().saleLists[0].items[0].id, 6);
    expect(g().lastBatch).toBeNull();
  });
});

describe("cartas en venta de una colección borrada", () => {
  const sell = () => { g().saveSaleList(list()); g().addToSale("v", [{ entry: K, qty: 4 }]); };
  it("vuelven_a_la_coleccion_que_la_sustituye", () => {
    sell();
    g().deleteCollection(DEFAULT_COLLECTION, "b");
    expect(g().saleLists[0].items[0].fromColl).toBe("b");
    g().deleteSaleList("v");
    expect(g().entries).toEqual({ "OGN-001|EN|0|b": 4 });
  });
  it("si_la_lista_apunta_a_una_que_no_existe_van_a_una_que_si", () => {
    sell();
    useStore.setState({ collections: [colls[1]] });
    g().removeFromSale("v", g().saleLists[0].items[0].id, "return");
    expect(g().entries).toEqual({ "OGN-001|EN|0|b": 4 });
  });
  it("importar_tampoco_deja_cartas_sin_coleccion", () => {
    useStore.setState({ collections: [colls[1]], entries: {} });
    g().importEntries({ [K]: 2 }, "merge");
    expect(g().entries).toEqual({ "OGN-001|EN|0|b": 2 });
  });
});

it("al_actualizar_recupera_las_cartas_que_estaban_sin_coleccion", async () => {
  await set("bulksort-v1", JSON.stringify({ version: 5, state: {
    entries: { [K]: 3, "OGN-001|EN|0|b": 1 }, collections: [colls[1]], ops: [], deviceId: "d", sync: { ...EMPTY_SYNC, email: "a@b.c" },
  } }));
  await useStore.persist.rehydrate();
  expect(g().entries).toEqual({ "OGN-001|EN|0|b": 4 });
  expect(g().sync.dirty).toBe(true);
  expect(g().ops).toHaveLength(1);
});

it("cuenta_las_copias_foil_de_cada_carta", () => {
  expect([...foilByCard({ [K]: 4, "OGN-001|EN|1|main": 1, "OGN-001|FR|1|b": 2 })]).toEqual([["OGN-001", 3]]);
});
