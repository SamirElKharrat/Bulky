import { describe, expect, it } from "vitest";
import { cardBox } from "./box";

// Pantalla de 400×800: un recuadro normalizado se pasa a píxeles
describe("recuadro de la carta", () => {
  it("pasa_a_pixeles", () => {
    expect(cardBox({ x: 0.1, y: 0.2, w: 0.5, h: 0.35 }, 400, 800)).toEqual({ left: 40, top: 160, width: 200, height: 280 });
  });
  it("descarta_lo_que_no_tiene_forma_de_carta", () => {
    expect(cardBox({ x: 0, y: 0, w: 0.9, h: 0.1 }, 400, 800)).toBeNull();
  });
  it("descarta_lo_muy_pequeno", () => {
    expect(cardBox({ x: 0.5, y: 0.5, w: 0.05, h: 0.04 }, 400, 800)).toBeNull();
  });
  it("sin_recuadro_nada", () => {
    expect(cardBox(undefined, 400, 800)).toBeNull();
  });
});
