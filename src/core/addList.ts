import { create } from "zustand";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type { Card, Lang } from "./types";
import { entryKey, useStore } from "./store";
import { t } from "./i18n";
import type { Verdict } from "./scan/decide";
import type { ScanCatalog } from "./scan/printed";

/**
 * Lista de "Añadir cartas" (y del escáner) que aún no se ha guardado en ninguna colección.
 * Con `options`, la fila está pendiente: hay que elegir cuál de esas cartas es antes de guardar.
 */
export interface AddItem { card: Card; lang: Lang; foil: boolean; qty: number; options?: Card[] }

interface AddListState {
  list: AddItem[];
  setList: (f: AddItem[] | ((l: AddItem[]) => AddItem[])) => void;
}

export const useAddList = create<AddListState>()((set) => ({
  list: [],
  setList: (f) => set((s) => ({ list: typeof f === "function" ? f(s.list) : f })),
}));

const same = (a: AddItem, b: Pick<AddItem, "card" | "lang" | "foil">) =>
  !a.options && a.card.key === b.card.key && a.lang === b.lang && a.foil === b.foil;

/** Mete arriba una carta del escáner. Si ya hay una fila igual (y confirmada), suma una copia. */
export function addScanned(v: Exclude<Verdict, { kind: "none" }>, lang: Lang, foil: boolean) {
  useAddList.getState().setList((l) => {
    if (v.kind === "ask") return [{ card: v.card, lang, foil, qty: 1, options: v.options }, ...l];
    const it = { card: v.card, lang, foil, qty: 1 };
    const i = l.findIndex((x) => same(x, it));
    if (i < 0) return [it, ...l];
    return [{ ...l[i], qty: l[i].qty + 1 }, ...l.filter((_, j) => j !== i)];
  });
}

/** Fija qué carta es una fila pendiente. Si ya había una fila igual confirmada, las junta. */
export function confirmItem(index: number, card: Card) {
  useAddList.getState().setList((l) => {
    const cur = l[index];
    if (!cur) return l;
    const fixed: AddItem = { card, lang: cur.lang, foil: cur.foil, qty: cur.qty };
    const j = l.findIndex((x, k) => k !== index && same(x, fixed));
    if (j < 0) return l.map((x, k) => (k === index ? fixed : x));
    return l.flatMap((x, k) => (k === index ? [] : k === j ? [{ ...x, qty: x.qty + fixed.qty }] : [x]));
  });
}

export const pendingCount = () => useAddList.getState().list.filter((i) => i.options).length;

/** Aviso cuando no se puede guardar porque quedan cartas por confirmar. */
export const pendingText = (n: number) => (n === 1 ? t("Confirma la carta marcada.") : t("Confirma las {n} cartas marcadas.", { n }));

/**
 * Guarda en una colección toda la lista o, con `only`, solo esas filas (índices); lo guardado sale de la lista.
 * No guarda nada si alguna de esas filas está por confirmar.
 */
export function saveAddList(coll: string, only?: number[]): { ok: false; pending: number } | { ok: true; text: string } {
  const all = useAddList.getState().list;
  const pick = only ? new Set(only) : null;
  const list = pick ? all.filter((_, i) => pick.has(i)) : all;
  const pending = list.filter((i) => i.options).length;
  if (pending) return { ok: false, pending };
  const st = useStore.getState();
  const total = list.reduce((a, it) => a + it.qty, 0);
  st.addMany(list.map((it) => ({ key: entryKey(it.card.key, it.lang, it.foil, coll), qty: it.qty })));
  st.setLastCollection(coll);
  useAddList.setState({ list: pick ? all.filter((_, i) => !pick.has(i)) : [] });
  const name = st.collections.find((c) => c.id === coll)?.name ?? t("tu colección");
  if (total === 1) return { ok: true, text: t("Añadida 1 copia de 1 carta a {name}.", { name }) };
  return {
    ok: true,
    text: list.length === 1
      ? t("Añadidas {total} copias de 1 carta a {name}.", { total, name })
      : t("Añadidas {total} copias de {n} cartas a {name}.", { total, n: list.length, name }),
  };
}

/* ---------- la lista se guarda en el aparato, para no perderla al cerrar la app ---------- */

export const ADD_LIST_KEY = "bulky-addlist";
interface Saved { key: string; lang: Lang; foil: boolean; qty: number; options?: string[] }

export async function persistAddList() {
  const saved: Saved[] = useAddList.getState().list.map((i) => ({
    key: i.card.key, lang: i.lang, foil: i.foil, qty: i.qty, ...(i.options ? { options: i.options.map((c) => c.key) } : {}),
  }));
  await idbSet(ADD_LIST_KEY, saved);
}

let restored = false;
/** Recupera la lista guardada. Las cartas que ya no estén en el catálogo se descartan. */
export async function restoreAddList(cat: ScanCatalog) {
  const saved = ((await idbGet(ADD_LIST_KEY).catch(() => null)) ?? []) as Saved[];
  const list: AddItem[] = [];
  for (const s of saved) {
    const card = cat.byKey.get(s.key);
    if (!card) continue;
    const options = s.options?.map((k) => cat.byKey.get(k)).filter((c): c is Card => !!c);
    list.push({ card, lang: s.lang, foil: s.foil, qty: s.qty, ...(options && options.length > 1 ? { options } : {}) });
  }
  // Lo que se haya añadido mientras cargaba va delante
  // Si ya se restauró antes y hay lista, esa lista ya es la guardada: no se duplica.
  useAddList.setState((st) => ({ list: restored && st.list.length ? st.list : [...st.list, ...list] }));
  if (!restored) {
    restored = true;
    useAddList.subscribe((s, prev) => { if (s.list !== prev.list) void persistAddList(); });
  }
}
