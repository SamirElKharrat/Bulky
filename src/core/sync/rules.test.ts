import { describe, expect, it } from "vitest";
import { decide, type LocalSyncInfo, type RemoteMeta } from "./rules";

const R = (rev: number, hash = "h2"): RemoteMeta => ({ id: "f", rev, hash, savedAt: "", deviceName: "PC" });
const L = (p: Partial<LocalSyncInfo>): LocalSyncInfo => ({ rev: 3, hash: "h1", dirty: false, empty: false, currentHash: "h1", ...p });

describe("decide", () => {
  it("sube si Drive no tiene nada", () => expect(decide(null, L({}))).toBe("upload"));
  it("adopta si Drive ya tiene lo mismo, aunque haya cambios y otra rev", () => expect(decide(R(5, "h1"), L({ rev: 3, dirty: true }))).toBe("adopt"));
  it("adopta con la misma rev y la misma huella", () => expect(decide(R(3), L({ hash: "h2", currentHash: "h2" }))).toBe("adopt"));
  it("no hace nada si la rev es la suya y no hay cambios", () => expect(decide(R(3, "h1"), L({ currentHash: "hz" }))).toBe("none"));
  it("sube si la rev es la suya y hay cambios", () => expect(decide(R(3, "h1"), L({ dirty: true, currentHash: "hx" }))).toBe("upload"));
  it("misma rev pero otra huella en Drive y sin cambios aquí: pide cargar", () => expect(decide(R(3, "h9"), L({}))).toBe("askLoad"));
  it("misma rev, otra huella en Drive y cambios aquí: conflicto", () => expect(decide(R(3, "h9"), L({ dirty: true, currentHash: "hx" }))).toBe("conflict"));
  it("pregunta si hay una rev nueva y no hay cambios", () => expect(decide(R(4), L({}))).toBe("askLoad"));
  it("carga sin preguntar si este aparato está vacío", () => expect(decide(R(4), L({ empty: true }))).toBe("loadSilently"));
  it("conflicto si hay rev nueva y cambios locales", () => expect(decide(R(4), L({ dirty: true, currentHash: "hx" }))).toBe("conflict"));
  it("una rev más baja cuenta como distinta", () => expect(decide(R(2), L({}))).toBe("askLoad"));
  it("primera vez con datos en los dos lados: conflicto", () => expect(decide(R(1), L({ rev: null, hash: null }))).toBe("conflict"));
  it("primera vez con este aparato vacío: carga", () => expect(decide(R(1), L({ rev: null, hash: null, empty: true }))).toBe("loadSilently"));
});
