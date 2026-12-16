import { isAndroid, isTauri } from "../platform";
import { create } from "zustand";
import { useStore } from "../store";
import { useProfileStore } from "../prices";
import { APP_VERSION } from "../updates";
import { t } from "../i18n";
import { decide, type RemoteMeta } from "./rules";
import { applySyncData, isApplyingRemote, isEmptyLocal, makeSyncData, stableStringify, summarize, syncHash, SYNC_FORMAT, type SyncData, type SyncFile } from "./snapshot";
import { tauriDrive, type DriveApi } from "./drive";

/**
 * Motor de la sincronización con Google Drive (opción A del diseño: copia completa, gana la más nueva,
 * y se pregunta antes de pisar cambios). Ver docs/superpowers/specs/2026-12-08-sincronizar-google-drive-design.md
 */

export type SyncStatus = "off" | "checking" | "ok" | "uploading" | "downloading" | "pending" | "error" | "auth";
type Summary = ReturnType<typeof summarize>;
export type SyncPrompt =
  | { kind: "load"; remote: RemoteMeta }
  | { kind: "conflict"; first: boolean; local: Summary & { savedAt: number }; remote: Summary & RemoteMeta };

interface SyncUi { status: SyncStatus; prompt: SyncPrompt | null; blocking: boolean; error: string | null }
export const useSync = create<SyncUi>(() => ({ status: "off", prompt: null, blocking: false, error: null }));

const KEEP_DAYS = 7;
const OPEN_WAIT_MS = 8000;

let api: DriveApi | null = null;
/** Para las pruebas: usar otro Drive (en memoria). */
export function setDriveApi(a: DriveApi | null) { api = a; }
export function getDriveApi(): DriveApi | null { return api ?? (isTauri() ? tauriDrive : null); }

/** Error con un mensaje ya pensado para el usuario. */
class SyncError extends Error {}
/** Otro aparato ha subido mientras este iba a escribir: hay que decidir otra vez. */
class Raced extends Error { constructor() { super(t("Drive está cambiando ahora mismo; se intentará de nuevo.")); } }

const sync = () => useStore.getState().sync;
const setSync = (p: Parameters<ReturnType<typeof useStore.getState>["setSync"]>[0]) => useStore.getState().setSync(p);
const ui = (p: Partial<SyncUi>) => useSync.setState(p);

async function readFile(a: DriveApi, id: string): Promise<SyncFile> {
  let f: SyncFile;
  try { f = JSON.parse(await a.read(id)); } catch (e) {
    if (e instanceof SyntaxError) throw new SyncError(t("El archivo de Drive no se puede leer."));
    throw e;
  }
  if (!f || f.app !== "Bulky" || typeof f.sync !== "number" || !f.data) throw new SyncError(t("El archivo de Drive no se puede leer."));
  if (f.sync > SYNC_FORMAT) throw new SyncError(t("Este archivo lo guardó una versión más nueva de Bulky. Actualiza Bulky."));
  return f;
}

function apply(f: SyncFile, rev: number, hash: string) {
  applySyncData(f.data);
  setSync({ rev, hash, dirty: false, lastSyncAt: Date.now(), lastError: null });
}

/** Los datos de este aparato como archivo de Drive. */
function fileOf(data: SyncData, hash: string, rev: number): SyncFile {
  const s = useStore.getState();
  return {
    app: "Bulky", sync: SYNC_FORMAT, rev, hash, savedAt: new Date().toISOString(),
    device: { id: s.deviceId, name: s.sync.deviceName || "PC" }, appVersion: APP_VERSION, data,
  };
}

/** Guarda lo de este aparato como versión anterior antes de pisarlo (si tiene algo que no esté en Drive). */
async function saveLocalAsOld(a: DriveApi) {
  const data = makeSyncData();
  await a.saveOld(fileOf(data, await syncHash(data), sync().rev ?? 0));
}

const changedSince = async (hash: string) => sync().dirty || (await syncHash(makeSyncData())) !== hash;

/** Sube los datos de este aparato como versión nueva; la que había pasa a ser anterior. */
async function upload(a: DriveApi, remote: RemoteMeta | null, data: SyncData, hash: string) {
  ui({ status: "uploading" });
  if (remote) await a.copyToOld(remote.id, remote.rev);
  // Justo antes de escribir se vuelve a mirar: si otro aparato acaba de subir, no se pisa
  const again = await a.meta();
  if (again?.rev !== remote?.rev || again?.hash !== remote?.hash) throw new Raced();
  const rev = (remote?.rev ?? 0) + 1;
  await a.write(remote?.id ?? null, fileOf(data, hash, rev));
  // Si se cambió algo mientras subía, sigue habiendo cambios pendientes
  const still = (await syncHash(makeSyncData())) !== hash;
  setSync({ rev, hash, dirty: still, lastSyncAt: Date.now(), lastError: null });
}

async function step(a: DriveApi, depth = 0): Promise<void> {
  const remote = await a.meta();
  const data = makeSyncData();
  const currentHash = await syncHash(data);
  const s = sync();
  const d = decide(remote, { rev: s.rev, hash: s.hash, dirty: s.dirty, empty: isEmptyLocal(data), currentHash });
  // Algo cambió mientras se hablaba con Drive: se decide otra vez con lo de ahora
  const again = (e: Error = new Raced()) => { if (depth < 3) return step(a, depth + 1); throw e; };
  switch (d) {
    case "none": return;
    case "adopt": setSync({ rev: remote!.rev, hash: remote!.hash, dirty: false, lastSyncAt: Date.now(), lastError: null }); return;
    case "upload":
      try { await upload(a, remote, data, currentHash); } catch (e) { if (e instanceof Raced) return again(e); throw e; }
      return;
    case "loadSilently": {
      ui({ status: "downloading" });
      const f = await readFile(a, remote!.id);
      if (await changedSince(currentHash)) return again(); // no se pisa lo que se acaba de hacer aquí
      apply(f, remote!.rev, remote!.hash);
      return;
    }
    case "askLoad": {
      await readFile(a, remote!.id); // comprueba que se puede cargar antes de ofrecerlo
      if (await changedSince(currentHash)) return again();
      ui({ prompt: { kind: "load", remote: remote! }, blocking: true });
      return;
    }
    case "conflict": {
      const f = await readFile(a, remote!.id);
      const now = sync();
      ui({
        prompt: {
          kind: "conflict", first: s.rev === null,
          local: { ...summarize(makeSyncData()), savedAt: now.changedAt ?? now.lastSyncAt ?? Date.now() },
          remote: { ...summarize(f.data), ...remote! },
        },
        blocking: true,
      });
    }
  }
}

/** Borra las versiones que dejaron de ser la actual hace más de 7 días; la más reciente se queda siempre. */
async function prune(a: DriveApi) {
  const olds = (await a.listOld()).sort((x, y) => y.rev - x.rev);
  const limit = Date.now() - KEEP_DAYS * 86400000;
  for (const o of olds.slice(1)) if (Date.parse(o.replacedAt) < limit) await a.remove(o.id);
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  let status: SyncStatus;
  let error: string;
  if (msg.startsWith("auth:")) { status = "auth"; error = t("Vuelve a entrar con Google."); }
  else if (e instanceof SyncError) { status = "error"; error = msg; }
  else { status = sync().dirty ? "pending" : "error"; error = t("No se pudo sincronizar: {err}", { err: msg.replace(/^network:\s*/, "") }); }
  setSync({ lastError: error });
  ui({ status, error, blocking: false });
}

async function runOnce(reason: "open" | "focus" | "change" | "manual" | "button" | "close") {
  const a = getDriveApi();
  if (!sync().email || !a) { ui({ status: "off", blocking: false }); return; }
  if (useSync.getState().prompt) return; // hay una pregunta abierta: primero se contesta
  // Al abrir y al pedirlo desde Ajustes se tapa la app con la pantalla de carga; en segundo plano y con el botón de la nube («button») solo se mueve la nube
  const cover = reason === "open" || reason === "manual";
  ui({ status: "checking", error: null, blocking: cover });
  // Con red lenta no se tapa la app más de 8 s; si luego hay cambios, sale la pregunta igualmente
  const timer = cover ? setTimeout(() => { if (!useSync.getState().prompt) ui({ blocking: false }); }, OPEN_WAIT_MS) : null;
  try {
    await step(a);
    await prune(a);
    if (!useSync.getState().prompt) ui({ status: sync().dirty ? "pending" : "ok", blocking: false, error: null });
  } catch (e) {
    fail(e);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Todo lo que lee y escribe en Drive va de uno en uno, para no calcular dos veces la misma rev. */
let lock: Promise<unknown> = Promise.resolve();
function exclusive<T>(f: () => Promise<T>): Promise<T> {
  const r = lock.then(f);
  lock = r.catch(() => undefined);
  return r;
}

let running: Promise<void> | null = null;
let queued: Parameters<typeof runOnce>[0] | null = null;
/** Comprueba Drive y sube, carga o pregunta. Si ya está en marcha, se repite una vez al terminar. */
export function syncNow(reason: Parameters<typeof runOnce>[0]): Promise<void> {
  if (running) { queued = reason; return running; }
  running = exclusive(async () => {
    let r: typeof reason | null = reason;
    while (r) { queued = null; await runOnce(r); r = queued; }
  }).finally(() => { running = null; });
  return running;
}

/** Tras entrar con Google. Con la misma cuenta de antes (p. ej. tras caducar el permiso) se sigue donde estaba. */
export async function signedIn(email: string) {
  setSync(sync().email === email ? { email, lastError: null } : { email, rev: null, hash: null, lastError: null });
  await syncNow("manual");
}

/** Respuesta a la ventana de cambios: "remote" carga lo de Drive, "local" se queda con lo de aquí. */
export function resolvePrompt(choice: "remote" | "local") {
  return exclusive(async () => {
    const p = useSync.getState().prompt;
    const a = getDriveApi();
    if (!p || !a) return;
    // Se quita la pregunta y se enseña la pantalla de carga mientras se hace
    ui({ prompt: null, blocking: true, status: choice === "remote" ? "downloading" : "uploading" });
    try {
      if (choice === "remote" && p.kind === "load" && sync().dirty) {
        // Se cambió algo aquí antes de que saliera el aviso: ahora es un conflicto, se pregunta de nuevo
        ui({ prompt: null });
        await step(a);
        if (useSync.getState().prompt) return;
      } else if (choice === "remote") {
        const f = await readFile(a, p.remote.id);
        // Lo de este aparato no se pierde: queda como versión anterior 7 días
        if (p.kind === "conflict") await saveLocalAsOld(a);
        apply(f, p.remote.rev, p.remote.hash);
      } else {
        const now = await a.meta();
        if (now?.rev !== p.remote.rev || now?.hash !== p.remote.hash) {
          // Otro aparato subió con el aviso abierto: se enseña esa versión antes de pisarla
          ui({ prompt: null });
          await step(a);
          if (useSync.getState().prompt) return;
        } else {
          const data = makeSyncData();
          await upload(a, now, data, await syncHash(data));
        }
      }
      ui({ prompt: null, blocking: false, status: sync().dirty ? "pending" : "ok", error: null });
      await prune(a);
    } catch (e) {
      ui({ prompt: null });
      fail(e);
    }
  });
}

/** Recupera una versión anterior: pasa a ser la actual en Drive y en este aparato. */
export function restoreOld(id: string) {
  return exclusive(async () => {
    const a = getDriveApi();
    if (!a) return;
    ui({ blocking: true, status: "downloading", error: null });
    try {
      const f = await readFile(a, id);
      const remote = await a.meta();
      if (sync().dirty) await saveLocalAsOld(a);
      applySyncData(f.data);
      // Si no se puede subir ahora, se queda como cambio pendiente y se sube luego
      setSync({ dirty: true, changedAt: Date.now() });
      const data = makeSyncData();
      await upload(a, remote, data, await syncHash(data));
      ui({ status: "ok", error: null, blocking: false });
    } catch (e) {
      fail(e);
    }
  });
}

let onChange: (() => void) | null = null;
const syncedCollections = (cs: ReturnType<typeof useStore.getState>["collections"]) => stableStringify(cs.map(({ image: _i, ...c }) => c));

/** Marca "cambios sin subir" cuando cambia algo que se sincroniza (no al cargar de Drive ni al arrancar). */
export function markDirtyWatcher(): () => void {
  const mark = () => {
    if (isApplyingRemote() || !useStore.persist.hasHydrated()) return;
    setSync({ dirty: true, changedAt: Date.now() });
    onChange?.();
  };
  const un1 = useStore.subscribe((s, p) => {
    if (s.entries !== p.entries || s.decks !== p.decks || s.saleLists !== p.saleLists || s.cardColl !== p.cardColl || s.shareBase !== p.shareBase
      || (s.collections !== p.collections && syncedCollections(s.collections) !== syncedCollections(p.collections))) mark();
  });
  const un2 = useProfileStore.subscribe((s, p) => { if (s.profile !== p.profile) mark(); });
  return () => { un1(); un2(); };
}

/** Arranca la sincronización: al abrir, al volver a la ventana, tras cambios y al cerrar. Devuelve cómo pararla. */
export function startSync(): () => void {
  const stopDirty = markDirtyWatcher();
  let changeTimer: ReturnType<typeof setTimeout> | undefined;
  onChange = () => { clearTimeout(changeTimer); changeTimer = setTimeout(() => void syncNow("change"), 5000); };

  const open = () => void syncNow("open");
  let unHydrate: (() => void) | undefined;
  if (useStore.persist.hasHydrated()) open(); else unHydrate = useStore.persist.onFinishHydration(open);

  let lastFocus = Date.now();
  const onFocus = () => { if (Date.now() - lastFocus < 30000) return; lastFocus = Date.now(); void syncNow("focus"); };
  window.addEventListener("focus", onFocus);
  // En el móvil no hay «cerrar ventana»: al salir de la app (pasa a segundo plano) se suben los cambios,
  // y al volver se mira si hay algo nuevo en Drive (como al enfocar la ventana en el PC).
  const onVisibility = () => {
    if (document.visibilityState === "hidden") { if (sync().email && sync().dirty) void syncNow("close"); }
    else onFocus();
  };
  document.addEventListener("visibilitychange", onVisibility);
  // Al volver la conexión (p. ej. quitar el modo avión) se sube lo pendiente y se mira si hay algo nuevo
  const onOnline = () => { if (sync().email) void syncNow("change"); };
  window.addEventListener("online", onOnline);

  // Al cerrar con cambios sin subir, se intenta subir (máx. 3 s) antes de cerrar la ventana
  let unClose: (() => void) | undefined;
  let stopped = false;
  if (isTauri() && !isAndroid()) {
    import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      if (stopped) return;
      const w = getCurrentWindow();
      w.onCloseRequested(async (ev) => {
        if (!sync().email || !sync().dirty) return;
        ev.preventDefault();
        await Promise.race([syncNow("close"), new Promise((r) => setTimeout(r, 3000))]);
        await w.destroy();
      }).then((un) => { if (stopped) un(); else unClose = un; }); // si ya se paró mientras cargaba, no deja un segundo aviso
    });
  }

  return () => {
    stopped = true; stopDirty(); onChange = null; clearTimeout(changeTimer); unHydrate?.(); unClose?.();
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", onOnline);
  };
}
