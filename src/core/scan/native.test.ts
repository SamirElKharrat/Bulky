// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
class FakeChannel<T> { onmessage: (m: T) => void = () => undefined; }
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a), Channel: FakeChannel }));

import { scanner } from "./native";

beforeEach(() => invoke.mockReset());

describe("puente con la cámara de Android", () => {
  it("start_reenvia_las_lineas", async () => {
    invoke.mockResolvedValue(undefined);
    const got: string[][] = [];
    await scanner.start((l) => got.push(l));
    expect(invoke).toHaveBeenCalledWith("scanner_start", { onRead: expect.any(FakeChannel) });
    const ch = invoke.mock.calls[0][1].onRead as FakeChannel<{ lines: string[] }>;
    ch.onmessage({ lines: ["OGN • 001/298"] });
    expect(got).toEqual([["OGN • 001/298"]]);
  });
  it("start_reenvia_el_recuadro_de_la_carta", async () => {
    invoke.mockResolvedValue(undefined);
    const boxes: unknown[] = [];
    await scanner.start(() => undefined, (b) => boxes.push(b));
    const ch = invoke.mock.calls[0][1].onRead as FakeChannel<{ lines: string[]; box?: unknown }>;
    ch.onmessage({ lines: [], box: { x: 0.2, y: 0.3, w: 0.5, h: 0.4 } });
    ch.onmessage({ lines: ["x"] });
    expect(boxes).toEqual([{ x: 0.2, y: 0.3, w: 0.5, h: 0.4 }, null]);
  });
  it("start_reenvia_la_ilustracion", async () => {
    invoke.mockResolvedValue(undefined);
    const arts: unknown[] = [];
    await scanner.start(() => undefined, undefined, (a) => arts.push(a));
    const ch = invoke.mock.calls[0][1].onRead as FakeChannel<{ lines: string[]; art?: unknown }>;
    ch.onmessage({ lines: [], art: [{ key: "OGN-001", score: 0.9 }] });
    ch.onmessage({ lines: [] });
    expect(arts).toEqual([[{ key: "OGN-001", score: 0.9 }], null]);
  });
  it("stop_y_linterna", async () => {
    invoke.mockResolvedValue(undefined);
    await scanner.stop();
    await scanner.torch(true);
    expect(invoke.mock.calls).toEqual([["scanner_stop"], ["scanner_torch", { on: true }]]);
  });
  it("permiso", async () => {
    invoke.mockResolvedValue({ state: "blocked" });
    expect(await scanner.permission()).toBe("blocked");
    expect(invoke).toHaveBeenCalledWith("scanner_permission");
  });
});
