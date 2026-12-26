import { memo, useCallback, useState } from "react";
import { create } from "zustand";
import type { Card } from "../core/types";
import { cardImage } from "../core/catalog";
import { entryKey, parseEntryKey, useStore } from "../core/store";
import { Energy, Rarity, Rune, Runes } from "./icons";
import { eur, usePrice } from "../core/prices";
import { DestinationDialog } from "./CollectionDialog";
import { isBanned } from "../core/bans";
import { t } from "../core/i18n";
import { Foil, looksFoil } from "./Foil";

export const domainColor = (c: Card) => (c.domains[0] ? `var(--${c.domains[0]})` : undefined);

/** Imagen de la carta: la que haya subido el usuario o la oficial. */
export function useCardSrc(card: Card, w = 300): string | null {
  const custom = useStore((s) => s.cardImages[card.key]);
  return custom ?? cardImage(card, w);
}

/** Marca de foil. Con n y qty: cuántas de las copias lo son (si no lo son todas). */
export function FoilTag({ n, qty }: { n?: number; qty?: number }) {
  return <span className="foil-tag">{t("Foil")}{n && qty && n < qty ? ` ×${n}` : ""}</span>;
}

/** wait: mientras llega la imagen se lee el nombre de la carta en su hueco. */
export function CardFace({ card, w = 300, wait = false }: { card: Card; w?: number; wait?: boolean }) {
  const src = useCardSrc(card, w);
  // Si la imagen no carga (no existe o falla la conexión), se muestra la cara de sustitución
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  if (src && failed !== src) return (
    <>
      {wait && loaded !== src && <span className="img-wait" aria-hidden="true">{card.name}</span>}
      <img src={src} alt={wait && loaded !== src ? "" : card.name} loading="lazy" decoding="async" onLoad={wait ? () => setLoaded(src) : undefined} onError={() => setFailed(src)} />
    </>
  );
  return (
    <div className="placeholder-face">
      {card.domains[0] ? <Rune d={card.domains[0]} size="lg" /> : <span className="tag">{card.set}</span>}
      <span>{card.name}</span>
      {card.player && <span className="mono">{card.player}</span>}
      <span className="hint">{t("Sin imagen")}</span>
    </div>
  );
}

/** Línea (colección + idioma + foil) con más copias de una carta, opcionalmente dentro de una colección. */
function biggestLine(cardKey: string, coll?: string): [string, number] | undefined {
  const s = useStore.getState();
  const order = new Map(s.collections.map((c, i) => [c.id, i]));
  return Object.entries(s.entries)
    .filter(([k, q]) => { if (q <= 0) return false; const p = parseEntryKey(k); return p.cardKey === cardKey && (!coll || p.coll === coll); })
    .sort((a, b) => b[1] - a[1] || (order.get(parseEntryKey(a[0]).coll) ?? 99) - (order.get(parseEntryKey(b[0]).coll) ?? 99))[0];
}

/** Carta pendiente de elegir colección (la primera vez que se pulsa + sin tenerla). */
export const useAskColl = create<{ card: Card | null }>(() => ({ card: null }));

/** Suma una copia en una colección: en la línea con más copias de esa colección o, si no hay, en inglés normal. */
function addIn(cardKey: string, coll: string) {
  const s = useStore.getState();
  const line = biggestLine(cardKey, coll);
  if (line) { s.setQty(line[0], line[1] + 1); return; }
  const k = entryKey(cardKey, "EN", false, coll);
  s.setQty(k, (s.entries[k] ?? 0) + 1);
}

/**
 * Suma o quita una copia sin abrir la carta.
 * Suma: en la colección que tenga guardada esa carta. La primera vez que añades una carta que no tienes,
 * pregunta en qué colección va y desde entonces siempre usa esa. Si ya tenías copias, usa donde están.
 * Con `coll` (una colección abierta en Colecciones) suma siempre ahí.
 * Quita: de la línea con más copias.
 */
export function quickAdd(card: Card, delta: 1 | -1, coll?: string) {
  const s = useStore.getState();
  if (delta < 0) { const line = biggestLine(card.key, coll); if (line) s.setQty(line[0], line[1] - 1); return; }
  if (coll) { addIn(card.key, coll); return; }
  const valid = (id?: string) => !!id && s.collections.some((c) => c.id === id);
  let target = s.cardColl[card.key];
  if (!valid(target)) {
    const line = biggestLine(card.key);
    target = line ? parseEntryKey(line[0]).coll : s.collections.length === 1 ? s.collections[0].id : "";
    if (!target) { useAskColl.setState({ card }); return; }
    s.setCardColl(card.key, target);
  }
  addIn(card.key, target);
}

/** Pregunta en qué colección guardar una carta nueva con el botón +. Va una vez en App. */
export function AskCollection() {
  const card = useAskColl((s) => s.card);
  const close = useCallback(() => useAskColl.setState({ card: null }), []);
  const pick = useCallback((id: string) => {
    const c = useAskColl.getState().card;
    if (c) { useStore.getState().setCardColl(c.key, id); addIn(c.key, id); }
    close();
  }, [close]);
  if (!card) return null;
  return <DestinationDialog copies={1} title={t("¿Dónde guardas {name}?", { name: card.name })} hint={t("A partir de ahora, el + guardará esta carta siempre aquí.")} onPick={pick} onClose={close} />;
}

export const CardTile = memo(function CardTile({ card, qty, foil = 0, onOpen, quick = true, coll }: {
  card: Card; qty: number;
  /** Cuántas de esas copias son foil. */
  foil?: number;
  onOpen: (c: Card) => void;
  /** Mostrar los botones − + al pasar el ratón. */
  quick?: boolean;
  /** Colección en la que suman/restan los botones. */
  coll?: string;
}) {
  const price = usePrice(card.key);
  return (
    <div className={`tile${card.landscape ? " land" : ""}`}>
    {quick && (
      <span className="quick-qty" style={{ ["--c" as string]: domainColor(card) }}>
        <button onClick={() => quickAdd(card, -1, coll)} disabled={!qty} aria-label={t("Quitar una copia de {name}", { name: card.name })} title={t("Quitar una")}>−</button>
        <button onClick={() => quickAdd(card, 1, coll)} aria-label={t("Añadir una copia de {name}", { name: card.name })} title={t("Añadir una")}>+</button>
      </span>
    )}
    <button className={`card${qty ? "" : " missing"}${card.landscape ? " land" : ""}`} style={{ ["--c" as string]: domainColor(card) }} onClick={() => onOpen(card)} title={`${card.key} · ${card.name}`}>
      <div className="img">
        <CardFace card={card} w={card.landscape ? 420 : 300} wait />
        {looksFoil(card, foil) && <Foil />}
        {qty > 0 && <span className="qty">×{qty}</span>}
        {foil > 0 && <FoilTag n={foil} qty={qty} />}
        {isBanned(card) && <span className="ban-tag" title={t("Prohibida en Construido")}>{t("Prohibida")}</span>}
      </div>
      <div className="info">
        <span className="nm">{card.name}</span>
        <span className="meta">
          <span>{card.key}</span>
          <span className="row" style={{ gap: 4, flexWrap: "nowrap" }}><Runes ds={card.domains} /><Rarity r={card.rarity} /></span>
        </span>
        {price != null && <span className="meta"><span /><span className="price">{eur(price)}</span></span>}
      </div>
    </button>
    </div>
  );
});

/** Nombre en modo lista: al pasar el ratón muestra la carta. */
export function HoverName({ card }: { card: Card }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const src = useCardSrc(card, 360);
  const move = (e: React.MouseEvent) => setPos({ x: e.clientX, y: e.clientY });
  const w = card.landscape ? 360 : 250;
  const h = card.landscape ? 258 : 349;
  const left = pos ? Math.min(pos.x + 18, window.innerWidth - w - 12) : 0;
  const top = pos ? Math.max(12, Math.min(pos.y - h / 2, window.innerHeight - h - 12)) : 0;
  return (
    <span className="hover-name" onMouseEnter={move} onMouseMove={move} onMouseLeave={() => setPos(null)}>
      {card.name}
      {pos && src && <img className="hover-card" src={src} alt="" style={{ left, top, width: w, height: h }} />}
    </span>
  );
}

export function CardRowCells({ card }: { card: Card }) {
  return (
    <>
      <td className="n">{card.key}</td>
      <td><HoverName card={card} /></td>
      <td className="wide"><Runes ds={card.domains} /></td>
      <td className="wide"><Energy value={card.energy} /></td>
      <td className="n wide">{card.power ?? "–"}</td>
      <td className="n wide">{card.might ?? "–"}</td>
      <td className="wide"><Rarity r={card.rarity} /></td>
    </>
  );
}
