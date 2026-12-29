import { useId, useMemo, useState, type ReactNode, type Ref } from "react";
import type { Catalog } from "../core/catalog";
import { countFilters, emptyFilter, filterOptions, pruneFilter, COSTS, type CardFilter, type FilterItem, type FilterOptions, type SortBy } from "../core/cardFilter";
import { newestFirst } from "../core/homeSets";
import { DOMAINS } from "../core/types";
import { t, N } from "../core/i18n";
import { CHAMPION_UNIT, DOMAIN_ES, RARITY_ES, TYPE_ES, GAP } from "./icons";
import { MultiSelect } from "./MultiSelect";

export interface FilterCtl { f: CardFilter; options: FilterOptions; n: number; set: (p: Partial<CardFilter>) => void; clear: () => void }

/** Estado de los filtros. `items` son las cartas que se pueden filtrar: de ahí salen las opciones. */
export function useCardFilter(items: FilterItem[], initial?: () => Partial<CardFilter>): FilterCtl {
  const [raw, setRaw] = useState<CardFilter>(() => ({ ...emptyFilter(), ...initial?.() }));
  const options = useMemo(() => filterOptions(items), [items]);
  const f = useMemo(() => pruneFilter(raw, options), [raw, options]);
  return { f, options, n: countFilters(f), set: (p) => setRaw((s) => ({ ...s, ...p })), clear: () => setRaw((s) => ({ ...emptyFilter(), sort: s.sort })) };
}

export const SORTS: { id: SortBy; label: string }[] = [
  { id: "desc", label: N("Más caras primero") }, { id: "asc", label: N("Más baratas primero") }, { id: "name", label: N("Por nombre") }, { id: "qty", label: N("Más copias primero") },
];
const flip = <T,>(s: Set<T>, v: T) => { const n = new Set(s); n.has(v) ? n.delete(v) : n.add(v); return n; };

/** Los filtros de cartas, iguales en Expansiones, Colecciones, Mazos y Ventas. Nada marcado = todo. */
export function FilterPanel({ ctl, cat, className = "", sort = true, children }: { ctl: FilterCtl; cat: Catalog; className?: string; sort?: boolean; children?: ReactNode }) {
  const { f, options: o, set, n, clear } = ctl;
  const id = useId();
  const sets = [...newestFirst(cat.sets), ...newestFirst(cat.specials)].filter((s) => o.sets.includes(s.id));
  /** Botones de una sola opción: otro toque la quita. */
  const one = <V extends string>(label: string, value: V, opts: { id: V; label: string }[], pick: (v: V) => void) => (
    <div className="field"><span className="lbl">{label}</span>
      <div className="chips" role="group" aria-label={label}>
        {opts.map((x) => <button key={x.id} aria-pressed={value === x.id} onClick={() => pick(value === x.id ? ("" as V) : x.id)}>{t(x.label)}</button>)}
      </div>
    </div>
  );
  return (
    <div className={`cf ${className}`}>
      {sort && one<CardFilter["sort"]>(t("Ordenar"), f.sort, SORTS, (sort) => set({ sort }))}
      {o.own && one<CardFilter["own"]>(t("Mostrar"), f.own, [{ id: "owned", label: N("Solo las que tengo") }, { id: "missing", label: N("Solo las que me faltan") }], (own) => set({ own }))}
      {sets.length > 1 && (
        <div className="field"><label className="lbl" htmlFor={`${id}s`}>{t("Expansión")}</label>
          <MultiSelect id={`${id}s`} all={t("Todas")} value={f.sets} onChange={(v) => set({ sets: v })} options={sets.map((s) => ({ value: s.id, label: `${s.id}${GAP}${s.name}` }))} /></div>
      )}
      {o.domains.length > 0 && (
        <div className="field"><span className="lbl">{t("Runa")}</span>
          <div className="runes">
            {DOMAINS.map((d) => (
              <button key={d} className="rune-btn" style={{ ["--c" as string]: `var(--${d})` }} aria-pressed={f.domains.has(d)} aria-label={t(DOMAIN_ES[d])} title={t(DOMAIN_ES[d])} onClick={() => set({ domains: flip(f.domains, d) })}>
                <img className="rune" src={`/assets/icons/glyph-rune_${d}.svg`} alt="" />
              </button>
            ))}
          </div>
        </div>
      )}
      {o.energy && (
        <div className="field"><span className="lbl">{t("Energía")}</span>
          <div className="costs">{COSTS.map((c) => <button key={c} aria-pressed={f.costs.has(c)} onClick={() => set({ costs: flip(f.costs, c) })}>{c}</button>)}</div>
        </div>
      )}
      {o.types.length > 1 && (
        <div className="field"><label className="lbl" htmlFor={`${id}t`}>{t("Tipo")}</label>
          <MultiSelect id={`${id}t`} value={f.types} onChange={(v) => set({ types: v })} options={o.types.map((ty) => ({ value: ty, label: t(ty === "champion" ? CHAMPION_UNIT : TYPE_ES[ty]) }))} /></div>
      )}
      {o.rarities.length > 1 && (
        <div className="field"><span className="lbl">{t("Rareza")}</span>
          <div className="rarities">
            {o.rarities.map((r) => (
              <button key={r} aria-pressed={f.rarities.has(r)} onClick={() => set({ rarities: flip(f.rarities, r) })}>
                {r !== "promo" && <img className="rar" src={`/assets/icons/rarity-${r}.png`} alt="" />}{t(RARITY_ES[r])}
              </button>
            ))}
          </div>
        </div>
      )}
      {o.langs.length > 0 && (
        <div className="field"><span className="lbl">{t("Idioma")}</span>
          <div className="chips">{o.langs.map((l) => <button key={l} aria-pressed={f.langs.has(l)} onClick={() => set({ langs: flip(f.langs, l) })}>{l}</button>)}</div>
        </div>
      )}
      {o.foil && one<CardFilter["foil"]>(t("Acabado"), f.foil, [{ id: "normal", label: N("Normal") }, { id: "foil", label: N("Foil") }], (foil) => set({ foil }))}
      {children}
      {n > 0 && <button className="btn btn-sm btn-quiet cf-clear" onClick={clear}>{t("Quitar filtros ({n})", { n })}</button>}
    </div>
  );
}

/** Buscador a la vista y botón que abre los filtros, con cuántos hay puestos. */
export function FilterBox({ ctl, cat, q, onQ, placeholder = t("Buscar"), onEnter, autoFocus, inputRef, children }: {
  ctl: FilterCtl; cat: Catalog; q: string; onQ: (q: string) => void; placeholder?: string; onEnter?: () => void; autoFocus?: boolean; inputRef?: Ref<HTMLInputElement>; children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="m-search">
        <input ref={inputRef} type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === "Enter") onEnter?.(); }} />
        <button type="button" className={`m-icon m-filt${open ? " on" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={ctl.n ? `${t("Filtros")} (${ctl.n})` : t("Filtros")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
          {ctl.n > 0 && <i>{ctl.n}</i>}
        </button>
      </div>
      {open && <FilterPanel ctl={ctl} cat={cat}>{children}</FilterPanel>}
    </>
  );
}
