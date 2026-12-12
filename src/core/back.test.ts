// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { backHandler } from "./back";

const setup = (goBack: () => boolean) => {
  const hint = vi.fn();
  const exit = vi.fn();
  let t = 0;
  const press = backHandler({ goBack, onExitHint: hint, exit, now: () => t });
  return { press, hint, exit, wait: (ms: number) => { t += ms; } };
};

beforeEach(() => { document.body.innerHTML = ""; });

describe("botón atrás de Android", () => {
  it("seleccionando cartas sale de la selección y no cambia de pantalla", () => {
    document.body.innerHTML = `<button class="selbar-x"></button>`;
    const close = vi.fn();
    document.querySelector(".selbar-x")!.addEventListener("click", close);
    const goBack = vi.fn(() => true);
    setup(goBack).press();
    expect(close).toHaveBeenCalledTimes(1);
    expect(goBack).not.toHaveBeenCalled();
  });
  it("con una ventana abierta la cierra y no cambia de pantalla", () => {
    document.body.innerHTML = `<div class="overlay"></div>`;
    const esc = vi.fn();
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") esc(); }, { once: true });
    const goBack = vi.fn(() => true);
    const { press, exit } = setup(goBack);
    press();
    expect(esc).toHaveBeenCalledTimes(1);
    expect(goBack).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  it("con una carta abierta también la cierra", () => {
    document.body.innerHTML = `<div class="mcard"></div>`;
    const esc = vi.fn();
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") esc(); }, { once: true });
    setup(() => true).press();
    expect(esc).toHaveBeenCalledTimes(1);
  });

  it("sin ventanas vuelve a la pantalla anterior", () => {
    const goBack = vi.fn(() => true);
    const { press, hint, exit } = setup(goBack);
    press();
    press();
    expect(goBack).toHaveBeenCalledTimes(2);
    expect(hint).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  it("en la primera pantalla la primera pulsación solo avisa", () => {
    const { press, hint, exit } = setup(() => false);
    press();
    expect(hint).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
  });

  it("dos pulsaciones seguidas en la primera pantalla salen de la app", () => {
    const { press, exit, wait } = setup(() => false);
    press();
    wait(800);
    press();
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("si pasan más de 2 segundos entre pulsaciones, vuelve a avisar en vez de salir", () => {
    const { press, hint, exit, wait } = setup(() => false);
    press();
    wait(2500);
    press();
    expect(exit).not.toHaveBeenCalled();
    expect(hint).toHaveBeenCalledTimes(2);
  });

  it("un menú que no escucha Escape se cierra como al tocar fuera", () => {
    const menu = document.createElement("div");
    menu.className = "menu";
    document.body.appendChild(menu);
    const outside = () => menu.remove();
    document.addEventListener("pointerdown", outside);
    const goBack = vi.fn(() => true);
    backHandler({ goBack, onExitHint: vi.fn(), exit: vi.fn() })();
    document.removeEventListener("pointerdown", outside);
    expect(document.querySelector(".menu")).toBeNull();
    expect(goBack).not.toHaveBeenCalled();
  });
});
