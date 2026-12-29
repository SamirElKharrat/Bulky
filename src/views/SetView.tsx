import { useCallback, useMemo, useRef, useState } from "react";
import type { Catalog } from "../core/catalog";
import { norm } from "../core/catalog";
import type { Card } from "../core/types";
import { RARITIES, matches, sortItems } from "../core/cardFilter";
import { foilByCard, ownedByCard, useStore } from "../core/store";
import { eur, priceOf, usePriceProfile, usePrices } from "../core/prices";
import { CardRowCells, CardTile, domainColor } from "../ui/CardTile";
import { ViewToggle } from "../ui/ViewToggle";
import { useTableSort } from "../ui/TableSort";
import { FilterBox, FilterPanel, useCardFilter } from "../ui/CardFilters";
import { usePhone } from "../ui/usePhone";
import { newestFirst } from "../core/homeSets";
import { t } from "../core/i18n";

export function SetView({ cat, setId, openSet, openCard }: { cat: Catalog; setId: string; openSet: (id: string) => void; openCard: (c: Card, list?: Card[], coll?: string) => void }) {
  const entries = useStore((s) => s.entries);
  const custom = useStore((s) => s.covers[setId]);
  const owned = useMemo(() => ownedByCard(entries), [entries]);
  const foils = useMemo(() => foilByCard(entries), [entries]);
  const meta = [...cat.sets, ...cat.specials].find((s) => s.id === setId)!;
  const all = useMemo(() => cat.bySet.get(setId) ?? [], [cat, setId]);
  const items = useMemo(() => all.map((card) => ({ card, owned: !!owned.get(card.key) })), [all, owned]);
  const ctl = useCardFilter(items);

  const [q, setQ] = useState("");
  const priceMap = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const price = useCallback((c: Card) => priceOf(priceMap.get(c.key), profile), [priceMap, profile]);
  const [view, setView] = useState<"grid" | "list">("grid");

  const phone = usePhone();

  const list = useMemo(() => {
    const nq = norm(q);
    const found = items.filter((x) => matches(ctl.f, x) && (!nq || x.card.search.includes(nq))).map((x) => x.card);
    return sortItems(found, ctl.f.sort, { name: (c) => c.name, price, qty: (c) => owned.get(c.key) ?? 0 });
  }, [items, q, ctl.f, price, owned]);

  const ownedCount = list.filter((c) => owned.get(c.key)).length;
  const art = custom ?? meta.art;
  const table = useTableSort<Card, "code" | "name" | "rune" | "energy" | "power" | "might" | "rarity" | "price" | "qty">({
    code: (c) => c.key, name: (c) => c.name, rune: (c) => c.domains.join() || null, energy: (c) => c.energy, power: (c) => c.power, might: (c) => c.might,
    rarity: (c) => (c.rarity ? RARITIES.indexOf(c.rarity) : null), price, qty: (c) => owned.get(c.key) ?? 0,
  }, ctl.f.sort);
  const { th } = table;
  const rows = view === "list" ? table.apply(list) : list;
  // Se abre con la lista que se ve, para pasar de una carta a otra
  const listRef = useRef(rows);
  listRef.current = rows;
  const onOpen = useCallback((c: Card) => openCard(c, listRef.current), [openCard]);
  const dividers = [...newestFirst(cat.sets), ...newestFirst(cat.specials)];

  return (
    <div className="page" style={{ ["--acc" as string]: meta.color }}>
      <div className="dividers" role="tablist" aria-label={t("Expansiones")}>
        {dividers.map((s, i) => (
          <span key={s.id} style={{ display: "contents" }}>
            {i === cat.sets.length && <span className="sep" />}
            <button role="tab" aria-selected={s.id === setId} style={{ ["--sc" as string]: s.color }} onClick={() => openSet(s.id)}>
              <b>{s.id}</b>{s.number != null && <span>{s.number}</span>}
            </button>
          </span>
        ))}
      </div>

      <div className="banner" style={{ ["--art" as string]: art ? `url("${art}")` : "none" }}>
        <div className="meta">
          <span className="lbl">{meta.kind === "special" ? t("Edición especial") : t("Expansión {n}", { n: meta.number ?? "" })}</span>
          <h1>{meta.name}</h1>
          <span className="muted mono">{t("{n} de {total} impresiones en tu colección", { n: all.filter((c) => owned.get(c.key)).length, total: all.length })}</span>
        </div>
      </div>

      <div className="set-layout">
        {phone ? <FilterBox ctl={ctl} cat={cat} q={q} onQ={setQ} placeholder={t("Nombre o código")} /> : (
          <aside className="filters">
            <div className="field"><label className="lbl" htmlFor="f-q">{t("Buscar")}</label><input id="f-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Nombre o código")} /></div>
            <FilterPanel ctl={ctl} cat={cat} />
          </aside>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="toolbar">
            <span className="muted mono" style={{ fontSize: ".8rem" }}>{t("{n} cartas, {owned} en tu colección", { n: list.length, owned: ownedCount })}</span>
            <ViewToggle view={view} onView={setView} />
          </div>
          {!list.length ? (
            <div className="empty">{all.length ? t("Ninguna carta coincide con los filtros.") : meta.note ?? t("Todavía no hay cartas registradas en esta edición.")}</div>
          ) : view === "grid" ? (
            <div className="grid">{list.map((c) => <CardTile key={c.key} card={c} qty={owned.get(c.key) ?? 0} foil={foils.get(c.key)} onOpen={onOpen} />)}</div>
          ) : (
            <div className="tbl set-list">
              <table>
                <thead><tr>{th("code", t("Código"))}{th("name", t("Nombre"))}{th("rune", t("Runa"), { className: "wide" })}{th("energy", t("Energía"), { className: "wide" })}{th("power", t("Poder"), { className: "wide" })}{th("might", t("Fuerza"), { className: "wide" })}{th("rarity", t("Rareza"), { className: "wide" })}{th("price", t("Precio"), { num: true })}{th("qty", t("Copias"), { num: true })}</tr></thead>
                <tbody>
                  {rows.map((c) => {
                    const n = owned.get(c.key) ?? 0;
                    return (
                      <tr key={c.key} className={n ? "" : "missing"} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onOpen(c); }} onClick={() => onOpen(c)} style={{ ["--c" as string]: domainColor(c) }}>
                        <CardRowCells card={c} /><td className="n r">{eur(price(c))}</td><td className="n r">{n || "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
