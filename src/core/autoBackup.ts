import { get, update } from "idb-keyval";
import { applyBackup, makeBackup, type FullBackup } from "./backup";
import { useStore } from "./store";

/**
 * Copias que la app guarda sola en este aparato:
 *  - "daily": una al día (si algo cambió), sin las fotos propias para que ocupe poco.
 *  - "restore": completa, justo antes de restaurar otra copia, para poder volver atrás.
 */
export interface AutoCopy { id: string; at: number; kind: "daily" | "restore"; backup: FullBackup }

export const AUTO_KEY = "bulky-copias-auto";
const KEEP = { daily: 7, restore: 3 };

const isEmpty = (b: FullBackup) => ![b.entries, b.decks, b.saleLists, b.covers, b.cardImages].some((x) => Object.keys(x).length);
const withoutPhotos = (b: FullBackup): FullBackup => ({ ...b, covers: {}, cardImages: {}, collections: b.collections.map(({ image: _image, ...c }) => c) });
/** Los datos sin la fecha, para saber si algo cambió desde la última copia. */
const same = (a: FullBackup, b: FullBackup) => JSON.stringify({ ...a, exportedAt: "" }) === JSON.stringify({ ...b, exportedAt: "" });
const day = (t: number) => new Date(t).toDateString();

function prune(list: AutoCopy[]): AutoCopy[] {
  const n = { daily: 0, restore: 0 };
  return list.filter((c) => ++n[c.kind] <= KEEP[c.kind]);
}

/** Copias guardadas, de la más nueva a la más antigua. */
export const listAutoCopies = async () => ((await get(AUTO_KEY)) ?? []) as AutoCopy[];

/** Guarda la copia del día si aún no hay ninguna de hoy. No guarda una colección vacía ni una igual a la anterior. */
export async function dailyCopy(now = Date.now()) {
  const backup = withoutPhotos(makeBackup());
  if (isEmpty(backup)) return;
  await update<AutoCopy[]>(AUTO_KEY, (list = []) => {
    const last = list.find((c) => c.kind === "daily");
    if (last && (day(last.at) === day(now) || same(last.backup, backup))) return list;
    return prune([{ id: crypto.randomUUID(), at: now, kind: "daily", backup }, ...list]);
  });
}

/** Restaura una copia guardando antes lo que hay ahora. Si no se puede guardar, no restaura nada. */
export async function restoreSafely(b: FullBackup, mode: "replace" | "merge", now = Date.now()) {
  const backup = makeBackup();
  if (!isEmpty(backup)) await update<AutoCopy[]>(AUTO_KEY, (list = []) => prune([{ id: crypto.randomUUID(), at: now, kind: "restore", backup }, ...list]));
  applyBackup(b, mode);
}

/** Lo que se restaura de una copia automática. Las del día no llevan fotos: se dejan las que hay ahora. */
export function backupOf(c: AutoCopy): FullBackup {
  if (c.kind === "restore") return c.backup;
  const s = useStore.getState();
  return {
    ...c.backup, covers: s.covers, cardImages: s.cardImages,
    collections: c.backup.collections.map((x) => { const image = s.collections.find((y) => y.id === x.id)?.image; return image ? { ...x, image } : x; }),
  };
}
