// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
class FakeChannel<T> { onmessage: (m: T) => void = () => undefined; }
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a), Channel: FakeChannel }));

import { ensureCardsPack, localImageMap, useCardsPack } from "./cardsPack";

const asAndroid = () => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14; wv)");
};

beforeEach(() => useCardsPack.setState({ state: "idle", done: 0, total: 0, error: null }));
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.restoreAllMocks();
  invoke.mockReset();
});

describe("fotos de las cartas en el móvil", () => {
  it("las rutas del paquete apuntan a la carpeta donde se descomprimió", () => {
    expect(localImageMap({ "OGN-001": "/cards/OGN-001.webp" }, "C:/d/cards-pack", (p) => "asset://" + p))
      .toEqual({ "OGN-001": "asset://C:/d/cards-pack/cards/OGN-001.webp" });
  });

  it("si ya están instaladas no se descarga nada más y queda lista", async () => {
    asAndroid();
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "cards_pack_status") return { installed: "abc", dir: "/d/cards-pack" };
      if (cmd === "cards_pack_install") return "abc";
      throw new Error("no esperado: " + cmd);
    });
    const changed = await ensureCardsPack();
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(["cards_pack_status", "cards_pack_install"]);
    expect(useCardsPack.getState().state).toBe("ready");
    expect(changed).toBe(false);
  });

  it("si se instalan unas nuevas avisa de que hay que recargar las fotos", async () => {
    asAndroid();
    invoke.mockImplementation(async (cmd: string) => (cmd === "cards_pack_status" ? { installed: null, dir: "/d" } : "nuevo"));
    expect(await ensureCardsPack()).toBe(true);
  });

  it("si falla queda en error y guarda el mensaje", async () => {
    asAndroid();
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "cards_pack_status") return { installed: null, dir: "/d" };
      throw new Error("Las fotos se han descargado mal; se volverá a intentar.");
    });
    await ensureCardsPack();
    expect(useCardsPack.getState()).toMatchObject({ state: "error", error: "Las fotos se han descargado mal; se volverá a intentar." });
  });

  it("sin internet y con fotos ya instaladas no avisa de nada (se usan las que hay)", async () => {
    asAndroid();
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "cards_pack_status") return { installed: "abc", dir: "/d" };
      throw new Error("No se pudo comprobar las fotos: sin conexión");
    });
    expect(await ensureCardsPack()).toBe(false);
    expect(useCardsPack.getState().state).toBe("ready");
  });

  it("en el PC y en la web no hace nada", async () => {
    expect(await ensureCardsPack()).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
    expect(useCardsPack.getState().state).toBe("idle");
  });
});
