import { describe, expect, it } from "vitest";
import { EXPANSIONS } from "./sets";
import { arrangeSets, newestSet } from "./homeSets";
import type { SetMeta } from "./types";

const sp = (id: string, name: string, release?: string): SetMeta => ({ id, number: null, name, color: "", art: null, base: 4, release, kind: "special" });
const SP = [sp("KDA", "K/DA: Couture", "2026-11"), sp("W25", "Worlds Bundle 2025", "2025-12"), sp("GOR", "Gift of the Rift", "2026-12-04"), sp("XXX", "Sin fecha")];
const ids = (l: SetMeta[]) => l.map((s) => s.id);
const none = { pct: () => 0, value: () => 0 };

describe("expansiones en el móvil", () => {
  it("la_mas_nueva_es_la_ultima_numerada_que_ya_ha_salido", () => {
    expect(newestSet(EXPANSIONS, Date.parse("2026-12-13"))?.id).toBe("RAD");
    expect(newestSet(EXPANSIONS, Date.parse("2026-09-01"))?.id).toBe("VEN");
  });
  it("por_defecto_de_nueva_a_vieja_y_sin_fecha_al_final", () => {
    expect(ids(arrangeSets(SP, { q: "", sort: "new", ...none }))).toEqual(["GOR", "KDA", "W25", "XXX"]);
  });
  it("busca_por_nombre_o_codigo_sin_acentos_ni_mayusculas", () => {
    expect(ids(arrangeSets(SP, { q: "  wórlds ", sort: "new", ...none }))).toEqual(["W25"]);
    expect(ids(arrangeSets(SP, { q: "gor", sort: "new", ...none }))).toEqual(["GOR"]);
  });
  it("por_completas_y_por_valor_y_empatan_por_fecha", () => {
    const by = { pct: (s: SetMeta) => (s.id === "W25" ? 50 : 0), value: (s: SetMeta) => (s.id === "KDA" ? 9 : 0) };
    expect(ids(arrangeSets(SP, { q: "", sort: "pct", ...by }))).toEqual(["W25", "GOR", "KDA", "XXX"]);
    expect(ids(arrangeSets(SP, { q: "", sort: "value", ...by }))).toEqual(["KDA", "GOR", "W25", "XXX"]);
  });
});
