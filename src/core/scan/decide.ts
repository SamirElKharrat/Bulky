import type { Card, Lang } from "../types";
import type { Price, PriceProfile } from "../prices";
import { findPrinted, groupOf, knownSets, resolvePrinted, type ScanCatalog } from "./printed";

/** Lo que hace falta saber para decidir: catálogo, precios y los controles del escáner. */
export interface ScanCtx { cat: ScanCatalog; prices: Map<string, Price>; profile: PriceProfile; foil: boolean; lockedSet: string | null }

/** add = entra sola; ask = entra marcada para elegir entre `options`; none = no se reconoce.
 *  `lang`: el idioma impreso junto al código, si se leyó. */
export type Verdict =
  | { kind: "add"; card: Card; lang?: Lang }
  | { kind: "ask"; card: Card; options: Card[]; why: "variant" | "name" | "price"; lang?: Lang }
  | { kind: "none" };

/** Una carta cuya ilustración se parece a la de la cámara, con su nota (0–1). */
export interface ArtMatch { key: string; score: number }

/** La ilustración decide sola solo con esta nota mínima y esta ventaja sobre la siguiente de dibujo distinto.
 *  Punto de partida; se ajustan con cartas reales (fase B, tarea 4). */
export const ART_MIN = 0.5;
export const ART_MARGIN = 0.08;

/** Normal y su promo comparten dibujo: la ilustración no sabe distinguirlas. */
const sameArt = (a: string, b: string) => a === b || promoKey(a) === b || promoKey(b) === a;

/** La carta que dice la ilustración, si está clara; entre normal y promo (mismo dibujo), la normal. */
function artCard(ctx: ScanCtx, art: ArtMatch[] | null | undefined): Card | null {
  // Nota y ventaja se miden sobre la lista entera: si la más parecida no vale (otra expansión, o no está
  // en el catálogo), no entra nada; nunca asciende la segunda.
  const list = art ?? [];
  const top = list[0];
  if (!top || top.score < ART_MIN) return null;
  const rival = list.find((m) => !sameArt(m.key, top.key));
  if (rival && top.score - rival.score < ART_MARGIN) return null;
  const allowed = (k: string) => ctx.cat.byKey.has(k) && (!ctx.lockedSet || k.startsWith(`${ctx.lockedSet}-`));
  if (!allowed(top.key)) return null;
  const normal = list.find((m) => allowed(m.key) && sameArt(m.key, top.key) && promoKey(m.key) !== m.key);
  return ctx.cat.byKey.get((normal ?? top).key) ?? null;
}

/**
 * Decide con lo leído en una sola foto: la carta del código leído entra sola.
 * Decidido por el dueño: el escáner no pregunta (ni por variante, ni por nombre, ni por precio);
 * si hiciera falta, la versión, el idioma o el foil se cambian en el panel de abajo.
 */
export function decideFrame(ctx: ScanCtx, lines: string[], art?: ArtMatch[] | null): Verdict {
  const found = findPrinted(lines, knownSets(ctx.cat))
    .filter((p) => !ctx.lockedSet || p.key.startsWith(`${ctx.lockedSet}-`))
    // Con la marca "• P" (las promos de Radiance) se busca primero su versión promo
    .map((p) => ({ p, r: (p.promo && resolvePrinted(ctx.cat, { ...p, key: promoKey(p.key), total: null })) || resolvePrinted(ctx.cat, p) }))
    .filter((x): x is { p: typeof x.p; r: NonNullable<typeof x.r> } => x.r != null)
    // Mejor una lectura limpia y con total que una corregida
    .sort((a, b) => Number(b.p.exact) - Number(a.p.exact) || Number(b.p.total != null) - Number(a.p.total != null));
  const fromArt = artCard(ctx, art);
  const stamped = lines.some((l) => /(^|[^A-Z])PROMO(?![A-Z])/i.test(l));
  if (!found.length) {
    // Sin código: manda la ilustración, si está clara
    if (!fromArt) return { kind: "none" };
    return { kind: "add", card: (stamped && ctx.cat.byKey.get(promoKey(fromArt.key))) || fromArt };
  }
  const { p } = found[0];
  let read = found[0].r.card;
  // El código manda; la ilustración solo cambia a otra versión del mismo número con otro dibujo (normal ↔ «a»)
  if (fromArt && fromArt.set === read.set && groupOf(fromArt.key) === groupOf(read.key) && !sameArt(fromArt.key, read.key)) read = fromArt;
  // Promo: la marca "• P" tras el número o el sello «PROMO» de la carta. Si su promo existe, es esa.
  const promo = p.promo || stamped;
  const card = (promo && ctx.cat.byKey.get(promoKey(read.key))) || read;
  return { kind: "add", card, ...(p.lang ? { lang: p.lang } : {}) };
}

/** OGN-001 → OGN-P001: el código de la promo de una carta. */
const promoKey = (key: string) => key.replace(/^([A-Z0-9]{3})-(?=\d)/, "$1-P");

const keyOf = (v: Verdict) => (v.kind === "none" ? null : `${v.kind}:${v.card.key}`);

/** Da un veredicto solo cuando sale igual `need` fotos seguidas, y una sola vez por racha. */
export class Stabilizer {
  private last: string | null = null;
  private count = 0;
  constructor(private need = 3) {}
  push(v: Verdict): Verdict | null {
    const k = keyOf(v);
    if (k == null) { this.last = null; this.count = 0; return null; }
    if (k === this.last) this.count++;
    else { this.last = k; this.count = 1; }
    return this.count === this.need ? v : null;
  }
}

/** Cuánto vale la última ilustración: la cámara la manda cada ~250 ms y el texto en cada foto. */
export const ART_KEEP_MS = 700;

/** Guarda la última ilustración y solo la da por buena si dos lecturas seguidas coinciden en la primera carta. */
export class ArtMemory {
  private last: ArtMatch[] | null = null;
  private at = -Infinity;
  private streak = 0;

  push(art: ArtMatch[] | null, now: number): void {
    if (!art?.length) return;
    this.streak = this.last?.[0]?.key === art[0].key && now - this.at <= ART_KEEP_MS ? this.streak + 1 : 1;
    this.last = art;
    this.at = now;
  }

  /** Olvida todo: la carta ha salido del encuadre y la siguiente no puede heredar su ilustración. */
  reset(): void {
    this.last = null;
    this.at = -Infinity;
    this.streak = 0;
  }

  current(now: number): ArtMatch[] | null {
    return this.streak >= 2 && now - this.at <= ART_KEEP_MS ? this.last : null;
  }
}
