import { describe, expect, it } from "vitest";
import { tierOf } from "./sound";

describe("sonido según el precio", () => {
  it("menos_de_1_euro_es_el_primero", () => {
    expect(tierOf(0.01)).toBe(1);
    expect(tierOf(0.99)).toBe(1);
  });
  it("de_1_a_49_es_el_segundo", () => {
    expect(tierOf(1)).toBe(2);
    expect(tierOf(49.99)).toBe(2);
  });
  it("de_50_para_arriba_es_el_tercero", () => {
    expect(tierOf(50)).toBe(3);
    expect(tierOf(320)).toBe(3);
  });
  it("sin_precio_es_el_primero", () => {
    expect(tierOf(null)).toBe(1);
  });
});
