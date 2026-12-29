import { isTauri } from "./platform";
import { create } from "zustand";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type { Card } from "./types";
import type { Catalog } from "./catalog";
import { norm } from "./catalog";
import { N, locale, t } from "./i18n";

/**
 * Precios del price guide público de Cardmarket (gratuito, se regenera a diario).
 * Son precios globales de Cardmarket: no permiten filtrar por país, idioma ni estado.
 */

export type PriceProfile = "low" | "trend" | "avg30";
export const PROFILES: { id: PriceProfile; label: string; hint: string }[] = [
  { id: "low", label: N("Mínimo"), hint: N("La oferta más barata en Cardmarket (cualquier país, idioma y estado)") },
  { id: "trend", label: N("Tendencia"), hint: N("Precio de tendencia de Cardmarket, más estable que el mínimo") },
  { id: "avg30", label: N("Media 30 días"), hint: N("Media de ventas de los últimos 30 días") },
];

export interface Price {
  idProduct: number;
  low: number | null; trend: number | null; avg30: number | null;
  lowF: number | null; trendF: number | null; avg30F: number | null;
}

interface RawProduct { idProduct: number; name: string; idExpansion: number }
interface RawGuide { idProduct: number; low: number | null; trend: number | null; avg30: number | null; "low-foil": number | null; "trend-foil": number | null; "avg30-foil": number | null }
interface Raw { products: RawProduct[]; guides: RawGuide[]; createdAt: string }

/** Expansiones de Cardmarket -> expansión de BulkSort. */
const EXPANSIONS: Record<number, string> = { 6286: "OGN", 6289: "OGS", 6399: "SFD", 6491: "UNL", 6587: "VEN", 6659: "RAD", 6938: "KDA", 6681: "SGN", 6959: "W26" };
/** Orden en que Cardmarket da de alta las versiones de una carta. */
const VARIANT_ORDER: Record<string, number> = { normal: 0, rune: 0, special: 0, alt: 1, overnumbered: 2, showcase: 3, signature: 4 };

/** Las ediciones especiales solo existen en foil: si no hay precio normal, vale el foil aunque no se haya marcado. */
function toPrice(g: RawGuide, c: Card): Price {
  const lowF = g["low-foil"], trendF = g["trend-foil"], avg30F = g["avg30-foil"];
  const onlyFoil = c.variant === "special" && !g.low && !g.trend && !g.avg30;
  return { idProduct: g.idProduct, low: onlyFoil ? lowF : g.low, trend: onlyFoil ? trendF : g.trend, avg30: onlyFoil ? avg30F : g.avg30, lowF, trendF, avg30F };
}

/**
 * Cardmarket no publica números de carta: se empareja por expansión + nombre y, cuando hay varias
 * versiones (normal, alt art, overnumbered, firmada), por el orden en que se dieron de alta.
 */
export function matchPrices(cat: Catalog, raw: Raw) {
  const guide = new Map(raw.guides.map((g) => [g.idProduct, g]));
  const cmGroups = new Map<string, RawProduct[]>();
  for (const p of raw.products) {
    const set = EXPANSIONS[p.idExpansion];
    if (!set) continue;
    const k = `${set}|${norm(p.name)}`;
    if (!cmGroups.has(k)) cmGroups.set(k, []);
    cmGroups.get(k)!.push(p);
  }
  const ourGroups = new Map<string, Card[]>();
  const map = new Map<string, Price>();
  for (const c of cat.cards) {
    if (c.cm) { // está en otra expansión de Cardmarket: va por su número de producto
      const g = guide.get(c.cm);
      if (g) map.set(c.key, toPrice(g, c));
      continue;
    }
    if (c.variant === "promo") continue; // las promos van en otras expansiones de Cardmarket
    if (/^OGN-\d{3}B$/.test(c.key)) continue; // las runas «b» de Origins tampoco están en la expansión: descuadrarían las «a»
    const k = `${c.set}|${norm(c.name)}`;
    if (!ourGroups.has(k)) ourGroups.set(k, []);
    ourGroups.get(k)!.push(c);
  }
  let ambiguous = 0;
  for (const [k, cards] of ourGroups) {
    const prods = cmGroups.get(k);
    if (!prods) continue;
    const ps = [...prods].sort((a, b) => a.idProduct - b.idProduct);
    const cs = [...cards].sort((a, b) => (VARIANT_ORDER[a.variant] ?? 5) - (VARIANT_ORDER[b.variant] ?? 5) || a.number - b.number || a.key.localeCompare(b.key));
    if (ps.length !== cs.length) ambiguous++;
    // Si no cuadra el número de versiones, solo se fía de la primera (la normal).
    const n = ps.length === cs.length ? cs.length : 1;
    for (let i = 0; i < n; i++) {
      const g = guide.get(ps[i].idProduct);
      if (!g) continue;
      map.set(cs[i].key, toPrice(g, cs[i]));
    }
  }
  return { map, ambiguous, createdAt: raw.createdAt };
}

/** Precio de una copia según el perfil elegido. Las foil usan su precio foil si existe. */
export function priceOf(p: Price | undefined, profile: PriceProfile, foil = false): number | null {
  if (!p) return null;
  const ok = (v: number | null | undefined) => (v != null && v > 0 ? v : null);
  const pick = (prof: PriceProfile) => (foil ? ok(p[`${prof}F` as const]) ?? ok(p[prof]) : ok(p[prof]));
  // Si Cardmarket aún no tiene ese dato (cartas recién salidas), se usa el siguiente disponible.
  const order: PriceProfile[] = profile === "low" ? ["low", "trend", "avg30"] : profile === "trend" ? ["trend", "avg30", "low"] : ["avg30", "trend", "low"];
  for (const prof of order) { const v = pick(prof); if (v != null) return v; }
  return null;
}

/** Más caras ("desc") o más baratas ("asc") primero. Las que no tienen precio van siempre al final; los empates no se mueven. */
export function sortByPrice<T>(list: T[], price: (x: T) => number | null, dir: "asc" | "desc"): T[] {
  return list.map((x) => ({ x, p: price(x) }))
    .sort((a, b) => (a.p == null || b.p == null ? Number(a.p == null) - Number(b.p == null) : dir === "asc" ? a.p - b.p : b.p - a.p))
    .map((r) => r.x);
}

/** Atajo para componentes: precio de una carta con el perfil activo. */
export function usePrice(cardKey: string, foil = false): number | null {
  const p = usePrices((s) => s.map.get(cardKey));
  const profile = usePriceProfile();
  return priceOf(p, profile, foil);
}

export const eur = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" as unknown as boolean })} €`);

/* ------------------------------------------------------------------ */

const IDB_KEY = "bulksort-cm-raw";
const CHECK_KEY = "bs-prices-check";
/** Si Cardmarket aún no ha sacado los de hoy, no se vuelve a preguntar hasta pasada una hora. */
const RECHECK_MS = 60 * 60000;

/** ¿Toca pedir los precios? Cardmarket los regenera una vez al día: valen los de hoy. */
export function pricesStale(createdAt: string | null, lastCheck: number, now = Date.now()): boolean {
  if (now - lastCheck < RECHECK_MS && now >= lastCheck) return false;
  const made = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isNaN(made) || new Date(made).toDateString() !== new Date(now).toDateString();
}

/** Entre lo descargado y lo que trae la app (puede ser más nuevo tras actualizarla), lo más reciente. */
export function newestRaw(saved: Raw | undefined, bundled: Raw | undefined): Raw | undefined {
  if (!saved || !bundled) return saved ?? bundled;
  return Date.parse(bundled.createdAt) > Date.parse(saved.createdAt) ? bundled : saved;
}

async function bundledRaw(): Promise<Raw | undefined> {
  try {
    const [p, g] = await Promise.all([fetch("/data/cm-products.json"), fetch("/data/cm-prices.json")]);
    if (!p.ok || !g.ok) return undefined;
    const pj = await p.json(), gj = await g.json();
    return { products: pj.products, guides: gj.priceGuides, createdAt: gj.createdAt };
  } catch { return undefined; }
}

/** Perfil de precio elegido (se recuerda en este equipo). */
interface ProfileState { profile: PriceProfile; setProfile: (p: PriceProfile) => void }
export const useProfileStore = create<ProfileState>()((set) => ({
  profile: (() => { try { return (localStorage.getItem("bs-price-profile") as PriceProfile) || "trend"; } catch { return "trend"; } })(),
  setProfile: (profile) => { try { localStorage.setItem("bs-price-profile", profile); } catch { /* sin almacenamiento */ } set({ profile }); },
}));
export const usePriceProfile = () => useProfileStore((s) => s.profile);

interface PriceState {
  map: Map<string, Price>;
  createdAt: string | null;
  ambiguous: number;
  status: "idle" | "loading" | "updating" | "error";
  error: string | null;
  load: (cat: Catalog) => Promise<void>;
  /** Solo en la app de escritorio: descarga los archivos de hoy de Cardmarket. */
  refresh: (cat: Catalog, quiet?: boolean) => Promise<void>;
  /** Al entrar en la app: si los precios no son de hoy, los actualiza sin avisar de errores (sin internet se queda con los que hay). */
  freshen: (cat: Catalog) => Promise<void>;
}

export const canRefreshPrices = isTauri;

export const usePrices = create<PriceState>()((set, get) => ({
  map: new Map(),
  createdAt: null,
  ambiguous: 0,
  status: "idle",
  error: null,
  load: async (cat) => {
    set({ status: "loading", error: null });
    try {
      // Lo último que descargó la app; si no, lo que trae la propia app (npm run import:prices).
      const raw = newestRaw((await idbGet(IDB_KEY)) as Raw | undefined, await bundledRaw());
      if (!raw) throw new Error(t("No hay precios descargados todavía."));
      const r = matchPrices(cat, raw);
      set({ map: r.map, createdAt: r.createdAt, ambiguous: r.ambiguous, status: "idle" });
    } catch (e) {
      set({ status: "error", error: (e as Error).message });
    }
  },
  freshen: async (cat) => {
    if (!isTauri() || get().status === "updating" || get().status === "loading") return;
    let last = 0;
    try { last = Number(localStorage.getItem(CHECK_KEY)) || 0; } catch { /* sin almacenamiento */ }
    if (pricesStale(get().createdAt, last)) await get().refresh(cat, true);
  },
  refresh: async (cat, quiet = false) => {
    set({ status: "updating", error: null });
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const [pt, gt] = await Promise.all([invoke<string>("fetch_cardmarket", { kind: "products" }), invoke<string>("fetch_cardmarket", { kind: "prices" })]);
      const pj = JSON.parse(pt), gj = JSON.parse(gt);
      const raw: Raw = { products: pj.products, guides: gj.priceGuides, createdAt: gj.createdAt };
      await idbSet(IDB_KEY, raw);
      try { localStorage.setItem(CHECK_KEY, String(Date.now())); } catch { /* sin almacenamiento */ }
      const r = matchPrices(cat, raw);
      set({ map: r.map, createdAt: r.createdAt, ambiguous: r.ambiguous, status: "idle" });
    } catch (e) {
      if (quiet) { set({ status: "idle" }); return; }
      set({ status: "error", error: t("No se pudieron descargar los precios: {err}", { err: String((e as Error).message ?? e) }) });
    }
  },
}));
