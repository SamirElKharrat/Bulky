import type { RemoteMeta } from "./rules";
import type { SyncFile } from "./snapshot";

/** Archivos de Bulky en la carpeta oculta de Drive. */
export const CURRENT = "bulky-datos.json";
export const OLD_PREFIX = "bulky-anterior-";

/** replacedAt: cuándo dejó de ser la actual (los 7 días cuentan desde ahí). */
export interface OldVersion { id: string; rev: number; savedAt: string; replacedAt: string; deviceName: string }

/** Cuántos días atrás se enseñan en «Versiones anteriores». */
export const SHOW_OLD_DAYS = 5;

/** Las que se sustituyeron en los últimos días, de la más nueva a la más vieja. */
export const recentOlds = (olds: OldVersion[], now = Date.now()) =>
  olds.filter((o) => Date.parse(o.replacedAt) >= now - SHOW_OLD_DAYS * 86400000).sort((a, b) => b.rev - a.rev);

/** Lo que el motor necesita de Drive. En la app lo hace Rust; en las pruebas, un Drive en memoria. */
export interface DriveApi {
  meta(): Promise<RemoteMeta | null>;
  read(id: string): Promise<string>;
  write(id: string | null, file: SyncFile): Promise<RemoteMeta>;
  copyToOld(id: string, rev: number): Promise<void>;
  /** Guarda los datos de este aparato como versión anterior (antes de pisarlos con otros). */
  saveOld(file: SyncFile): Promise<void>;
  listOld(): Promise<OldVersion[]>;
  remove(id: string): Promise<void>;
}

type Props = Record<string, string>;
const toMeta = (id: string, p: Props): RemoteMeta => ({ id, rev: Number(p.rev) || 0, hash: p.hash ?? "", savedAt: p.savedAt ?? "", deviceName: p.deviceName ?? "" });
const toOld = (id: string, p: Props): OldVersion => ({ id, rev: Number(p.rev) || 0, savedAt: p.savedAt ?? "", replacedAt: p.replacedAt || p.savedAt || "", deviceName: p.deviceName ?? "" });
const localOldName = (f: SyncFile) => `${OLD_PREFIX}${f.rev}-local.json`;
const propsOf = (f: SyncFile): Props => ({ rev: String(f.rev), hash: f.hash, savedAt: f.savedAt, deviceName: f.device.name });

interface RustFile { id: string; name: string; appProperties: Props; modifiedTime: string }

/** Drive de verdad, a través de los comandos de Rust (src-tauri/src/google.rs). */
export const tauriDrive: DriveApi = {
  async meta() {
    const { invoke } = await import("@tauri-apps/api/core");
    const f = await invoke<RustFile | null>("drive_find", { name: CURRENT });
    return f ? toMeta(f.id, f.appProperties) : null;
  },
  async read(id) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string>("drive_read", { id });
  },
  async write(id, file) {
    const { invoke } = await import("@tauri-apps/api/core");
    const f = await invoke<RustFile>("drive_write", { id, name: CURRENT, content: JSON.stringify(file), props: propsOf(file) });
    return toMeta(f.id, f.appProperties);
  },
  async copyToOld(id, rev) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("drive_copy", { id, name: `${OLD_PREFIX}${rev}.json`, replacedAt: new Date().toISOString() });
  },
  async saveOld(file) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("drive_write", { id: null, name: localOldName(file), content: JSON.stringify(file), props: { ...propsOf(file), replacedAt: new Date().toISOString() } });
  },
  async listOld() {
    const { invoke } = await import("@tauri-apps/api/core");
    return (await invoke<RustFile[]>("drive_list", { prefix: OLD_PREFIX })).map((f) => toOld(f.id, f.appProperties));
  },
  async remove(id) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("drive_delete", { id });
  },
};

/** Drive en memoria para las pruebas. failWith: todas las llamadas fallan con ese mensaje. */
export function memoryDrive(opts: { failWith?: string } = {}) {
  const files = new Map<string, { name: string; content: string; props: Props }>();
  let next = 1;
  const check = () => { if (opts.failWith) throw new Error(opts.failWith); };
  const api: DriveApi & { files: typeof files } = {
    files,
    async meta() {
      check();
      const e = [...files].find(([, f]) => f.name === CURRENT);
      return e ? toMeta(e[0], e[1].props) : null;
    },
    async read(id) {
      check();
      const f = files.get(id);
      if (!f) throw new Error(`Google respondió 404: ${id}`);
      return f.content;
    },
    async write(id, file) {
      check();
      const fid = id ?? `f${next++}`;
      files.set(fid, { name: CURRENT, content: JSON.stringify(file), props: propsOf(file) });
      return toMeta(fid, files.get(fid)!.props);
    },
    async copyToOld(id, rev) {
      check();
      const f = files.get(id);
      if (f) files.set(`f${next++}`, { ...f, name: `${OLD_PREFIX}${rev}.json`, props: { ...f.props, replacedAt: new Date().toISOString() } });
    },
    async saveOld(file) {
      check();
      files.set(`f${next++}`, { name: localOldName(file), content: JSON.stringify(file), props: { ...propsOf(file), replacedAt: new Date().toISOString() } });
    },
    async listOld() {
      check();
      return [...files].filter(([, f]) => f.name.startsWith(OLD_PREFIX)).map(([id, f]) => toOld(id, f.props));
    },
    async remove(id) {
      check();
      files.delete(id);
    },
  };
  return api;
}
