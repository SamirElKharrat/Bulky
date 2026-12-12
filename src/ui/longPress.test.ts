import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOLD_MS, createLongPress } from "./longPress";

const at = (clientX: number, clientY: number) => ({ clientX, clientY, button: 0 });
const click = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

describe("mantener pulsado", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("mantener_activa_y_el_clic_de_soltar_no_cuenta", () => {
    const hold = vi.fn(), lp = createLongPress<string>(hold), h = lp("OGN-001");
    h.onPointerDown(at(5, 5)); vi.advanceTimersByTime(HOLD_MS); h.onPointerUp();
    expect(hold).toHaveBeenCalledWith("OGN-001");
    const c = click(); h.onClickCapture(c);
    expect(c.stopPropagation).toHaveBeenCalled();
    const next = click(); h.onClickCapture(next); // el siguiente toque ya es normal
    expect(next.stopPropagation).not.toHaveBeenCalled();
  });
  it("un_toque_corto_no_activa", () => {
    const hold = vi.fn(), h = createLongPress<string>(hold)("A");
    h.onPointerDown(at(0, 0)); vi.advanceTimersByTime(HOLD_MS - 50); h.onPointerUp(); vi.advanceTimersByTime(500);
    expect(hold).not.toHaveBeenCalled();
    const c = click(); h.onClickCapture(c);
    expect(c.stopPropagation).not.toHaveBeenCalled();
  });
  it("al_desplazar_la_lista_no_activa", () => {
    const hold = vi.fn(), lp = createLongPress<string>(hold);
    lp("A").onPointerDown(at(0, 0)); lp("A").onPointerMove(at(0, 30)); vi.advanceTimersByTime(HOLD_MS);
    lp("A").onPointerDown(at(0, 0)); lp("A").onPointerCancel(); vi.advanceTimersByTime(HOLD_MS);
    expect(hold).not.toHaveBeenCalled();
  });
  it("si_el_movil_no_manda_clic_al_soltar_el_siguiente_toque_funciona", () => {
    const h = createLongPress<string>(vi.fn())("A");
    h.onPointerDown(at(0, 0)); vi.advanceTimersByTime(HOLD_MS); h.onPointerUp();
    h.onPointerDown(at(0, 0)); h.onPointerUp();
    const c = click(); h.onClickCapture(c);
    expect(c.stopPropagation).not.toHaveBeenCalled();
  });
});
