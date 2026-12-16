import { canAutoFocus } from "../core/platform";
import { usePhone } from "../ui/usePhone";
import { FilterBox, useCardFilter } from "../ui/CardFilters";
import { matches, sortItems } from "../core/cardFilter";
import { useEffect, useMemo, useState } from "react";
import type { Catalog } from "../core/catalog";
import { norm } from "../core/catalog";
import type { Card } from "../core/types";
import { parseEntryKey, useStore } from "../core/store";
import { eur, priceOf, usePriceProfile, usePrices } from "../core/prices";
import { encodeShare, roundUp, shareImage, toShort, type SaleItem, type SaleList, type SharePayload } from "../core/sales";
import { shareUrl } from "../core/web";
import { HoverName, useCardSrc } from "../ui/CardTile";
import { SharePage } from "../ui/SharePage";
import { t, locale } from "../core/i18n";

const newList = (n: number): SaleList => ({ id: crypto.randomUUID(), name: t("Lista de venta {n}", { n }), round: 0, items: [], createdAt: Date.now(), updatedAt: Date.now() });

/** Precio final de una copia: el tuyo o el de Cardmarket, redondeado según la lista. */
export function useSalePricing() {
  const map = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const market = (it: SaleItem) => priceOf(map.get(it.cardKey), profile, it.foil);
  const final = (it: SaleItem, round: number) => roundUp(it.price ?? market(it) ?? 0, round);
  return { market, final };
}

export function SalesView({ cat, openCard }: { cat: Catalog; openCard: (c: Card, list?: Card[], coll?: string) => void }) {
  const lists = useStore((s) => s.saleLists);
  const saveSaleList = useStore((s) => s.saveSaleList);
  const [openId, setOpenId] = useState<string | null>(null);
  const { final } = useSalePricing();
  const list = lists.find((l) => l.id === openId);

  if (list) return <SaleEditor key={list.id} cat={cat} list={list} openCard={openCard} onBack={() => setOpenId(null)} />;

  const create = () => { const l = newList(lists.length + 1); saveSaleList(l); setOpenId(l.id); };
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{t("Ventas")}</h1></div>
        <button className="btn btn-primary hide-phone" onClick={create}>{t("Nueva lista")}</button>
      </div>
      <button className="fab show-phone" onClick={create} aria-label={t("Nueva lista")}>+</button>
      {!lists.length && <div className="empty">{t("Aún no tienes listas. Crea una, o selecciona cartas en Colecciones y pulsa \"Añadir a una lista de venta\".")}</div>}
      <div className="sale-lists">
        {lists.map((l) => {
          const total = l.items.reduce((a, it) => a + final(it, l.round) * it.qty, 0);
          const copies = l.items.reduce((a, it) => a + it.qty, 0);
          const first = l.items.map((it) => cat.byKey.get(it.cardKey)).find(Boolean);
          return (
            <button key={l.id} className="sale-tile" onClick={() => setOpenId(l.id)}>
              <span className="st-thumbs">{l.items.slice(0, 4).map((it) => <Thumb key={it.id} card={cat.byKey.get(it.cardKey)} />)}{!first && <span className="st-empty" aria-label={t("Vacía")} />}</span>
              <span className="st-body">
                <b>{l.name}</b>
                <span className="muted mono">{copies === 1 ? t("{n} carta", { n: copies }) : t("{n} cartas", { n: copies })} · {new Date(l.updatedAt).toLocaleDateString(locale())}</span>
              </span>
              <span className="st-total">{eur(total)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Thumb({ card }: { card?: Card }) {
  return card ? <ThumbImg card={card} /> : null;
}
function ThumbImg({ card }: { card: Card }) {
  const src = useCardSrc(card, 160);
  return src ? <img src={src} alt="" /> : null;
}

function SaleEditor({ cat, list, openCard, onBack }: { cat: Catalog; list: SaleList; openCard: (c: Card, list?: Card[], coll?: string) => void; onBack: () => void }) {
  const saveSaleList = useStore((s) => s.saveSaleList);
  const deleteSaleList = useStore((s) => s.deleteSaleList);
  const removeFromSale = useStore((s) => s.removeFromSale);
  const setSaleQty = useStore((s) => s.setSaleQty);
  const collections = useStore((s) => s.collections);
  const { market, final } = useSalePricing();
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<SharePayload | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const phone = usePhone();
  const [mMenu, setMMenu] = useState(false);
  useEffect(() => {
    if (!mMenu) return;
    const close = (e: Event) => { if (!(e.target as Element).closest?.(".m-head .menu-wrap")) setMMenu(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [mMenu]);

  // Filtros: solo cambian lo que se ve; el total y el enlace siguen siendo de la lista entera
  const [q, setQ] = useState("");
  const items = useMemo(() => list.items.map((it) => ({ it, card: cat.byKey.get(it.cardKey), lang: it.lang, foil: it.foil })), [list.items, cat]);
  const ctl = useCardFilter(items);
  const nq = norm(q);
  const shown = sortItems(items.filter((x) => matches(ctl.f, x) && (!nq || norm(`${x.card?.name ?? ""} ${x.it.cardKey}`).includes(nq))), ctl.f.sort,
    { name: (x) => x.card?.name ?? x.it.cardKey, price: (x) => final(x.it, list.round) || null, qty: (x) => x.it.qty }).map((x) => x.it);
  const filterEl = list.items.length > 0 && <FilterBox ctl={ctl} cat={cat} q={q} onQ={setQ} placeholder={t("Buscar en esta lista")} />;
  const noneEl = list.items.length > 0 && !shown.length && <div className="empty">{t("No hay cartas que coincidan.")}</div>;

  const total = list.items.reduce((a, it) => a + final(it, list.round) * it.qty, 0);
  const copies = list.items.reduce((a, it) => a + it.qty, 0);
  const setItem = (id: string, patch: Partial<SaleItem>) => saveSaleList({ ...list, items: list.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const flash = (text: string) => { setMsg(text); setTimeout(() => setMsg(null), 3000); };

  const payload = async (): Promise<SharePayload> => ({
    v: 1, n: list.name, d: new Date().toISOString(),
    r: list.items.map((it) => {
      const c = cat.byKey.get(it.cardKey);
      return [it.cardKey, c?.name ?? it.cardKey, shareImage(c?.image ?? null), it.lang, it.foil ? 1 : 0, it.qty, final(it, list.round)];
    }),
  });
  // El enlace se regenera cuando cambia la lista: siempre comparte la versión actual.
  useEffect(() => {
    let alive = true;
    if (!list.items.length) { setLink(null); return; }
    payload().then((p) => encodeShare(toShort(p))).then((code) => { if (alive) setLink(shareUrl(code)); });
    return () => { alive = false; };
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps

  const copyLink = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); flash(t("Enlace copiado. Quien lo abra verá la lista tal y como está ahora.")); }
    catch { flash(t("No se pudo copiar el enlace.")); }
  };

  const rowsEl = !list.items.length ? <div className="empty">{t("La lista está vacía. Añade cartas de tus colecciones.")}</div> : (
            <div className="sale-rows">
              {shown.map((it) => {
                const c = cat.byKey.get(it.cardKey);
                const coll = collections.find((x) => x.id === it.fromColl);
                const m = market(it);
                return (
                  <div key={it.id} className="sale-row">
                    {c ? <SaleThumb card={c} /> : <span className="sale-thumb" />}
                    <div className="sr-main">
                      <span className="sr-name" onClick={() => c && openCard(c)}>{c ? <HoverName card={c} /> : it.cardKey}</span>
                      <span className="sr-sub">{it.cardKey} · {it.lang}{it.foil ? " · foil" : ""} · <span style={{ color: coll?.color }}>●</span> {coll?.name ?? "—"}</span>
                    </div>
                    <div className="sr-qty" aria-label={t("Copias")}>
                      <button onClick={() => setSaleQty(list.id, it.id, it.qty - 1)} disabled={it.qty <= 1} aria-label={t("Una copia menos")}>−</button>
                      <span>{it.qty}</span>
                      <button onClick={() => setSaleQty(list.id, it.id, it.qty + 1)} aria-label={t("Una copia más")}>+</button>
                    </div>
                    <div className="sr-price">
                      <PriceInput value={it.price} auto={m ?? 0} round={list.round} onChange={(v) => setItem(it.id, { price: v })} />
                      <span className="sr-hint">{it.price != null ? `Cardmarket ${eur(m)}` : "Cardmarket"}</span>
                    </div>
                    <div className="sr-actions">
                      <button className="sr-sold" title={t("Quita la carta de la lista y de tu colección")} onClick={() => { removeFromSale(list.id, it.id, "sold"); flash(t("{name} marcada como vendida.", { name: c?.name ?? it.cardKey })); }}>{t("Vendida")}</button>
                      <button className="sr-x" title={t("Quitar de la lista y devolver a su colección")} aria-label={t("Quitar de la lista")} onClick={() => removeFromSale(list.id, it.id, "return")}>✕</button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
  const previewEl = preview && (
    <div className="overlay" onClick={() => setPreview(null)} role="presentation">
      <div className="preview-wrap" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head" style={{ marginBottom: 8 }}><span className="lbl" style={{ color: "#fff" }}>{t("Vista previa del enlace")}</span><button className="btn btn-sm" onClick={() => setPreview(null)} aria-label={t("Cerrar vista previa")}>✕</button></div>
        <SharePage data={preview} />
      </div>
    </div>
  );

  // ---------- Móvil ----------
  if (phone) {
    const act = (f: () => void) => () => { setMMenu(false); f(); };
    // Secciones por colección de origen, como en ManaBox
    const groups = new Map<string, SaleItem[]>();
    for (const it of shown) groups.set(it.fromColl ?? "", [...(groups.get(it.fromColl ?? "") ?? []), it]);
    const allCards = shown.map((it) => cat.byKey.get(it.cardKey)).filter((c): c is Card => !!c);
    return (
      <div className="page m-sale">
        <div className="m-head m-deck-head">
          <button className="m-icon" onClick={onBack} aria-label={t("Mis listas")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
          <div className="m-dh-mid">
            <input className="m-title-in" value={list.name} onChange={(e) => saveSaleList({ ...list, name: e.target.value })} aria-label={t("Nombre de la lista")} />
            <span className="m-dh-sub">{copies === 1 ? t("{n} carta", { n: copies }) : t("{n} cartas", { n: copies })} · <b className="mono">{eur(total)}</b>{list.round ? <span>· {t("redondeado")}</span> : null}</span>
          </div>
          <span className="menu-wrap">
            <button className="m-icon" onClick={() => setMMenu(!mMenu)} aria-expanded={mMenu} aria-label={t("Opciones")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5h.01M12 12h.01M12 19h.01" /></svg></button>
            {mMenu && (
              <div className="menu" role="menu">
                <button role="menuitem" disabled={!link} onClick={act(copyLink)}><span>{t("Copiar enlace")}</span></button>
                <button role="menuitem" disabled={!list.items.length} onClick={act(async () => setPreview(await payload()))}><span>{t("Ver como el comprador")}</span></button>
                <button role="menuitem" onClick={act(() => saveSaleList({ ...list, round: list.round ? 0 : 1 }))}><span>{list.round ? t("No redondear precios") : t("Redondear precios")}</span></button>
                <button role="menuitem" onClick={act(() => saveSaleList({ ...list, items: list.items.map((x) => ({ ...x, price: null })) }))}><span>{t("Volver a precios de Cardmarket")}</span></button>
                <button role="menuitem" className="danger" onClick={act(() => setConfirmDel(true))}><span>{t("Eliminar lista")}</span><small>{t("Las cartas vuelven a su colección.")}</small></button>
              </div>
            )}
          </span>
        </div>
        {confirmDel && (
          <div className="notice bad m-del">
            <span>{t("Las cartas vuelven a su colección.")}</span>
            <span className="row"><button className="btn btn-sm" onClick={() => setConfirmDel(false)}>{t("Cancelar")}</button><button className="btn btn-sm btn-danger-solid" onClick={() => { deleteSaleList(list.id); onBack(); }}>{t("Eliminar lista")}</button></span>
          </div>
        )}
        <button className="m-addbar" onClick={() => setAdding(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          {t("Añade cartas de tus colecciones")}
        </button>
        {!list.items.length && <div className="empty">{t("La lista está vacía. Añade cartas de tus colecciones.")}</div>}
        {filterEl}
        {noneEl}
        <div className="m-deck-list">
          {[...groups].map(([cid, items]) => {
            const coll = collections.find((x) => x.id === cid);
            const n = items.reduce((a, it) => a + it.qty, 0);
            const sub = items.reduce((a, it) => a + final(it, list.round) * it.qty, 0);
            return (
              <section key={cid} className="m-dsec">
                <div className="m-dsec-h" style={{ ["--c" as string]: coll?.color }}>
                  <b className="m-coll-dot">{coll?.name ?? "—"}</b>
                  <span>{n === 1 ? t("1 carta") : t("{n} cartas", { n })}<br />{eur(sub)}</span>
                </div>
                {items.map((it) => {
                  const c = cat.byKey.get(it.cardKey);
                  const m = market(it);
                  return (
                    <div key={it.id} className="m-drow m-srow">
                      {c ? <SalePhoneThumb card={c} price={final(it, list.round)} onOpen={() => openCard(c, allCards)} /> : <span className="m-dthumb" />}
                      <div className="m-dinfo">
                        <button className="m-dname" onClick={() => c && openCard(c, allCards)}>{c?.name ?? it.cardKey}</button>
                        <span className="m-dmeta m-smeta">{it.cardKey} · {it.lang}{it.foil ? " · foil" : ""}</span>
                        <span className="m-dmeta">
                          <PriceInput value={it.price} auto={m ?? 0} round={list.round} onChange={(v) => setItem(it.id, { price: v })} />
                          <span className="m-smeta">€{it.price != null && m ? ` · CM ${eur(m)}` : ""}</span>
                        </span>
                      </div>
                      <div className="m-sright">
                        <span className="m-dstep">
                          <button onClick={() => setSaleQty(list.id, it.id, it.qty - 1)} disabled={it.qty <= 1} aria-label={t("Una copia menos")}>−</button>
                          <b>{it.qty}</b>
                          <button onClick={() => setSaleQty(list.id, it.id, it.qty + 1)} aria-label={t("Una copia más")}>+</button>
                        </span>
                        <span className="m-sacts">
                          <button className="m-sold" title={t("Quita la carta de la lista y de tu colección")} onClick={() => { removeFromSale(list.id, it.id, "sold"); flash(t("{name} marcada como vendida.", { name: c?.name ?? it.cardKey })); }}>{t("Vendida")}</button>
                          <button className="m-sx" title={t("Quitar de la lista y devolver a su colección")} aria-label={t("Quitar de la lista")} onClick={() => removeFromSale(list.id, it.id, "return")}>✕</button>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
        {msg && <div className="notice m-flash m-flash-hi">{msg}</div>}
        {list.items.length > 0 && (
          <button className="m-sharebar" disabled={!link} onClick={copyLink}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
            {t("Copiar enlace")} · {eur(total)}
          </button>
        )}
        {adding && <AddFromCollection cat={cat} listId={list.id} onClose={() => setAdding(false)} />}
        {previewEl}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="sale-head">
        <button className="btn btn-sm btn-quiet" onClick={onBack}>← {t("Mis listas")}</button>
        <input className="deck-name" value={list.name} onChange={(e) => saveSaleList({ ...list, name: e.target.value })} aria-label={t("Nombre de la lista")} />
        <span className="muted mono">{copies === 1 ? t("{n} carta", { n: copies }) : t("{n} cartas", { n: copies })}</span>
        <span style={{ marginLeft: "auto" }} className="row">
          {confirmDel
            ? <><span className="muted">{t("Las cartas vuelven a su colección.")}</span><button className="btn btn-sm btn-danger" onClick={() => { deleteSaleList(list.id); onBack(); }}>{t("Eliminar lista")}</button><button className="btn btn-sm" onClick={() => setConfirmDel(false)}>{t("No")}</button></>
            : <button className="btn btn-sm btn-quiet" onClick={() => setConfirmDel(true)}>{t("Eliminar lista")}</button>}
        </span>
      </div>
      {msg && <div className="notice">{msg}</div>}

      <div className="sale-layout">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          <div className="row">
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>+ {t("Añadir cartas de mis colecciones")}</button>
          </div>
          {filterEl}
          {noneEl || rowsEl}
        </div>

        <aside className="panel-box sale-panel">
          <div className="field">
            <span className="lbl">{t("Precios")}</span>
            <button className="btn btn-sm" onClick={() => saveSaleList({ ...list, items: list.items.map((x) => ({ ...x, price: null })) })}>{t("Volver a precios de Cardmarket")}</button>
            <span className="hint">{t("Escribe tu precio en cualquier carta; si lo borras vuelve al de Cardmarket.")}</span>
          </div>
          <div className="field">
            <span className="lbl">{t("Redondear precios")}</span>
            <div className="toggle" role="group" aria-label={t("Redondear precios")}>
              <button aria-pressed={!list.round} onClick={() => saveSaleList({ ...list, round: 0 })}>{t("No")}</button>
              <button aria-pressed={!!list.round} onClick={() => saveSaleList({ ...list, round: 1 })}>{t("Sí")}</button>
            </div>
          </div>
          <div className="field"><span className="lbl">{t("Total")}</span><span className="sale-total">{eur(total)}</span></div>
          <div className="field">
            <span className="lbl">{t("Enlace para compartir")}</span>
            {link ? <><div className="link-box">{link.length > 90 ? `${link.slice(0, 60)}…${link.slice(-20)}` : link}</div><button className="btn btn-sm btn-primary" onClick={copyLink}>{t("Copiar enlace")}</button></>
              : <span className="hint">{t("Añade cartas para crear el enlace.")}</span>}
            <button className="btn btn-sm" disabled={!list.items.length} onClick={async () => setPreview(await payload())}>{t("Ver como el comprador")}</button>
          </div>
        </aside>
      </div>

      {adding && <AddFromCollection cat={cat} listId={list.id} onClose={() => setAdding(false)} />}
      {previewEl}
    </div>
  );
}

function SalePhoneThumb({ card, price, onOpen }: { card: Card; price: number; onOpen: () => void }) {
  const src = useCardSrc(card, 220);
  return (
    <button className="m-dthumb" onClick={onOpen} aria-label={card.name} style={{ backgroundImage: src ? `url("${src}")` : undefined }}>
      {price > 0 && <span>{eur(price)}</span>}
    </button>
  );
}

function SaleThumb({ card }: { card: Card }) {
  const src = useCardSrc(card, 120);
  return <span className="sale-thumb">{src && <img src={src} alt="" />}</span>;
}

/** Campo de precio: vacío = precio de Cardmarket (se muestra en gris). */
function PriceInput({ value, auto, round, onChange }: { value: number | null; auto: number; round: number; onChange: (v: number | null) => void }) {
  const fmt = (v: number) => v.toFixed(2).replace(".", ",");
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  // Sin editar se ve el precio final (ya redondeado); al editar, el que escribiste.
  const shown = value != null ? fmt(roundUp(value, round)) : "";
  const commit = () => {
    setEditing(false);
    const raw = text.trim().replace(",", ".");
    if (!raw) { onChange(null); return; }
    const v = Number(raw);
    if (Number.isFinite(v) && v >= 0) onChange(Math.round(v * 100) / 100);
  };
  return (
    <input className={`price-in${value != null ? " custom" : ""}`} value={editing ? text : shown} placeholder={fmt(roundUp(auto, round))} inputMode="decimal"
      onFocus={() => { setEditing(true); setText(value != null ? fmt(value) : ""); }}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} aria-label={t("Tu precio")} />
  );
}

/** Ventana para elegir cartas de tus colecciones y pasarlas a la lista. */
export function AddFromCollection({ cat, listId, onClose, preselect }: { cat: Catalog; listId: string; onClose: () => void; preselect?: { entry: string; qty: number }[] }) {
  const entries = useStore((s) => s.entries);
  const collections = useStore((s) => s.collections);
  const addToSale = useStore((s) => s.addToSale);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<string, number>>(() => Object.fromEntries((preselect ?? []).map((p) => [p.entry, p.qty])));
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const items = useMemo(() => Object.entries(entries).map(([entry, qty]) => {
    const p = parseEntryKey(entry);
    return { entry, qty, ...p, card: cat.byKey.get(p.cardKey) };
  }).filter((r) => r.card), [entries, cat]);
  const ctl = useCardFilter(items);
  const priceMap = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const rows = useMemo(() => {
    const nq = norm(q);
    const found = items.filter((r) => matches(ctl.f, r) && (!nq || norm(`${r.card!.name} ${r.cardKey}`).includes(nq)));
    return sortItems(found, ctl.f.sort || "name", { name: (r) => r.card!.name, price: (r) => priceOf(priceMap.get(r.cardKey), profile, r.foil), qty: (r) => r.qty }).slice(0, 200);
  }, [items, q, ctl.f, priceMap, profile]);
  const n = Object.values(picked).reduce((a, b) => a + b, 0);
  const confirm = () => { addToSale(listId, Object.entries(picked).filter(([, v]) => v > 0).map(([entry, qty]) => ({ entry, qty }))); onClose(); };

  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="modal" style={{ width: "min(720px, 100%)" }} role="dialog" aria-modal="true" aria-labelledby="afc-t" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2 id="afc-t">{t("Añadir a la lista")}</h2><button className="btn btn-quiet btn-sm close-x" onClick={onClose} aria-label={t("Cerrar")}>✕</button></div>
        <FilterBox ctl={ctl} cat={cat} q={q} onQ={setQ} placeholder={t("Buscar en tus colecciones")} autoFocus={canAutoFocus()} />
        <div className="afc-list">
          {!rows.length && <div className="empty" style={{ padding: 12 }}>{t("No hay cartas que coincidan.")}</div>}
          {rows.map((r) => {
            const coll = collections.find((c) => c.id === r.coll);
            const v = picked[r.entry] ?? 0;
            return (
              <div key={r.entry} className={`afc-row${v ? " on" : ""}`} role="checkbox" aria-checked={v > 0} tabIndex={0}
                onClick={() => setPicked((p) => ({ ...p, [r.entry]: v ? 0 : r.qty }))}
                onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setPicked((p) => ({ ...p, [r.entry]: v ? 0 : r.qty })); } }}>
                <span className="afc-check" aria-hidden="true">{v ? "✓" : ""}</span>
                <span className="afc-main">
                  <span className="nm">{r.card!.name}</span>
                  <span className="afc-sub">{r.cardKey} · {r.lang}{r.foil ? " · foil" : ""} · <span style={{ color: coll?.color }}>●</span> {coll?.name}</span>
                </span>
                {v ? (
                  <span className="afc-qty" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => setPicked((p) => ({ ...p, [r.entry]: Math.max(0, v - 1) }))} aria-label={t("Una menos")}>−</button>
                    <span>{t("{n} de {total}", { n: v, total: r.qty })}</span>
                    <button onClick={() => setPicked((p) => ({ ...p, [r.entry]: Math.min(r.qty, v + 1) }))} disabled={v >= r.qty} aria-label={t("Una más")}>+</button>
                  </span>
                ) : <span className="afc-have">{r.qty === 1 ? t("{n} copia", { n: r.qty }) : t("{n} copias", { n: r.qty })}</span>}
              </div>
            );
          })}
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>{t("Cancelar")}</button>
          <button className="btn btn-primary" disabled={!n} onClick={confirm}>{n === 1 ? t("Añadir {n} copia", { n }) : t("Añadir {n} copias", { n })}</button>
        </div>
      </div>
    </div>
  );
}
