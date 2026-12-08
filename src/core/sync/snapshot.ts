import { DEFAULT_COLLECTION, useStore, withoutOps, type Collection } from "../store";
import type { Deck } from "../decks";
import type { SaleList } from "../sales";
import { useProfileStore, type PriceProfile } from "../prices";

/**
 * Lo que se sincroniza con Google Drive: la copia de seguridad sin lo que es de cada aparato
 * (fotos propias, aspecto, apuntes, deshacer).
 */
export interface SyncData {
  entries: Record<string, number>;
  collections: Omit<Collection, "image">[];
  decks: Deck[];
  saleLists: SaleList[];
  cardColl: Record<string, string>;
  shareBase: string;
  priceProfile: PriceProfile;
}

/** Contenido de bulky-datos.json en Drive. */
export interface SyncFile {
  app: "Bulky"; sync: 1; rev: number; hash: string; savedAt: string;
  device: { id: string; name: string }; appVersion: string; data: SyncData;
}

export const SYNC_FORMAT = 1;

export function makeSyncData(): SyncData {
  const s = useStore.getState();
  return {
    entries: s.entries,
    collections: s.collections.map(({ image: _image, ...c }) => c),
    decks: s.decks, saleLists: s.saleLists, cardColl: s.cardColl, shareBase: s.shareBase,
    priceProfile: useProfileStore.getState().profile,
  };
}

let applying = false;
/** true mientras se cargan datos de Drive (para no contarlos como cambios de este aparato). */
export const isApplyingRemote = () => applying;

/** Deja los datos sincronizados como los de Drive. Lo de este aparato (fotos, aspecto) no se toca. */
export function applySyncData(d: SyncData) {
  applying = true;
  try { applyData(d); } finally { applying = false; }
}

function applyData(d: SyncData) {
  withoutOps(() => useStore.setState((s) => {
    const collections: Collection[] = d.collections.length ? d.collections.map((c) => {
      const image = s.collections.find((x) => x.id === c.id)?.image;
      return image ? { ...c, image } : { ...c };
    }) : [{ id: DEFAULT_COLLECTION, name: "Mi bulk", color: "#4558C9", createdAt: 0 }];
    const ids = new Set(collections.map((c) => c.id));
    const lastCollection = ids.has(s.lastCollection) ? s.lastCollection : ids.has(DEFAULT_COLLECTION) ? DEFAULT_COLLECTION : collections[0].id;
    return {
      entries: d.entries, collections, decks: d.decks, saleLists: d.saleLists, cardColl: d.cardColl, shareBase: d.shareBase,
      lastCollection, lastBatch: null,
    };
  }));
  if (d.priceProfile && d.priceProfile !== useProfileStore.getState().profile) useProfileStore.getState().setProfile(d.priceProfile);
}

/** JSON con las claves de los objetos ordenadas: los mismos datos dan siempre el mismo texto. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Huella SHA-256 (hex) de los datos. */
export async function syncHash(d: SyncData): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stableStringify(d)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isEmptyLocal(d: SyncData): boolean {
  return !Object.values(d.entries).some((n) => n > 0) && !d.decks.length && !d.saleLists.length;
}

export function summarize(d: SyncData) {
  return {
    copies: Object.values(d.entries).reduce((a, n) => a + (n > 0 ? n : 0), 0),
    collections: d.collections.length, decks: d.decks.length, saleLists: d.saleLists.length,
  };
}
