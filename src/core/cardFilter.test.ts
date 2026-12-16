import { describe, expect, it } from "vitest";
import { countFilters, emptyFilter, filterOptions, matches, pruneFilter, sortItems, type CardFilter, type FilterItem } from "./cardFilter";
import type { Card } from "./types";

const card = (p: Partial<Card>): Card => ({ key: "VEN-001", set: "VEN", setNumber: 4, number: 1, variant: "normal", type: "unit", supertype: null, tags: [], champion: false, signature: false, token: false, rarity: "common", domains: ["fury"], energy: 2, might: 1, power: 0, artist: null, image: null, landscape: false, name: "A", nameZh: null, text: "", search: "", ...p });
const f = (p: Partial<CardFilter> = {}): CardFilter => ({ ...emptyFilter(), ...p });
const unit = card({}), champ = card({ key: "OGN-002", set: "OGN", champion: true, rarity: "rare", domains: ["mind"], energy: 8 });
const legend = card({ type: "legend", champion: true, energy: null }), token = card({ type: "unit", token: true, energy: null });

describe("filtros de cartas", () => {
  it("sin_filtros_pasa_todo_y_ordenar_no_cuenta_como_filtro", () => {
    expect(matches(f(), { card: unit })).toBe(true);
    expect(countFilters(f({ sort: "desc" }))).toBe(0);
    expect(countFilters(f({ domains: new Set(["fury"]), types: new Set(["unit", "spell"]), own: "owned" }))).toBe(3);
  });
  it("runa_energia_rareza_y_expansion", () => {
    expect(matches(f({ domains: new Set(["mind"]) }), { card: unit })).toBe(false);
    expect(matches(f({ costs: new Set(["7+"]) }), { card: champ })).toBe(true);
    expect(matches(f({ costs: new Set(["2"]) }), { card: legend })).toBe(false);
    expect(matches(f({ rarities: new Set(["rare"]) }), { card: unit })).toBe(false);
    expect(matches(f({ sets: new Set(["OGN"]) }), { card: champ })).toBe(true);
  });
  it("campeon_no_incluye_leyendas_y_las_fichas_van_aparte", () => {
    const c = f({ types: new Set(["champion"]) });
    expect([champ, legend, unit].map((x) => matches(c, { card: x }))).toEqual([true, false, false]);
    expect(matches(f({ types: new Set(["unit"]) }), { card: token })).toBe(false);
    expect(matches(f({ types: new Set(["token"]) }), { card: token })).toBe(true);
  });
  it("idioma_acabado_y_si_la_tengo", () => {
    const it1: FilterItem = { card: unit, lang: "EN", foil: true, owned: true };
    expect(matches(f({ langs: new Set(["ES"]) }), it1)).toBe(false);
    expect(matches(f({ foil: "normal" }), it1)).toBe(false);
    expect(matches(f({ own: "missing" }), it1)).toBe(false);
    expect(matches(f({ own: "owned", foil: "foil" }), it1)).toBe(true);
  });
  it("opciones_solo_las_que_hay_y_lo_que_no_esta_deja_de_filtrar", () => {
    const o = filterOptions([{ card: unit, lang: "EN", foil: false }, { card: champ, lang: "CN", foil: false }]);
    expect(o).toMatchObject({ types: ["unit", "champion"], rarities: ["common", "rare"], sets: ["VEN", "OGN"], langs: ["CN", "EN"], energy: true, foil: true, own: false });
    const p = pruneFilter(f({ sets: new Set(["SFD", "OGN"]), types: new Set(["spell"]), own: "owned" }), o);
    expect([...p.sets]).toEqual(["OGN"]);
    expect(p.types.size).toBe(0);
    expect(countFilters(p)).toBe(1);
  });
});

describe("ordenar", () => {
  const l = [{ n: "b", p: 1, q: 1 }, { n: "a", p: null, q: 9 }, { n: "c", p: 5, q: 1 }];
  const get = { name: (x: typeof l[0]) => x.n, price: (x: typeof l[0]) => x.p, qty: (x: typeof l[0]) => x.q };
  const by = (s: CardFilter["sort"]) => sortItems(l, s, get).map((x) => x.n).join("");
  it("sin_elegir_deja_el_orden_de_siempre", () => expect(by("")).toBe("bac"));
  it("precio_nombre_y_copias", () => { expect(by("desc")).toBe("cba"); expect(by("asc")).toBe("bca"); expect(by("name")).toBe("abc"); expect(by("qty")).toBe("abc"); });
});
