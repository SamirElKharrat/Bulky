// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

type Ev = { event: "Started"; data: { contentLength?: number } } | { event: "Progress"; data: { chunkLength: number } } | { event: "Finished" };
const check = vi.fn();
const relaunch = vi.fn(async () => undefined);
vi.mock("@tauri-apps/plugin-updater", () => ({ check: () => check() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: () => relaunch() }));

import { canSelfUpdate, installUpdate } from "./selfUpdate";

const setUa = (ua: string, tauri: boolean) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  if (tauri) (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
};
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.restoreAllMocks();
  check.mockReset();
  relaunch.mockClear();
});

describe("actualizar el PC desde Ajustes", () => {
  it("descarga, instala con su progreso y reinicia la app", async () => {
    const downloadAndInstall = vi.fn(async (cb: (e: Ev) => void) => {
      cb({ event: "Started", data: { contentLength: 100 } });
      cb({ event: "Progress", data: { chunkLength: 40 } });
      cb({ event: "Progress", data: { chunkLength: 60 } });
      cb({ event: "Finished" });
    });
    check.mockResolvedValue({ version: "0.6.0", downloadAndInstall });
    const seen: [number, number][] = [];
    expect(await installUpdate((d, t) => seen.push([d, t]))).toBe("installed");
    expect(seen).toEqual([[40, 100], [100, 100]]);
    expect(relaunch).toHaveBeenCalledOnce();
  });

  it("si no hay nada nuevo no reinicia", async () => {
    check.mockResolvedValue(null);
    expect(await installUpdate(() => undefined)).toBe("none");
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("solo en la app de escritorio (no en Android ni en la web)", () => {
    setUa("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", true);
    expect(canSelfUpdate()).toBe(true);
    vi.restoreAllMocks();
    setUa("Mozilla/5.0 (Linux; Android 14; wv)", true);
    expect(canSelfUpdate()).toBe(false);
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    expect(canSelfUpdate()).toBe(false);
  });
});
