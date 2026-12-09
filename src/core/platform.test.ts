// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));

import { canAutoFocus, isAndroid, isTauri } from "./platform";
import { download } from "./exporters";

const asTauri = (ua: string) => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
};

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.restoreAllMocks();
  invoke.mockReset();
});

describe("plataforma", () => {
  it("en el navegador no es Tauri ni Android", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14)");
    expect(isTauri()).toBe(false);
    expect(isAndroid()).toBe(false);
  });

  it("la app de Windows no es Android", () => {
    asTauri("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    expect(isTauri()).toBe(true);
    expect(isAndroid()).toBe(false);
  });

  it("la app en un móvil Android es Android", () => {
    asTauri("Mozilla/5.0 (Linux; Android 14; wv)");
    expect(isAndroid()).toBe(true);
  });
});

describe("foco automático en cuadros de texto", () => {
  const pointer = (coarse: boolean) => { window.matchMedia = vi.fn((q: string) => ({ matches: coarse && q.includes("coarse") })) as unknown as typeof window.matchMedia; };
  it("en pantallas táctiles no se pone solo (no salta el teclado)", () => {
    pointer(true);
    expect(canAutoFocus()).toBe(false);
  });
  it("con ratón sí", () => {
    pointer(false);
    expect(canAutoFocus()).toBe(true);
  });
});

describe("descargar un archivo", () => {
  it("en la app abre «Guardar como» con el nombre y el contenido", async () => {
    asTauri("Mozilla/5.0 (Linux; Android 14; wv)");
    invoke.mockResolvedValue("a.csv");
    const where = await download("a.csv", "x", "text/csv");
    expect(invoke).toHaveBeenCalledWith("save_file", { name: "a.csv", content: "x" });
    expect(where).toBe("a.csv");
  });

  it("en el navegador descarga con un enlace y no llama a la app", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await download("a.txt", "x", "text/plain");
    expect(click).toHaveBeenCalledTimes(1);
    expect(invoke).not.toHaveBeenCalled();
  });
});
