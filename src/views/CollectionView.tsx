import { useEffect, useMemo, useState } from "react";
import type { Catalog } from "../core/catalog";
import { norm } from "../core/catalog";
import type { Card } from "../core/types";
import { matches, sortItems, type SortBy } from "../core/cardFilter";
import { ViewToggle } from "../ui/ViewToggle";
import { useStore, type Collection } from "../core/store";
import { collectionRows, download, toCsv, toText } from "../core/exporters";
import { CardFace, CardTile, FoilTag, HoverName } from "../ui/CardTile";
import { usePhone } from "../ui/usePhone";
import { useLongPress } from "../ui/longPress";
import { CollectionDialog, binderStyle } from "../ui/CollectionDialog";
import { BackupControls } from "../ui/BackupControls";
import { notify, notifyUndo } from "../ui/Toast";
import { useTableSort } from "../ui/TableSort";
import { Foil, looksFoil } from "../ui/Foil";
import { FilterBox, FilterPanel, SORTS, useCardFilter } from "../ui/CardFilters";
import { eur, priceOf, usePriceProfile, usePrices } from "../core/prices";
import { t, q as quote } from "../core/i18n";
import { GAP, Ic } from "../ui/icons";

const ALL = "__all";
const copiesWord = (n: number) => (n === 1 ? t("{n} copia", { n }) : t("{n} copias", { n }));
const cardsWord = (n: number) => (n === 1 ? t("{n} carta", { n }) : t("{n} cartas", { n }));

export function CollectionView({ cat, openCard }: { cat: Catalog; openCard: (c: Card, list?: Card[], coll?: string) => void }) {
  const entries = useStore((s) => s.entries);
  const collections = useStore((s) => s.collections);
  const moveEntries = useStore((s) => s.moveEntries);
  const reorderCollection = useStore((s) => s.reorderCollection);
  const [filtering, setFiltering] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    if (!exporting) return;
    const close = (e: MouseEvent) => { if (!(e.target as Element).closest?.(".exp-menu")) setExporting(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [exporting]);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const saleLists = useStore((s) => s.saleLists);
  const saveSaleList = useStore((s) => s.saveSaleList);
  const addToSale = useStore((s) => s.addToSale);
  const [menu, setMenu] = useState<"move" | "sell" | null>(null);
  const deleteEntries = useStore((s) => s.deleteEntries);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteCollection = useStore((s) => s.deleteCollection);
  const [active, setActive] = useState<string>(ALL);
  // Móvil: primero la lista de colecciones; al tocar una se entra en ella
  const phone = usePhone();
  const [inside, setInside] = useState(false);
  const [mMenu, setMMenu] = useState(false);
  const [mDelete, setMDelete] = useState<string | null>(null);
  useEffect(() => {
    if (!mMenu) return;
    const close = (e: Event) => { if (!(e.target as Element).closest?.(".m-head .menu-wrap")) setMMenu(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [mMenu]);
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ edit?: Collection } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Móvil: mantener pulsada una carta empieza a seleccionar con esa ya marcada; se sale con la ✕
  const hold = useLongPress<string>((key) => {
    if (selecting) { setSel((s) => new Set(s).add(key)); return; }
    setSelecting(true); setSel(new Set([key]));
  });
  const [view, setView] = useState<"grid" | "list">(() => { try { return (localStorage.getItem("bs-coll-view") as "grid" | "list") ?? "grid"; } catch { return "grid"; } });
  useEffect(() => { try { localStorage.setItem("bs-coll-view", view); } catch { /* sin almacenamiento */ } }, [view]);
  useEffect(() => { setSel(new Set()); }, [active]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!(e.target as Element).closest?.(".selbar-menu")) setMenu(null); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  useEffect(() => { if (active !== ALL && !collections.some((c) => c.id === active)) setActive(ALL); }, [collections, active]);

  const allRows = useMemo(() => collectionRows(cat, entries), [cat, entries]);
  const rows = useMemo(() => (active === ALL ? allRows : allRows.filter((r) => r.coll === active)), [allRows, active]);
  const items = useMemo(() => rows.map((r) => ({ row: r, card: cat.byKey.get(r.key), lang: r.lang, foil: r.foil })), [rows, cat]);
  const ctl = useCardFilter(items);
  const priceMap = usePrices((st) => st.map);
  const profile = usePriceProfile();
  const unit = (r: { key: string; foil: boolean }) => priceOf(priceMap.get(r.key), profile, r.foil);
  const shown = useMemo(() => {
    const nq = norm(q);
    const out = items.filter((x) => matches(ctl.f, x) && (!nq || norm(`${x.row.key} ${x.row.name}`).includes(nq))).map((x) => x.row);
    // Por carta: copias que tienes y precio por copia (si hay foil y normales, la media: es el que se ve en la carta)
    const tot = new Map<string, { qty: number; v: number; n: number }>();
    for (const r of out) {
      const p = unit(r), x = tot.get(r.key) ?? { qty: 0, v: 0, n: 0 };
      tot.set(r.key, { qty: x.qty + r.qty, v: x.v + (p ?? 0) * r.qty, n: x.n + (p == null ? 0 : r.qty) });
    }
    return sortItems(out, ctl.f.sort, { name: (r) => r.name, qty: (r) => tot.get(r.key)!.qty, price: (r) => { const x = tot.get(r.key)!; return x.n ? x.v / x.n : null; } });
  }, [items, q, ctl.f, priceMap, profile]); // eslint-disable-line react-hooks/exhaustive-deps
  const value = shown.reduce((a, r) => a + (unit(r) ?? 0) * r.qty, 0);
  /** Una celda por carta, con el desglose por idioma (y foil). */
  const grid = useMemo(() => {
    const m = new Map<string, { card: Card; qty: number; foil: number; langs: Map<string, number> }>();
    for (const r of shown) {
      const card = cat.byKey.get(r.key);
      if (!card) continue;
      const cur = m.get(r.key) ?? { card, qty: 0, foil: 0, langs: new Map() };
      cur.qty += r.qty;
      if (r.foil) cur.foil += r.qty;
      const l = r.foil ? `${r.lang} foil` : r.lang;
      cur.langs.set(l, (cur.langs.get(l) ?? 0) + r.qty);
      m.set(r.key, cur);
    }
    return [...m.values()].map((x) => ({ ...x, langs: [...x.langs] }));
  }, [shown, cat]);

  // Lista: se puede ordenar pulsando el título de una columna
  const collName = (id: string) => collections.find((c) => c.id === id)?.name;
  const { th, apply } = useTableSort<(typeof shown)[number], "code" | "name" | "lang" | "foil" | "coll" | "qty" | "price" | "total">({
    code: (r) => r.key, name: (r) => r.name, lang: (r) => r.lang, foil: (r) => Number(r.foil), coll: (r) => collName(r.coll), qty: (r) => r.qty,
    price: (r) => unit(r), total: (r) => { const p = unit(r); return p == null ? null : p * r.qty; },
  }, ctl.f.sort);
  const listRows = view === "list" ? apply(shown) : shown;

  const perColl = useMemo(() => {
    const m = new Map<string, { copies: number; cards: Set<string> }>();
    for (const r of allRows) {
      const cur = m.get(r.coll) ?? { copies: 0, cards: new Set() };
      cur.copies += r.qty; cur.cards.add(r.key);
      m.set(r.coll, cur);
    }
    return m;
  }, [allRows]);

  const copies = rows.reduce((a, r) => a + r.qty, 0);
  const stamp = new Date().toISOString().slice(0, 10);
  const current = collections.find((c) => c.id === active);
  const title = current?.name ?? t("Todas las colecciones");
  const fileName = (current?.name ?? "bulksort").replace(/[^\w-]+/g, "_");

  const copy = async () => {
    try { await navigator.clipboard.writeText(toText(rows)); notify(t("Copiadas {n} líneas de {title}.", { n: rows.length, title })); }
    catch { notify(t("No se pudo copiar. Usa TXT."), true); }
  };

  const toggle = (key: string) => setSel((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const selRows = rows.filter((r) => sel.has(r.key));
  const selCopies = selRows.reduce((a, r) => a + r.qty, 0);
  const selValue = selRows.reduce((a, r) => a + (unit(r) ?? 0) * r.qty, 0);
  const allSelected = grid.length > 0 && grid.every((g) => sel.has(g.card.key));
  const doMove = (to: string) => {
    if (!to || !sel.size) return;
    moveEntries(selRows.map((r) => ({ key: r.entry })), to);
    const name = collections.find((c) => c.id === to)?.name ?? "";
    notifyUndo(selCopies === 1 ? t("{n} copia movida a {name}.", { n: selCopies, name }) : t("{n} copias movidas a {name}.", { n: selCopies, name }), t("Hecho: las copias han vuelto a su sitio."));
    setSel(new Set()); setMenu(null);
  };
  const targets = collections.filter((c) => c.id !== active);
  const doDelete = () => {
    deleteEntries(selRows.map((r) => r.entry));
    const vars = { copies: copiesWord(selCopies), cards: cardsWord(sel.size), coll: title };
    notifyUndo(active === ALL ? t("Eliminadas {copies} de {cards}.", vars) : t("Eliminadas {copies} de {cards} de {coll}.", vars), t("Cartas recuperadas."));
    setSel(new Set()); setConfirmDelete(false);
  };
  /** Pone a la venta todas las copias de las cartas seleccionadas (de la colección que estás viendo). */
  const doSell = (saleTo: string) => {
    if (!saleTo || !sel.size) return;
    setMenu(null);
    let id = saleTo;
    if (saleTo === "__new") {
      id = crypto.randomUUID();
      saveSaleList({ id, name: t("Lista de venta {n}", { n: saleLists.length + 1 }), round: 0, items: [], createdAt: Date.now(), updatedAt: Date.now() });
    }
    const moves = rows.filter((r) => sel.has(r.key)).map((r) => ({ entry: r.entry, qty: r.qty }));
    addToSale(id, moves);
    const name = saleTo === "__new" ? t("Lista de venta {n}", { n: saleLists.length + 1 }) : saleLists.find((l) => l.id === id)?.name;
    const n = moves.reduce((a, m) => a + m.qty, 0);
    notify(n === 1 ? t("{n} copia puesta a la venta en {name}. Las tienes en Ventas.", { n, name: quote(name) }) : t("{n} copias puestas a la venta en {name}. Las tienes en Ventas.", { n, name: quote(name) }));
    setSel(new Set());
  };

  const selbarEl = selecting && (
        <div className="selbar" onKeyDown={(e) => { if (e.key === "Escape") { setMenu(null); setConfirmDelete(false); } }}>
          <button className="selbar-x" onClick={() => { setSelecting(false); setSel(new Set()); setConfirmDelete(false); setMenu(null); }} aria-label={t("Terminar selección")} title={t("Terminar selección")}><Ic n="x" /></button>
          <div className="selbar-info">
            {sel.size ? (
              <><b>{cardsWord(sel.size)}</b><span className="muted">{copiesWord(selCopies)}{selValue > 0 ? `${GAP}${eur(selValue)}` : ""}</span></>
            ) : <span className="muted">{t("Pulsa las cartas para seleccionarlas")}</span>}
          </div>
          <button className="selbar-link" onClick={() => { allSelected ? setSel(new Set()) : setSel(new Set(grid.map((g) => g.card.key))); setConfirmDelete(false); }}>
            {allSelected ? t("Quitar selección") : t("Seleccionar todas ({n})", { n: grid.length })}
          </button>
          <div className="selbar-actions">
            {confirmDelete ? (
              <>
                <span>{active === ALL ? t("¿Eliminar {copies}?", { copies: copiesWord(selCopies) }) : t("¿Eliminar {copies} de {coll}?", { copies: copiesWord(selCopies), coll: title })}</span>
                <button className="btn btn-sm" onClick={() => setConfirmDelete(false)}>{t("Cancelar")}</button>
                <button className="btn btn-sm btn-danger-solid" onClick={doDelete}>{t("Eliminar")}</button>
              </>
            ) : (
              <>
                <div className="selbar-menu">
                  <button className="btn btn-sm" disabled={!sel.size || !targets.length} aria-expanded={menu === "move"} onClick={() => setMenu(menu === "move" ? null : "move")}>{t("Mover a")} <Ic n="down" /></button>
                  {menu === "move" && (
                    <div className="menu up">
                      {targets.map((c) => (
                        <button key={c.id} onClick={() => doMove(c.id)}><span className="row" style={{ gap: 8 }}><span className="dot" style={{ background: c.color }} />{c.name}</span></button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="selbar-menu">
                  <button className="btn btn-sm" disabled={!sel.size} aria-expanded={menu === "sell"} onClick={() => setMenu(menu === "sell" ? null : "sell")}>{t("Vender en")} <Ic n="down" /></button>
                  {menu === "sell" && (
                    <div className="menu up">
                      {saleLists.map((l) => (
                        <button key={l.id} onClick={() => doSell(l.id)}><span>{l.name}</span><small>{copiesWord(l.items.reduce((a, i) => a + i.qty, 0))}</small></button>
                      ))}
                      <button onClick={() => doSell("__new")}><span>{t("+ Nueva lista")}</span></button>
                    </div>
                  )}
                </div>
                <button className="btn btn-sm btn-danger" disabled={!sel.size} onClick={() => { setMenu(null); setConfirmDelete(true); }}>{t("Eliminar")}</button>
              </>
            )}
          </div>
        </div>
      );
  const dialogEl = dialog && <CollectionDialog initial={dialog.edit} onClose={() => setDialog(null)} onSaved={(c) => !dialog.edit && setActive(c.id)} />;

  /** Valor de cada colección y de todas. */
  const valueOf = (list: typeof allRows) => list.reduce((a, r) => a + (unit(r) ?? 0) * r.qty, 0);
  const mOpen = (id: string) => { setActive(id); setInside(true); setQ(""); setSelecting(false); setMMenu(false); setMDelete(null); document.querySelector(".main")?.scrollTo(0, 0); };

  // ---------- Móvil: lista de colecciones ----------
  if (phone && !inside) {
    const allCopies = allRows.reduce((a, r) => a + r.qty, 0);
    return (
      <div className="page m-colls">
        <div className="m-total">
          <span className="lbl">{t("Valor total")}</span>
          <b>{eur(valueOf(allRows))}</b>
          <span className="muted">{copiesWord(allCopies)}</span>
        </div>
        <button className="m-all" onClick={() => mOpen(ALL)}>{t("Toda la colección")}</button>
        {collections.map((c) => {
          const st = perColl.get(c.id);
          return (
            <button key={c.id} className="m-coll" style={{ ["--c" as string]: c.color }} onClick={() => mOpen(c.id)}>
              <span className="m-cn"><b>{c.name}</b><small>{copiesWord(st?.copies ?? 0)}</small></span>
              <span className="m-cv">{eur(valueOf(allRows.filter((r) => r.coll === c.id)))}</span>
            </button>
          );
        })}
        <button className="fab" onClick={() => setDialog({})} aria-label={t("Nueva colección")}>+</button>
        {dialogEl}
      </div>
    );
  }

  // ---------- Móvil: dentro de una colección ----------
  if (phone) {
    const others = collections.filter((c) => c.id !== active);
    const act = (f: () => void) => () => { setMMenu(false); f(); };
    return (
      <div className="page m-inside">
        <div className="m-head" style={{ ["--c" as string]: current?.color ?? "var(--line-2)" }}>
          <button className="m-icon" onClick={() => { setInside(false); setSelecting(false); setSel(new Set()); }} aria-label={t("Volver")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <h1>{current?.name ?? t("Toda la colección")}</h1>
          <span className="menu-wrap">
            <button className="m-icon" onClick={() => setMMenu(!mMenu)} aria-expanded={mMenu} aria-label={t("Opciones")}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5h.01M12 12h.01M12 19h.01" /></svg>
            </button>
            {mMenu && (
              <div className="menu" role="menu">
                <button role="menuitem" disabled={!rows.length} onClick={act(copy)}><span>{t("Copiar")}</span><small>{t("Lista en texto")}</small></button>
                <button role="menuitem" disabled={!rows.length} onClick={act(() => download(`${fileName}-${stamp}.txt`, toText(rows), "text/plain"))}><span>TXT</span></button>
                <button role="menuitem" disabled={!rows.length} onClick={act(() => download(`${fileName}-${stamp}.csv`, toCsv(rows), "text/csv"))}><span>CSV</span></button>
                {current && <button role="menuitem" onClick={act(() => setDialog({ edit: current }))}><span>{t("Editar")}</span><small>{t("Nombre, color e imagen")}</small></button>}
                {current && others.length > 0 && <button role="menuitem" onClick={act(() => setMDelete(others[0].id))}><span>{t("Eliminar colección")}</span></button>}
              </div>
            )}
          </span>
        </div>
        {mDelete && current && (
          <div className="notice bad m-del">
            <span>{t("Eliminar {name}. Sus cartas pasan a", { name: quote(current.name) })}</span>
            <select value={mDelete} onChange={(e) => setMDelete(e.target.value)} aria-label={t("Colección donde pasar las cartas")}>
              {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <span className="row">
              <button className="btn btn-sm" onClick={() => setMDelete(null)}>{t("Cancelar")}</button>
              <button className="btn btn-sm btn-danger-solid" onClick={() => {
                const to = mDelete;
                deleteCollection(current.id, to); setInside(false); setMDelete(null);
                notify(t("Colección {name} eliminada; sus cartas están ahora en {to}.", { name: quote(current.name), to: collections.find((x) => x.id === to)?.name ?? "" }));
              }}>{t("Eliminar")}</button>
            </span>
          </div>
        )}
        <FilterBox ctl={ctl} cat={cat} q={q} onQ={setQ} placeholder={t("Nombre o código")} />
        <span className="m-count">{cardsWord(grid.length)}{GAP}{copiesWord(shown.reduce((a, r) => a + r.qty, 0))}{GAP}{eur(value)}</span>
        {!rows.length ? (
          <div className="empty">{active === ALL ? t("Aún no tienes cartas. Ve a {page} y escribe tu primer código, por ejemplo 0704.", { page: quote(t("Añadir cartas")) }) : t("Esta colección está vacía. Añade cartas eligiéndola al guardar, o mueve aquí cartas de otra colección.")}</div>
        ) : (
          <div className="m-grid">
            {grid.map(({ card, qty, foil }) => {
              const val = shown.filter((r) => r.key === card.key).reduce((a, r) => a + (unit(r) ?? 0) * r.qty, 0);
              const on = selecting && sel.has(card.key);
              return (
                <button key={card.key} className={`m-tile${on ? " sel" : ""}`} {...hold(card.key)} onClick={() => selecting ? toggle(card.key) : openCard(card, grid.map((g) => g.card), active === ALL ? undefined : active)}>
                  <span className="m-img">
                    <CardFace card={card} />
                    {looksFoil(card, foil) && <Foil />}
                    {foil > 0 && <FoilTag n={foil} qty={qty} />}
                    <b className="m-q">{qty}</b>
                    {val > 0 && <b className="m-p">{eur(val / qty)}</b>}
                    {on && <span className="m-chk" aria-hidden="true"><Ic n="check" /></span>}
                  </span>
                  <span className="m-code">{card.key}</span>
                </button>
              );
            })}
          </div>
        )}
        {selbarEl}
        {dialogEl}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{t("Colecciones")}</h1></div>
        <button className="btn btn-primary" onClick={() => setDialog({})}>{t("Nueva colección")}</button>
      </div>

      <div className="binders">
        <button className={`binder all${active === ALL ? " on" : ""}`} onClick={() => setActive(ALL)}>
          <div className="b"><span className="n">{t("Todas")}</span><span className="s">{copiesWord(allRows.reduce((a, r) => a + r.qty, 0))}</span></div>
        </button>
        {collections.map((c, i) => (
          <Binder key={c.id} c={c} on={active === c.id} stats={perColl.get(c.id)} onOpen={() => setActive(c.id)}
            index={i} count={collections.length} onMove={(to) => reorderCollection(c.id, to)}
            dragOver={dragOver === i} onDragOverIdx={setDragOver}
            onEdit={() => setDialog({ edit: c })} canDelete={collections.length > 1}
            onDelete={(to) => { deleteCollection(c.id, to); notify(t("Colección {name} eliminada; sus cartas están ahora en {to}.", { name: quote(c.name), to: collections.find((x) => x.id === to)?.name ?? "" })); }}
            others={collections.filter((x) => x.id !== c.id)} />
        ))}
      </div>

      <div className="page-head" style={{ alignItems: "center" }}>
        <h2 style={{ ["--acc" as string]: current?.color }}>{title}</h2>
        <div className="row">
          <span className="muted">{copiesWord(copies)}</span>
          <b className="coll-value">{eur(value)}</b>
          <span className="menu-wrap exp-menu">
            <button className="btn btn-sm" onClick={() => setExporting(!exporting)} aria-expanded={exporting}>{t("Exportar")} <Ic n="down" /></button>
            <div className="menu" role="menu" hidden={!exporting} onClick={() => setExporting(false)}>
              <button role="menuitem" onClick={copy} disabled={!rows.length}>{t("Copiar")}</button>
              <button role="menuitem" onClick={() => download(`${fileName}-${stamp}.txt`, toText(rows), "text/plain")} disabled={!rows.length}>TXT</button>
              <button role="menuitem" onClick={() => download(`${fileName}-${stamp}.csv`, toCsv(rows), "text/csv")} disabled={!rows.length}>CSV</button>
              <BackupControls menu />
            </div>
          </span>
        </div>
      </div>
      <div className="toolbar">
        <div className="row coll-find">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Buscar por nombre o código")} aria-label={t("Buscar")} />
          <button className={`btn btn-sm${ctl.n ? " on" : ""}`} onClick={() => setFiltering(!filtering)} aria-expanded={filtering}>{t("Filtros")}{ctl.n > 0 && ` (${ctl.n})`}</button>
          <select value={ctl.f.sort} onChange={(e) => ctl.set({ sort: e.target.value as SortBy })} aria-label={t("Ordenar")}>
            <option value="">{t("Ordenar")}</option>
            {SORTS.map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}
          </select>
        </div>
        <div className="row">
          <button className={`btn btn-sm${selecting ? " btn-primary" : ""}`} onClick={() => { setSelecting(!selecting); setSel(new Set()); }}>{selecting ? t("Terminar selección") : t("Seleccionar")}</button>
          <ViewToggle view={view} onView={setView} />
        </div>
      </div>
      {filtering && <FilterPanel ctl={ctl} cat={cat} className="coll-filters" sort={false} />}

      {!rows.length ? (
        <div className="empty">{active === ALL ? t("Aún no tienes cartas. Ve a {page} y escribe tu primer código, por ejemplo 0704.", { page: quote(t("Añadir cartas")) }) : t("Esta colección está vacía. Añade cartas eligiéndola al guardar, o mueve aquí cartas de otra colección.")}</div>
      ) : view === "grid" ? (
        <div className="grid">
          {grid.map(({ card, qty, foil, langs }) => (
            <div key={card.key} className={`coll-cell${selecting && sel.has(card.key) ? " sel" : ""}`}>
              <CardTile card={card} qty={qty} foil={foil} onOpen={selecting ? () => toggle(card.key) : (c) => openCard(c, grid.map((g) => g.card), active === ALL ? undefined : active)} quick={!selecting} coll={active === ALL ? undefined : active} />
              {selecting && <span className="sel-chk" aria-hidden="true">{sel.has(card.key) && <Ic n="check" />}</span>}
              <span className="coll-langs">{langs.map(([l, n]) => <span key={l} className="lang">{l} {n}</span>)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="tbl">
          <table>
            <thead><tr>{selecting && <th />}{th("code", t("Código"))}{th("name", t("Nombre"))}{th("lang", t("Idioma"))}{th("foil", t("Foil"), { num: true, right: false })}{active === ALL && th("coll", t("Colección"))}{th("qty", t("Copias"), { num: true })}{th("price", t("Precio"), { num: true })}{th("total", t("Total"), { num: true })}</tr></thead>
            <tbody>
              {listRows.map((r) => {
                const coll = collections.find((c) => c.id === r.coll);
                return (
                  <tr key={r.entry} className={selecting && sel.has(r.key) ? "sel" : ""} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.click(); }} onClick={() => { if (selecting) toggle(r.key); else { const c = cat.byKey.get(r.key); if (c) openCard(c, listRows.map((x) => cat.byKey.get(x.key)).filter((x): x is Card => !!x), active === ALL ? undefined : active); } }}>
                    {selecting && <td><input type="checkbox" readOnly checked={sel.has(r.key)} aria-label={t("Seleccionar {name}", { name: r.name })} /></td>}
                    <td className="n">{r.key}</td>
                    <td>{cat.byKey.get(r.key) ? <HoverName card={cat.byKey.get(r.key)!} /> : r.name}</td>
                    <td><span className="lang">{r.lang}</span></td><td>{r.foil && <FoilTag />}</td>
                    {active === ALL && <td><span className="coll-pill" style={{ ["--c" as string]: coll?.color }}>{coll?.name ?? "—"}</span></td>}
                    <td className="n r">{r.qty}</td>
                    <td className="n r">{eur(unit(r))}</td>
                    <td className="n r">{unit(r) != null ? eur((unit(r) ?? 0) * r.qty) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {selbarEl}
      {dialogEl}
    </div>
  );
}

const DRAG_TYPE = "application/x-bulky-collection";

function Binder({ c, on, stats, onOpen, onEdit, onDelete, canDelete, others, index, count, onMove, dragOver, onDragOverIdx }: {
  c: Collection; on: boolean; stats?: { copies: number; cards: Set<string> }; onOpen: () => void; onEdit: () => void;
  onDelete: (moveTo: string) => void; canDelete: boolean; others: Collection[];
  index: number; count: number; onMove: (toIndex: number) => void; dragOver: boolean; onDragOverIdx: (i: number | null) => void;
}) {
  const reorder = useStore((s) => s.reorderCollection);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [to, setTo] = useState(others[0]?.id ?? "");
  useEffect(() => {
    if (!menu) return;
    const close = () => { setMenu(false); setConfirm(false); };
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menu]);
  return (
    <div className={`binder${on ? " on" : ""}${c.image ? "" : " plain"}${dragging ? " dragging" : ""}${dragOver ? " drop" : ""}`} style={binderStyle(c)} role="button" tabIndex={0}
      onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()}
      title={t("Arrastra para cambiarla de sitio")}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, c.id); e.dataTransfer.effectAllowed = "move"; setDragging(true); }}
      onDragEnd={() => { setDragging(false); onDragOverIdx(null); }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; onDragOverIdx(index); } }}
      onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData(DRAG_TYPE); if (id && id !== c.id) reorder(id, index); onDragOverIdx(null); }}>
      <span className="menu-wrap bmenu" onClick={(e) => e.stopPropagation()}>
        <button className="dots light" aria-label={t("Opciones de {name}", { name: c.name })} onClick={() => { setMenu(!menu); setConfirm(false); }}>⋮</button>
        {menu && (
          <div className="menu" role="menu">
            <button role="menuitem" onClick={() => { setMenu(false); onEdit(); }}><span>{t("Editar")}</span><small>{t("Nombre, color e imagen")}</small></button>
            {index > 0 && <button role="menuitem" onClick={() => { setMenu(false); onMove(index - 1); }}><span>{t("Mover a la izquierda")}</span></button>}
            {index < count - 1 && <button role="menuitem" onClick={() => { setMenu(false); onMove(index + 1); }}><span>{t("Mover a la derecha")}</span></button>}
            {canDelete && (confirm ? (
              <div className="menu-confirm">
                <span className="lbl">{t("Sus cartas pasan a")}</span>
                <select value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("Colección donde pasar las cartas")}>
                  {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                <button className="btn btn-sm btn-danger" onClick={() => { setMenu(false); onDelete(to); }}>{t("Eliminar colección")}</button>
              </div>
            ) : (
              <button role="menuitem" className="danger" onClick={() => setConfirm(true)}><span>{t("Eliminar")}</span><small>{t("Tus cartas no se pierden")}</small></button>
            ))}
          </div>
        )}
      </span>
      <div className="b"><span className="n">{c.name}</span><span className="s">{copiesWord(stats?.copies ?? 0)}</span></div>
    </div>
  );
}
