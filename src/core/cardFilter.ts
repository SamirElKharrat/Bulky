import { sortByPrice } from "./prices";
import type { Card, Domain } from "./types";

/** Orden elegido. "" = el de siempre (nada marcado). */
export type SortBy = "" | "desc" | "asc" | "name" | "qty";

/** Filtros de cartas: los mismos en Expansiones, Colecciones, Mazos y Ventas. Vacío = no filtra. */
export interface CardFilter {
  sort: SortBy;
  domains: Set<Domain>; costs: Set<string>; types: Set<string>; rarities: Set<string>; sets: Set<string>; langs: Set<string>;
  foil: "" | "normal" | "foil";
  own: "" | "owned" | "missing";
}
/** Lo que se filtra: la carta y, si es una copia concreta, su idioma y acabado. */
export interface FilterItem { card?: Card; lang?: string; foil?: boolean; owned?: boolean }
/** Qué se puede elegir con las cartas que hay; lo que no aplica no se enseña. */
export interface FilterOptions { domains: Domain[]; energy: boolean; types: string[]; rarities: string[]; sets: string[]; langs: string[]; foil: boolean; own: boolean }

export const COSTS = ["0", "1", "2", "3", "4", "5", "6", "7+"];
const TYPES = ["unit", "champion", "spell", "gear", "legend", "battlefield", "rune", "token"];
export const RARITIES = ["common", "uncommon", "rare", "epic", "showcase", "promo"];

export const emptyFilter = (): CardFilter => ({ sort: "", domains: new Set(), costs: new Set(), types: new Set(), rarities: new Set(), sets: new Set(), langs: new Set(), foil: "", own: "" });

/** Las fichas van aparte; un campeón es también unidad, y las leyendas no cuentan como campeón. */
const typesOf = (c: Card): string[] => (c.token ? ["token"] : c.champion && c.type !== "legend" ? [c.type, "champion"] : [c.type]);
const costOf = (c: Card) => (c.energy == null ? null : c.energy >= 7 ? "7+" : String(c.energy));

export function filterOptions(items: FilterItem[]): FilterOptions {
  const types = new Set<string>(), rar = new Set<string>(), sets = new Set<string>(), langs = new Set<string>(), doms = new Set<Domain>();
  let energy = false, foil = false, own = false;
  for (const { card: c, lang, foil: fo, owned } of items) {
    if (lang) langs.add(lang);
    if (fo !== undefined) foil = true;
    if (owned !== undefined) own = true;
    if (!c) continue;
    typesOf(c).forEach((x) => types.add(x));
    c.domains.forEach((d) => doms.add(d));
    if (c.rarity) rar.add(c.rarity);
    if (c.energy != null) energy = true;
    sets.add(c.set);
  }
  return { domains: [...doms], energy, types: TYPES.filter((x) => types.has(x)), rarities: RARITIES.filter((x) => rar.has(x)), sets: [...sets], langs: [...langs].sort(), foil, own };
}

const keep = <T,>(s: Set<T>, ok: T[]) => (s.size ? new Set([...s].filter((x) => ok.includes(x))) : s);
/** Al cambiar de expansión o colección, lo elegido que aquí no existe deja de contar. */
export const pruneFilter = (f: CardFilter, o: FilterOptions): CardFilter => ({
  ...f, domains: keep(f.domains, o.domains), costs: o.energy ? f.costs : new Set(), types: keep(f.types, o.types), rarities: keep(f.rarities, o.rarities),
  sets: keep(f.sets, o.sets), langs: keep(f.langs, o.langs), foil: o.foil ? f.foil : "", own: o.own ? f.own : "",
});

export const countFilters = (f: CardFilter) => [f.domains, f.costs, f.types, f.rarities, f.sets, f.langs].filter((s) => s.size).length + (f.foil ? 1 : 0) + (f.own ? 1 : 0);

export function matches(f: CardFilter, { card: c, lang, foil, owned }: FilterItem): boolean {
  if (f.sets.size && !(c && f.sets.has(c.set))) return false;
  if (f.domains.size && !c?.domains.some((d) => f.domains.has(d))) return false;
  if (f.costs.size && !(c && f.costs.has(costOf(c) ?? ""))) return false;
  if (f.types.size && !(c && typesOf(c).some((x) => f.types.has(x)))) return false;
  if (f.rarities.size && !f.rarities.has(c?.rarity ?? "")) return false;
  if (f.langs.size && !f.langs.has(lang ?? "")) return false;
  if (f.foil && (f.foil === "foil") !== !!foil) return false;
  if (f.own && (f.own === "owned") !== !!owned) return false;
  return true;
}

/** Ordena por una columna. Lo que no tiene valor (sin precio, sin coste) va siempre al final. */
export function sortRows<T>(list: T[], get: (x: T) => string | number | null | undefined, dir: 1 | -1): T[] {
  return [...list].sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return dir * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }));
  });
}

export function sortItems<T>(list: T[], sort: SortBy, get: { name: (x: T) => string; price: (x: T) => number | null; qty: (x: T) => number }): T[] {
  const byName = (a: T, b: T) => get.name(a).localeCompare(get.name(b));
  if (sort === "desc" || sort === "asc") return sortByPrice(list, get.price, sort);
  if (sort === "name") return [...list].sort(byName);
  if (sort === "qty") return [...list].sort((a, b) => get.qty(b) - get.qty(a) || byName(a, b));
  return list;
}
