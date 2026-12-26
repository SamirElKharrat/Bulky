import { afterEach, describe, expect, it } from "vitest";
import { fakeCard } from "../core/scan/testCatalog";
import type { Card } from "../core/types";
import { followPointer, looksFoil } from "./Foil";

const card = (rarity: string | null, p: Partial<Card> = {}) => ({ ...fakeCard("OGN-001", "X"), rarity, ...p }) as Card;

describe("qué cartas se ven foil", () => {
  it("de_rara_para_arriba_siempre", () => {
    for (const r of ["rare", "epic", "showcase", "promo"]) expect(looksFoil(card(r))).toBe(true);
  });
  it("comunes_e_infrecuentes_solo_con_una_copia_foil", () => {
    expect(looksFoil(card("common"))).toBe(false);
    expect(looksFoil(card("uncommon"))).toBe(false);
    expect(looksFoil(card("common"), 1)).toBe(true);
  });
  it("las_fichas_sin_rareza_no_y_las_ediciones_especiales_si", () => {
    expect(looksFoil(card(null))).toBe(false);
    expect(looksFoil(card(null, { variant: "special" }))).toBe(true);
  });
});

describe("el brillo sigue al ratón", () => {
  let stop = () => {};
  afterEach(() => { stop(); document.body.innerHTML = ""; });
  const move = (el: Element, x: number, y: number) => el.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: y }));
  it("se_enciende_en_la_carta_y_se_apaga_al_salir", () => {
    document.body.innerHTML = '<button id="a"><i class="foil"></i></button><button id="b"></button>';
    const a = document.getElementById("a")!, b = document.getElementById("b")!;
    a.querySelector(".foil")!.getBoundingClientRect = () => ({ left: 100, top: 0, width: 200, height: 100 }) as DOMRect;
    stop = followPointer();
    move(a, 150, 500);
    expect([a.style.getPropertyValue("--fx"), a.style.getPropertyValue("--fy"), a.style.getPropertyValue("--fo")]).toEqual(["25.0%", "100.0%", "1"]);
    move(b, 0, 0);
    expect(a.style.getPropertyValue("--fo")).toBe("");
    expect(b.style.getPropertyValue("--fo")).toBe("");
  });
});
