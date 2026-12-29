import { useEffect, useRef, useState } from "react";
import { usePhone } from "./usePhone";
import type { Card, Lang } from "../core/types";
import { LANGS } from "../core/types";
import { cardImage } from "../core/catalog";
import { entryKey, parseEntryKey, useStore } from "../core/store";
import { PROFILES, eur, priceOf, usePriceProfile, usePrices } from "../core/prices";
import { CardFace, FoilTag, domainColor, quickAdd } from "./CardTile";
import { Foil, looksFoil, useTilt } from "./Foil";
import { isBanned } from "../core/bans";
import { t } from "../core/i18n";
import { CHAMPION_UNIT, CardText, DOMAIN_ES, Energy, Might, Power, Rarity, Runes, TYPE_ES, VARIANT_ES, RARITY_ES, GAP, Ic } from "./icons";

/**
 * Ficha de una carta. En el móvil: la carta grande (se pasa a la anterior o la siguiente deslizando)
 * y un panel abajo con tus copias, el precio y botones; "Detalles" despliega la ficha completa.
 * En el PC se pasa de una a otra con las flechas de los lados o las del teclado.
 * list: las cartas que se veían al abrirla, para poder pasar de una a otra.
 */
export function CardDialog({ card, onClose, list, onNav, coll }: { card: Card; onClose: () => void; list?: Card[]; onNav?: (c: Card) => void; coll?: string }) {
  const phone = usePhone();
  const [details, setDetails] = useState(false);
  const entries = useStore((s) => s.entries);
  const setQty = useStore((s) => s.setQty);
  const custom = useStore((s) => s.cardImages[card.key]);

  const { i, prev, next } = around(card, list);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      // En un desplegable o una casilla las flechas son suyas
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.target as Element | null)?.closest?.("input, select, textarea")) return;
      const to = e.key === "ArrowLeft" ? prev : e.key === "ArrowRight" ? next : null;
      if (to) { e.preventDefault(); onNav?.(to); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onNav, prev, next]);

  const collections = useStore((s) => s.collections);
  const lastCollection = useStore((s) => s.lastCollection);
  const moveEntries = useStore((s) => s.moveEntries);
  const [addLang, setAddLang] = useState<Lang>(() => useStore.getState().lastLang);
  const [addFoil, setAddFoil] = useState(false);
  const [addColl, setAddColl] = useState(collections.some((c) => c.id === lastCollection) ? lastCollection : collections[0]?.id);
  // Copias de esta carta, una línea por colección + idioma + foil
  const mine = Object.entries(entries)
    .map(([k, q]) => ({ k, q, ...parseEntryKey(k) }))
    .filter((e) => e.cardKey === card.key && e.q > 0)
    .sort((a, b) => collections.findIndex((c) => c.id === a.coll) - collections.findIndex((c) => c.id === b.coll) || a.lang.localeCompare(b.lang));
  const total = mine.reduce((a, e) => a + e.q, 0);
  const foil = looksFoil(card, mine.filter((e) => e.foil).length);
  const price = usePrices((s) => s.map.get(card.key));
  const profile = usePriceProfile();
  const myValue = mine.reduce((a, e) => a + (priceOf(price, profile, e.foil) ?? 0) * e.q, 0);
  const addOne = () => { const k = entryKey(card.key, addLang, addFoil, addColl); setQty(k, (entries[k] ?? 0) + 1); };

  const big = custom ?? cardImage(card, 600);
  const info = (
    <>
          <dl className="facts">
            <div><dt>{t("Tipo")}</dt><dd>{card.supertype === "champion" && card.type !== "legend" ? t(CHAMPION_UNIT) : TYPE_ES[card.type] ? t(TYPE_ES[card.type]) : card.type}</dd></div>
            {card.energy != null && <div><dt>{t("Coste")}</dt><dd><Energy value={card.energy} />{card.power ? <Power value={card.power} d={card.domains[0]} /> : null}</dd></div>}
            {card.might != null && <div><dt>{t("Fuerza")}</dt><dd><Might value={card.might} /></dd></div>}
            {card.domains.length > 0 && <div><dt>{t("Dominio")}</dt><dd><Runes ds={card.domains} size="" /><span>{card.domains.map((d) => t(DOMAIN_ES[d])).join(GAP)}</span></dd></div>}
            {card.rarity && RARITY_ES[card.rarity] && <div><dt>{t("Rareza")}</dt><dd><Rarity r={card.rarity} />{t(RARITY_ES[card.rarity])}</dd></div>}
            {card.player && <div><dt>{t("Jugador")}</dt><dd>{card.player}</dd></div>}
          </dl>
          {card.text && <div className="text"><CardText text={card.text} /></div>}
          <div className="field">
            <span className="lbl">Cardmarket</span>
            {price ? (
              <div className="price-grid">
                <span />{PROFILES.map((p) => <span key={p.id} className={`h${p.id === profile ? " on" : ""}`}>{t(p.label)}</span>)}
                <span className="muted">{t("Normal")}</span>{PROFILES.map((p) => <span key={p.id} className={`mono${p.id === profile ? " on" : ""}`}>{eur(price[p.id] || null)}</span>)}
                <span className="muted">{t("Foil")}</span>{PROFILES.map((p) => <span key={p.id} className={`mono${p.id === profile ? " on" : ""}`}>{eur(price[`${p.id}F` as const] || null)}</span>)}
              </div>
            ) : <span className="muted">{t("Sin precio en Cardmarket.")}</span>}
            {total > 0 && price && <span className="hint">{total === 1 ? t("Tu copia vale {v}.", { v: eur(myValue) }) : t("Tus {n} copias valen {v}.", { n: total, v: eur(myValue) })}</span>}
          </div>
          {/* En el móvil las copias se cambian con Añadir y Quitar */}
          {!phone && (
          <div className="field">
            <span className="lbl">{t("Mis copias ({n})", { n: total })}</span>
            {!mine.length && <span className="muted">{t("Aún no la tienes.")}</span>}
            <div className="copies4">
              {mine.map((e) => {
                const coll = collections.find((c) => c.id === e.coll);
                return (
                  <div key={e.k} style={{ display: "contents" }}>
                    <span className="coll-pill" style={{ ["--c" as string]: coll?.color }}>{coll?.name ?? "—"}</span>
                    <span className="row" style={{ gap: 6 }}><span className="lang">{e.lang}</span>{e.foil && <FoilTag />}</span>
                    <select value={e.coll} onChange={(ev) => moveEntries([{ key: e.k }], ev.target.value)} aria-label={t("Mover a otra colección")} title={t("Mover a otra colección")}>
                      {collections.map((c) => <option key={c.id} value={c.id}>{c.id === e.coll ? t("Mover a…") : c.name}</option>)}
                    </select>
                    <span className="stepper">
                      <button onClick={() => setQty(e.k, e.q - 1)} aria-label={t("Quitar una copia {lang}", { lang: e.lang })}>−</button>
                      <span>{e.q}</span>
                      <button onClick={() => setQty(e.k, e.q + 1)} aria-label={t("Añadir una copia {lang}", { lang: e.lang })}>+</button>
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="add-copy">
              <span className="lbl">{t("Añadir copia")}</span>
              <select value={addLang} onChange={(e) => setAddLang(e.target.value as Lang)} aria-label={t("Idioma")}>{LANGS.map((l) => <option key={l}>{l}</option>)}</select>
              <label className="row" style={{ gap: 4, fontSize: ".84rem" }}><input type="checkbox" checked={addFoil} onChange={(e) => setAddFoil(e.target.checked)} /> {t("Foil")}</label>
              <select value={addColl} onChange={(e) => setAddColl(e.target.value)} aria-label={t("Colección")}>{collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <button className="btn btn-sm btn-primary" onClick={addOne}>+ 1</button>
            </div>
          </div>
          )}
          {card.artist && <span className="hint">{t("Ilustración: {artist}", { artist: card.artist })}</span>}
    </>
  );

  if (phone) return (
    <PhoneCard card={card} foil={foil} list={list} onNav={(c) => { setDetails(false); onNav?.(c); }} onClose={onClose}>
      <div className="mc-sum">
        <h2>{card.name}</h2>
        <span className="mc-set">{card.key}{card.rarity && RARITY_ES[card.rarity] ? <>{GAP}<Rarity r={card.rarity} />{t(RARITY_ES[card.rarity])}</> : null}</span>
        {isBanned(card) && <span className="ban-tag inline">{t("Prohibida en Construido")}</span>}
        <div className="mc-chips">
          {mine.length ? mine.map((e) => {
            const coll = collections.find((c) => c.id === e.coll);
            return (
              <span key={e.k} className="mc-chip">
                <b>{e.q}×</b><span className="lang">{e.lang}</span>{e.foil && <FoilTag />}
                <i style={{ background: coll?.color }} />{coll?.name ?? "—"}
              </span>
            );
          }) : <span className="muted">{t("Aún no la tienes.")}</span>}
        </div>
        <span className="mc-price">
          {price ? <><b>{t(PROFILES.find((p) => p.id === profile)!.label)}</b> {eur(priceOf(price, profile))}{priceOf(price, profile, true) != null && <span className="muted">{GAP}{t("Foil")} {eur(priceOf(price, profile, true))}</span>}</>
            : <span className="muted">{t("Sin precio en Cardmarket.")}</span>}
        </span>
      </div>
      <div className="mc-actions">
        {/* Como los botones − + de las cartas: en la colección abierta o donde ya está la carta; si es nueva, pregunta */}
        <button onClick={() => quickAdd(card, 1, coll)} aria-label={t("Añadir una copia")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span>{t("Añadir")}</span></button>
        <button onClick={() => quickAdd(card, -1, coll)} disabled={coll ? !mine.some((e) => e.coll === coll) : !total} aria-label={t("Quitar una copia")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg><span>{t("Quitar")}</span></button>
        <button onClick={() => setDetails(!details)} aria-expanded={details}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v6M12 7.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" /></svg><span>{t("Detalles")}</span></button>
        <button onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg><span>{t("Cerrar")}</span></button>
      </div>
      {details && <div className="mc-details" style={{ ["--c" as string]: domainColor(card) }}>{info}</div>}
    </PhoneCard>
  );

  return (
    <div className={`overlay${prev || next ? " has-nav" : ""}`} onClick={onClose} role="presentation">
      {(prev || next) && (
        <>
          <button className="dlg-nav l" disabled={!prev} onClick={(e) => { e.stopPropagation(); if (prev) onNav?.(prev); }} aria-label={t("Carta anterior")} title={t("Carta anterior")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
          <button className="dlg-nav r" disabled={!next} onClick={(e) => { e.stopPropagation(); if (next) onNav?.(next); }} aria-label={t("Carta siguiente")} title={t("Carta siguiente")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
        </>
      )}
      <div className={`dialog${card.landscape ? " land" : ""}`} role="dialog" aria-modal="true" aria-label={card.name} style={{ ["--c" as string]: domainColor(card) }} onClick={(e) => e.stopPropagation()}>
        <div className="pic">
          {big ? <span className="foil-box"><img src={big} alt={card.name} />{foil && <Foil />}</span> : <CardFace card={card} />}
        </div>
        <div className="body">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <span className="lbl">{card.key}{card.variant !== "normal" ? `${GAP}${VARIANT_ES[card.variant] ? t(VARIANT_ES[card.variant]) : card.variant}` : ""}</span>
              <h2 style={{ marginTop: 4 }}>{card.name}</h2>
              {isBanned(card) && <span className="ban-tag inline" title={t("Lista oficial de Riot")}>{t("Prohibida en Construido")}</span>}
            </div>
            <span className="row" style={{ flexWrap: "nowrap" }}>
              {(prev || next) && <span className="mono muted">{i + 1} / {list!.length}</span>}
              <button className="btn btn-quiet btn-sm" onClick={onClose} aria-label={t("Cerrar")}><Ic n="x" /></button>
            </span>
          </div>
          {info}
        </div>
      </div>
    </div>
  );
}

/** La anterior y la siguiente de la lista. */
function around(card: Card, list?: Card[]) {
  const i = list ? list.findIndex((c) => c.key === card.key) : -1;
  return { i, prev: i > 0 ? list![i - 1] : null, next: i >= 0 && i < list!.length - 1 ? list![i + 1] : null };
}

const imgOf = (c: Card, custom: Record<string, string>) => custom[c.key] ?? cardImage(c, 600);

/** Móvil: carta grande con la anterior y la siguiente asomando; se desliza con el dedo. */
function PhoneCard({ card, foil, list, onNav, onClose, children }: { card: Card; foil: boolean; list?: Card[]; onNav: (c: Card) => void; onClose: () => void; children: React.ReactNode }) {
  const custom = useStore((s) => s.cardImages);
  const { i, prev, next } = around(card, list);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const end = () => {
    if (dx < -50 && next) onNav(next);
    else if (dx > 50 && prev) onNav(prev);
    start.current = null; setDx(0);
  };
  const main = useRef<HTMLDivElement>(null);
  const tilt = useTilt(main, foil);
  const slot = (c: Card | null, isMain = false) => (
    <div className={`mc-slot${isMain ? ` main foil-box${tilt ? "" : " foil-auto"}` : ""}`} ref={isMain ? main : undefined}>
      {c && (imgOf(c, custom) ? <img src={imgOf(c, custom)!} alt={isMain ? c.name : ""} draggable={false}
        onLoad={(e) => e.currentTarget.parentElement?.style.setProperty("--ar", String(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight))} /> : <CardFace card={c} />)}
      {isMain && foil && <Foil />}
    </div>
  );
  return (
    <div className="mcard" role="dialog" aria-modal="true" aria-label={card.name}>
      <div className="mc-top">
        <button onClick={onClose} aria-label={t("Cerrar")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
        {i >= 0 && list!.length > 1 && <span className="mono">{i + 1} / {list!.length}</span>}
      </div>
      <div className="mc-stage"
        onTouchStart={(e) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchMove={(e) => { const s0 = start.current; if (!s0) return; const x = e.touches[0].clientX - s0.x; if (Math.abs(x) > Math.abs(e.touches[0].clientY - s0.y)) setDx(x); }}
        onTouchEnd={end} onTouchCancel={end}>
        <div className="mc-track" style={{ transform: `translateX(calc(-1 * (var(--mc-w) + var(--mc-gap)) + ${dx}px))`, transition: dx ? "none" : undefined }}>
          {slot(prev)}{slot(card, true)}{slot(next)}
        </div>
        {prev && <button className="mc-nav l" onClick={() => onNav(prev)} aria-label={t("Carta anterior")} />}
        {next && <button className="mc-nav r" onClick={() => onNav(next)} aria-label={t("Carta siguiente")} />}
      </div>
      <div className="mc-sheet">{children}</div>
    </div>
  );
}
