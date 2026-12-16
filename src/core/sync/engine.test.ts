import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COLLECTION, EMPTY_SYNC, useStore, type SyncState } from "../store";
import { t } from "../i18n";
import { memoryDrive } from "./drive";
import { markDirtyWatcher, resolvePrompt, restoreOld, setDriveApi, signedIn, startSync, syncNow, useSync } from "./engine";
import { applySyncData, syncHash, type SyncData, type SyncFile } from "./snapshot";

const main = [{ id: DEFAULT_COLLECTION, name: "Mi bulk", color: "#4558C9", createdAt: 0 }];
const data = (entries: Record<string, number>): SyncData => ({
  entries, collections: main, decks: [], saleLists: [], cardColl: {}, shareBase: "", priceProfile: "trend",
});
const file = async (rev: number, d: SyncData, savedAt = new Date().toISOString()): Promise<SyncFile> => ({
  app: "Bulky", sync: 1, rev, hash: await syncHash(d), savedAt, device: { id: "otro", name: "PC de casa" }, appVersion: "0.4.0", data: d,
});
const sync = () => useStore.getState().sync;
const setLocal = (entries: Record<string, number>, s: Partial<SyncState> = {}) =>
  useStore.setState({ entries, decks: [], saleLists: [], cardColl: {}, shareBase: "", collections: main, sync: { ...EMPTY_SYNC, email: "a@b.c", deviceName: "Portátil", ...s } });
const datos = (d: ReturnType<typeof memoryDrive>) => [...d.files.values()].find((f) => f.name === "bulky-datos.json");
const names = (d: ReturnType<typeof memoryDrive>) => [...d.files.values()].map((f) => f.name).sort();
const named = (d: ReturnType<typeof memoryDrive>, n: string) => [...d.files.values()].find((f) => f.name === n);

let drive: ReturnType<typeof memoryDrive>;
beforeEach(() => {
  drive = memoryDrive();
  setDriveApi(drive);
  useSync.setState({ status: "off", prompt: null, blocking: false, error: null });
  setLocal({});
});

describe("botón de la nube", () => {
  it("sincroniza sin tapar la pantalla", async () => {
    setLocal({ "OGN-001|EN|0|main": 2 });
    const seen: boolean[] = [];
    const off = useSync.subscribe((s) => seen.push(s.blocking));
    await syncNow("button");
    off();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(true);
    expect(useSync.getState().status).toBe("ok");
    expect(sync()).toMatchObject({ rev: 1, dirty: false });
  });
});

describe("primera vez", () => {
  it("Drive vacío: sube lo de este aparato como rev 1", async () => {
    setLocal({ "OGN-001|EN|0|main": 2 });
    await syncNow("open");
    expect(JSON.parse(datos(drive)!.content).rev).toBe(1);
    expect(sync()).toMatchObject({ rev: 1, dirty: false });
    expect(useSync.getState().blocking).toBe(false);
  });
  it("este aparato vacío: carga lo de Drive sin preguntar", async () => {
    await drive.write(null, await file(3, data({ "OGN-002|EN|0|main": 4 })));
    await syncNow("open");
    expect(useStore.getState().entries).toEqual({ "OGN-002|EN|0|main": 4 });
    expect(useSync.getState().prompt).toBeNull();
    expect(sync().rev).toBe(3);
  });
  it("datos en los dos lados: conflicto que tapa la app", async () => {
    await drive.write(null, await file(3, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 });
    await syncNow("open");
    const s = useSync.getState();
    expect(s.prompt).toMatchObject({ kind: "conflict", first: true });
    expect(s.blocking).toBe(true);
  });
});

describe("al abrir", () => {
  it("rev nueva sin cambios aquí: pide cargar, y cargar la aplica", async () => {
    await drive.write(null, await file(4, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: "viejo" });
    await syncNow("open");
    expect(useSync.getState().prompt?.kind).toBe("load");
    await resolvePrompt("remote");
    expect(useStore.getState().entries).toEqual({ "OGN-002|EN|0|main": 4 });
    expect(sync().rev).toBe(4);
    expect(useSync.getState().prompt).toBeNull();
    expect(useSync.getState().blocking).toBe(false);
  });
  it("conflicto y quedarme con lo mío: guarda la otra como anterior y sube rev 5", async () => {
    const theirs = await file(4, data({ "OGN-002|EN|0|main": 4 }));
    await drive.write(null, theirs);
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: "viejo", dirty: true });
    await syncNow("open");
    expect(useSync.getState().prompt?.kind).toBe("conflict");
    await resolvePrompt("local");
    expect(names(drive)).toEqual(["bulky-anterior-4.json", "bulky-datos.json"]);
    const old = [...drive.files.values()].find((f) => f.name === "bulky-anterior-4.json")!;
    expect(JSON.parse(old.content).data.entries).toEqual({ "OGN-002|EN|0|main": 4 });
    expect(old.props.replacedAt).toBeTruthy();
    const cur = JSON.parse(datos(drive)!.content);
    expect(cur.rev).toBe(5);
    expect(cur.data.entries).toEqual({ "OGN-001|EN|0|main": 1 });
    expect(sync()).toMatchObject({ rev: 5, dirty: false });
  });
  it("cambios aquí con la misma rev: sube rev+1", async () => {
    await drive.write(null, await file(3, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: datos(drive)!.props.hash, dirty: true });
    await syncNow("change");
    expect(JSON.parse(datos(drive)!.content).rev).toBe(4);
    expect(sync()).toMatchObject({ rev: 4, dirty: false });
  });
  it("los dos lados iguales: no pregunta y queda sin cambios pendientes", async () => {
    const d = data({ "OGN-001|EN|0|main": 1 });
    await drive.write(null, await file(7, d));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 2, dirty: true });
    await syncNow("open");
    expect(useSync.getState().prompt).toBeNull();
    expect(sync()).toMatchObject({ rev: 7, dirty: false });
  });
  it("empieza con cambios sin subir de la vez anterior: los sube", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: datos(drive)!.props.hash, dirty: true });
    await syncNow("open");
    expect(JSON.parse(datos(drive)!.content).data.entries).toEqual({ "OGN-001|EN|0|main": 1 });
  });
});

describe("casos peligrosos", () => {
  it("otro aparato sube justo antes que este: no pisa y pregunta", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: datos(drive)!.props.hash, dirty: true });
    const orig = drive.meta.bind(drive);
    let calls = 0;
    drive.meta = async () => {
      const m = await orig();
      if (calls++ === 0) await drive.write(m!.id, await file(4, data({ "OGN-009|EN|0|main": 9 })));
      return m;
    };
    await syncNow("change");
    expect(JSON.parse(datos(drive)!.content).data.entries).toEqual({ "OGN-009|EN|0|main": 9 });
    expect(useSync.getState().prompt?.kind).toBe("conflict");
  });
  it("elegir lo mío cuando ha llegado otra versión después del aviso: pregunta otra vez", async () => {
    await drive.write(null, await file(4, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: "viejo", dirty: true });
    await syncNow("open");
    const id = [...drive.files].find(([, f]) => f.name === "bulky-datos.json")![0];
    await drive.write(id, await file(5, data({ "OGN-005|EN|0|main": 5 }))); // otro aparato sube con el aviso abierto
    await resolvePrompt("local");
    expect(useSync.getState().prompt).toMatchObject({ kind: "conflict", remote: { rev: 5 } });
    expect(JSON.parse(datos(drive)!.content).data.entries).toEqual({ "OGN-005|EN|0|main": 5 });
  });
  it("conflicto y elegir Drive: lo de este aparato se guarda como versión anterior", async () => {
    await drive.write(null, await file(4, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 });
    await syncNow("open");
    expect(useSync.getState().prompt).toMatchObject({ kind: "conflict", first: true });
    await resolvePrompt("remote");
    expect(useStore.getState().entries).toEqual({ "OGN-002|EN|0|main": 4 });
    const mine = named(drive, "bulky-anterior-0-local.json");
    expect(mine).toBeTruthy();
    expect(JSON.parse(mine!.content).data.entries).toEqual({ "OGN-001|EN|0|main": 1 });
  });
  it("otro aparato sube mientras se guarda la anterior: no pisa y pregunta", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: datos(drive)!.props.hash, dirty: true });
    const orig = drive.copyToOld.bind(drive);
    let calls = 0;
    drive.copyToOld = async (id, rev) => {
      await orig(id, rev);
      if (calls++ === 0) await drive.write(id, await file(4, data({ "OGN-009|EN|0|main": 9 })));
    };
    await syncNow("change");
    expect(JSON.parse(datos(drive)!.content).data.entries).toEqual({ "OGN-009|EN|0|main": 9 });
    expect(useSync.getState().prompt?.kind).toBe("conflict");
  });
  it("un cambio aquí mientras se carga de Drive: pregunta en vez de pisarlo", async () => {
    await drive.write(null, await file(3, data({ "OGN-002|EN|0|main": 4 })));
    const orig = drive.read.bind(drive);
    let calls = 0;
    drive.read = async (id) => {
      if (calls++ === 0) { useStore.setState({ entries: { "OGN-001|EN|0|main": 1 } }); useStore.getState().setSync({ dirty: true }); }
      return orig(id);
    };
    await syncNow("focus");
    expect(useStore.getState().entries).toEqual({ "OGN-001|EN|0|main": 1 });
    expect(useSync.getState().prompt?.kind).toBe("conflict");
  });
  it("en el conflicto, la fecha de este aparato es la de su último cambio", async () => {
    await drive.write(null, await file(4, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: "viejo", dirty: true, lastSyncAt: 500, changedAt: 1000 } as Partial<SyncState>);
    await syncNow("open");
    const p = useSync.getState().prompt;
    expect(p?.kind === "conflict" && p.local.savedAt).toBe(1000);
  });
  it("volver a entrar con la misma cuenta sigue donde estaba", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: datos(drive)!.props.hash, dirty: true });
    await signedIn("a@b.c");
    expect(useSync.getState().prompt).toBeNull();
    expect(sync()).toMatchObject({ rev: 4, dirty: false });
  });
  it("sin conexión: no bloquea, guarda el error y sigue con cambios pendientes", async () => {
    setDriveApi(memoryDrive({ failWith: "network: sin conexión" }));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, dirty: true });
    await syncNow("open");
    expect(useSync.getState()).toMatchObject({ status: "pending", blocking: false });
    expect(sync().dirty).toBe(true);
    expect(sync().lastError).toBeTruthy();
  });
  it("permiso retirado: pide volver a entrar sin tocar los datos", async () => {
    setDriveApi(memoryDrive({ failWith: "auth:invalid_grant" }));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3 });
    await syncNow("open");
    expect(useSync.getState().status).toBe("auth");
    expect(useStore.getState().entries).toEqual({ "OGN-001|EN|0|main": 1 });
  });
  it("archivo de una versión más nueva de Bulky: no se carga", async () => {
    const f = { ...(await file(4, data({ "OGN-002|EN|0|main": 4 }))), sync: 2 } as unknown as SyncFile;
    await drive.write(null, f);
    await syncNow("open");
    expect(useSync.getState()).toMatchObject({ status: "error", error: t("Este archivo lo guardó una versión más nueva de Bulky. Actualiza Bulky.") });
    expect(useStore.getState().entries).toEqual({});
  });
  it("archivo roto: no se carga", async () => {
    const m = await drive.write(null, await file(4, data({ "OGN-002|EN|0|main": 4 })));
    drive.files.get(m.id)!.content = "{";
    await syncNow("open");
    expect(useSync.getState()).toMatchObject({ status: "error", error: t("El archivo de Drive no se puede leer.") });
    expect(useStore.getState().entries).toEqual({});
  });
});

describe("versiones anteriores", () => {
  it("borra las de más de 7 días y deja las recientes", async () => {
    const day = 86400000;
    const ago = (n: number) => new Date(Date.now() - n * day).toISOString();
    await drive.write(null, await file(5, data({})));
    for (const [rev, n] of [[2, 10], [3, 8], [4, 1]] as const) drive.files.set(`old${rev}`, { name: `bulky-anterior-${rev}.json`, content: "{}", props: { rev: String(rev), savedAt: ago(n), deviceName: "PC", hash: "h" } });
    setLocal({}, { rev: 5 });
    useStore.getState().setSync({ hash: datos(drive)!.props.hash });
    await syncNow("manual");
    expect(names(drive)).toEqual(["bulky-anterior-4.json", "bulky-datos.json"]);
  });
  it("una versión sustituida hace poco se queda aunque se guardara hace más de 7 días", async () => {
    const ago = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
    await drive.write(null, await file(5, data({})));
    drive.files.set("old2", { name: "bulky-anterior-2.json", content: "{}", props: { rev: "2", savedAt: ago(10), replacedAt: ago(1), deviceName: "PC", hash: "h" } });
    drive.files.set("old4", { name: "bulky-anterior-4.json", content: "{}", props: { rev: "4", savedAt: ago(1), deviceName: "PC", hash: "h" } });
    setLocal({}, { rev: 5, hash: datos(drive)!.props.hash });
    await syncNow("manual");
    expect(names(drive)).toEqual(["bulky-anterior-2.json", "bulky-anterior-4.json", "bulky-datos.json"]);
  });
  it("si todas son viejas, se queda la más nueva", async () => {
    const ago = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
    await drive.write(null, await file(5, data({})));
    for (const [rev, n] of [[2, 10], [3, 9]] as const) drive.files.set(`old${rev}`, { name: `bulky-anterior-${rev}.json`, content: "{}", props: { rev: String(rev), savedAt: ago(n), deviceName: "PC", hash: "h" } });
    setLocal({}, { rev: 5, hash: datos(drive)!.props.hash });
    await syncNow("manual");
    expect(names(drive)).toEqual(["bulky-anterior-3.json", "bulky-datos.json"]);
  });
  it("recuperar una versión anterior la deja como actual", async () => {
    const v2 = await file(2, data({ "OGN-020|EN|0|main": 2 }));
    const m = await drive.write(null, await file(4, data({ "OGN-040|EN|0|main": 4 })));
    drive.files.set("old2", { name: "bulky-anterior-2.json", content: JSON.stringify(v2), props: { rev: "2", savedAt: v2.savedAt, deviceName: "PC", hash: v2.hash } });
    setLocal({ "OGN-040|EN|0|main": 4 }, { rev: 4, hash: datos(drive)!.props.hash });
    await restoreOld("old2");
    expect(useStore.getState().entries).toEqual({ "OGN-020|EN|0|main": 2 });
    const cur = JSON.parse(drive.files.get(m.id)!.content);
    expect(cur.rev).toBe(5);
    expect(cur.data.entries).toEqual({ "OGN-020|EN|0|main": 2 });
    expect(names(drive)).toContain("bulky-anterior-4.json");
    expect(sync().rev).toBe(5);
  });
});

describe("recuperar con cambios", () => {
  const prep = async () => {
    const v2 = await file(2, data({ "OGN-020|EN|0|main": 2 }));
    await drive.write(null, await file(4, data({ "OGN-040|EN|0|main": 4 })));
    drive.files.set("old2", { name: "bulky-anterior-2.json", content: JSON.stringify(v2), props: { rev: "2", savedAt: v2.savedAt, deviceName: "PC", hash: v2.hash } });
  };
  it("sin conexión al subir: queda como cambio pendiente", async () => {
    await prep();
    setLocal({ "OGN-040|EN|0|main": 4 }, { rev: 4, hash: datos(drive)!.props.hash });
    drive.write = async () => { throw new Error("network: sin conexión"); };
    await restoreOld("old2");
    expect(useStore.getState().entries).toEqual({ "OGN-020|EN|0|main": 2 });
    expect(sync().dirty).toBe(true);
  });
  it("con cambios sin subir: los guarda como versión anterior antes", async () => {
    await prep();
    setLocal({ "OGN-041|EN|0|main": 1 }, { rev: 4, hash: datos(drive)!.props.hash, dirty: true });
    await restoreOld("old2");
    const mine = named(drive, "bulky-anterior-4-local.json");
    expect(mine).toBeTruthy();
    expect(JSON.parse(mine!.content).data.entries).toEqual({ "OGN-041|EN|0|main": 1 });
  });
  it("a la vez que una subida: van una detrás de otra", async () => {
    await prep();
    setLocal({ "OGN-041|EN|0|main": 1 }, { rev: 4, hash: datos(drive)!.props.hash, dirty: true });
    const orig = drive.meta.bind(drive);
    drive.meta = async () => { const m = await orig(); await new Promise((r) => setTimeout(r, 5)); return m; };
    await Promise.all([syncNow("change"), restoreOld("old2")]);
    const cur = JSON.parse(datos(drive)!.content);
    expect(cur.rev).toBe(6);
    expect(cur.data.entries).toEqual({ "OGN-020|EN|0|main": 2 });
  });
});

describe("pantalla de carga", () => {
  const seen: Array<{ status: string; blocking: boolean; prompt: boolean }> = [];
  const look = () => { const u = useSync.getState(); seen.push({ status: u.status, blocking: u.blocking, prompt: !!u.prompt }); };
  beforeEach(() => { seen.length = 0; });
  it("sincronizar a mano tapa la app mientras dura", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, hash: datos(drive)!.props.hash, dirty: true });
    const orig = drive.write.bind(drive);
    drive.write = async (id, f) => { look(); return orig(id, f); };
    await syncNow("manual");
    expect(seen[0]).toMatchObject({ status: "uploading", blocking: true });
    expect(useSync.getState().blocking).toBe(false);
  });
  it("al cargar de Drive dice que está cargando", async () => {
    await drive.write(null, await file(3, data({ "OGN-002|EN|0|main": 4 })));
    const orig = drive.read.bind(drive);
    drive.read = async (id) => { look(); return orig(id); };
    await syncNow("open");
    expect(seen[0]).toMatchObject({ status: "downloading", blocking: true });
  });
  it("al elegir en el aviso, se quita la pregunta y se ve la carga", async () => {
    await drive.write(null, await file(4, data({ "OGN-002|EN|0|main": 4 })));
    setLocal({ "OGN-001|EN|0|main": 1 });
    await syncNow("open");
    const orig = drive.read.bind(drive);
    drive.read = async (id) => { look(); return orig(id); };
    await resolvePrompt("remote");
    expect(seen[0]).toEqual({ status: "downloading", blocking: true, prompt: false });
    expect(useSync.getState()).toMatchObject({ blocking: false, prompt: null, status: "ok" });
  });
  it("recuperar una versión tapa la app mientras sube", async () => {
    const v2 = await file(2, data({ "OGN-020|EN|0|main": 2 }));
    await drive.write(null, await file(4, data({ "OGN-040|EN|0|main": 4 })));
    drive.files.set("old2", { name: "bulky-anterior-2.json", content: JSON.stringify(v2), props: { rev: "2", savedAt: v2.savedAt, deviceName: "PC", hash: v2.hash } });
    setLocal({ "OGN-040|EN|0|main": 4 }, { rev: 4, hash: datos(drive)!.props.hash });
    const orig = drive.write.bind(drive);
    drive.write = async (id, f) => { look(); return orig(id, f); };
    await restoreOld("old2");
    expect(seen[0]).toMatchObject({ blocking: true });
    expect(useSync.getState().blocking).toBe(false);
  });
});

describe("cambios pendientes", () => {
  it("cambiar un mazo marca cambios; cargar de Drive o cambiar el tema no", () => {
    const stop = markDirtyWatcher();
    useStore.getState().setSync({ dirty: false });
    useStore.getState().setTheme("dark");
    expect(sync().dirty).toBe(false);
    applySyncData(data({ "OGN-001|EN|0|main": 1 }));
    expect(sync().dirty).toBe(false);
    useStore.setState({ decks: [{ id: "d", name: "M", zones: { legend: {}, champion: {}, battlefields: {}, main: {}, runes: {}, side: {} }, updatedAt: 1 }] });
    expect(sync().dirty).toBe(true);
    stop();
  });
});

describe("al salir y volver a la app (móvil)", () => {
  let stop: (() => void) | undefined;
  const visibility = (v: "hidden" | "visible") => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
    document.dispatchEvent(new Event("visibilitychange"));
  };
  // Espera a que termine la sincronización en curso (al empezar el estado aún es "off")
  const idle = () => vi.waitFor(() => expect(["off", "checking", "uploading", "downloading"]).not.toContain(useSync.getState().status));
  afterEach(() => { stop?.(); stop = undefined; vi.useRealTimers(); });

  it("al pasar a segundo plano con cambios, los sube", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({}, { rev: 3, hash: datos(drive)!.props.hash });
    stop = startSync();
    await idle();
    useStore.setState({ entries: { "OGN-001|EN|0|main": 1 }, sync: { ...sync(), dirty: true } });
    visibility("hidden");
    await vi.waitFor(() => expect(JSON.parse(datos(drive)!.content).rev).toBe(4));
    expect(sync().dirty).toBe(false);
  });

  it("si se corta al pasar a segundo plano, no se pierde nada", async () => {
    setDriveApi(memoryDrive({ failWith: "network: x" }));
    setLocal({ "OGN-001|EN|0|main": 1 }, { rev: 3, dirty: true });
    stop = startSync();
    await idle();
    visibility("hidden");
    await idle();
    expect(sync().dirty).toBe(true);
    expect(useStore.getState().entries).toEqual({ "OGN-001|EN|0|main": 1 });
  });

  it("al volver la conexión con cambios sin subir, los sube solo", async () => {
    await drive.write(null, await file(3, data({})));
    setLocal({}, { rev: 3, hash: datos(drive)!.props.hash });
    stop = startSync();
    await idle();
    useStore.setState({ entries: { "OGN-001|EN|0|main": 1 }, sync: { ...sync(), dirty: true } });
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(JSON.parse(datos(drive)!.content).rev).toBe(4));
    expect(sync().dirty).toBe(false);
  });

  it("al volver a la app, comprueba Drive", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stop = startSync();
    await idle();
    const meta = vi.spyOn(drive, "meta");
    vi.setSystemTime(Date.now() + 31000);
    visibility("visible");
    await vi.waitFor(() => expect(meta).toHaveBeenCalled());
  });
});
