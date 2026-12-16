import type { Card, Lang } from "../types";
import type { Catalog } from "../catalog";

/**
 * Leer el código impreso abajo a la izquierda de la carta a partir del texto que da la cámara.
 *
 * Formato impreso (PROVISIONAL hasta comprobarlo con cartas reales; ver el registro del plan):
 *   normal      OGN • 001/298     -> OGN-001
 *   alternativa OGN • 007a/298    -> OGN-007A
 *   firmada     OGN • 299*\/298   -> OGN-299*
 *   promo       OGN • P247MP      -> OGN-P247MP
 *   runa        RAD • R01a        -> RAD-R01A
 *   showcase    VEN • SP1/006     -> VEN-SP1
 * Detrás va el idioma de la carta (VEN • 037/166 • EN): si se lee, se usa. ZH cuenta como CN.
 * Las fichas (T01) no se leen en esta fase.
 */

export type ScanCatalog = Pick<Catalog, "cards" | "byKey" | "sets" | "specials">;

/** Un código leído. `key` tiene el formato de Card.key; `exact=false` si se corrigieron letras dudosas. */
/** `promo`: tras el número va la marca de promo ("RAD • R06b • P • EN"). */
export interface Printed { key: string; total: number | null; exact: boolean; lang?: Lang; promo?: true }

export const knownSets = (cat: ScanCatalog) => new Set([...cat.sets, ...cat.specials].map((s) => s.id));

// Letras que el lector confunde con números (y al revés), solo donde el formato espera uno u otro.
const TO_DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", "|": "1", "!": "1", S: "5", B: "8", Z: "2", G: "6" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "5": "S", "8": "B", "2": "Z", "6": "G" };
const fix = (s: string, map: Record<string, string>) => [...s].map((ch) => map[ch] ?? ch).join("");

// Set de 3, separador (punto, guion, espacios…), cuerpo y, opcional, "/total".
// …y detrás, opcional, el idioma ("• EN").
const RE = /([A-Z0-9|!]{3})\s*[•·∙・‧.\-–—:]?\s*([A-Z0-9|!*]{2,7})(?:\s*\/\s*([0-9OQDILSBZG|!]{3}))?(?:\s*[•·∙・‧.\-–—:]?\s*(P)(?![A-Z0-9]))?(?:\s*[•·∙・‧.\-–—:]?\s*(EN|FR|KO|KR|CN|ZH)(?![A-Z]))?/g;
const LANG: Record<string, Lang> = { EN: "EN", FR: "FR", KO: "KO", KR: "KO", CN: "CN", ZH: "CN" };

function body(raw: string): { code: string; fixed: boolean; showcase: boolean } | null {
  let m = raw.match(/^SP([0-9OISL|])$/);
  if (m) { const d = fix(m[1], TO_DIGIT); return { code: `SP${d}`, fixed: d !== m[1], showcase: true }; }
  m = raw.match(/^R([0-9OQDILSBZG|!]{2})([ABC])?$/);
  if (m) { const d = fix(m[1], TO_DIGIT); return { code: `R${d}${m[2] ?? ""}`, fixed: d !== m[1], showcase: false }; }
  m = raw.match(/^P([0-9OQDILSBZG|!]{3})([A-Z]{0,2})$/);
  if (m) { const d = fix(m[1], TO_DIGIT); return { code: `P${d}${m[2]}`, fixed: d !== m[1], showcase: false }; }
  m = raw.match(/^([0-9OQDILSBZG|!]{3})([AB*])?$/);
  if (m) { const d = fix(m[1], TO_DIGIT); return { code: `${d}${m[2] ?? ""}`, fixed: d !== m[1], showcase: false }; }
  return null;
}

function scan(text: string, sets: Set<string>, out: Map<string, Printed>) {
  for (const m of text.toUpperCase().matchAll(RE)) {
    const rawSet = m[1];
    const set = sets.has(rawSet) ? rawSet : sets.has(fix(rawSet, TO_LETTER)) ? fix(rawSet, TO_LETTER) : null;
    if (!set) continue;
    const b = body(m[2]);
    if (!b || !/^(SP\d|R\d\d[ABC]?|P\d{3}[A-Z]{0,2}|\d{3}[AB*]?)$/.test(b.code)) continue;
    const totalRaw = m[3];
    const totalFix = totalRaw ? fix(totalRaw, TO_DIGIT) : null;
    const total = b.showcase || !totalFix || !/^\d{3}$/.test(totalFix) ? null : Number(totalFix);
    const exact = set === rawSet && !b.fixed && totalFix === (totalRaw ?? null);
    const key = `${set}-${b.code}`;
    const promo = m[4] === "P";
    const lang = m[5] ? LANG[m[5]] : undefined;
    const prev = out.get(key);
    // Si el mismo código sale limpio en otra línea, vale la lectura limpia.
    if (!prev || (!prev.exact && exact) || (prev.total == null && total != null) || (!prev.lang && lang) || (!prev.promo && promo)) {
      const l = lang ?? prev?.lang;
      const pr = promo || prev?.promo;
      out.set(key, { key, total: total ?? prev?.total ?? null, exact: !!prev?.exact || exact, ...(l ? { lang: l } : {}), ...(pr ? { promo: true as const } : {}) });
    }
  }
}

/** Todos los códigos que se pueden leer en estas líneas (también uniendo cada línea con la siguiente). */
export function findPrinted(lines: string[], sets: Set<string>): Printed[] {
  const out = new Map<string, Printed>();
  lines.forEach((l, i) => {
    scan(l, sets, out);
    if (i + 1 < lines.length) scan(`${l} ${lines[i + 1]}`, sets, out);
  });
  return [...out.values()];
}

/** Grupo de una carta: la normal, su alternativa, su firmada, su overnumbered y sus promos comparten grupo. */
export function groupOf(key: string): string {
  const m = key.match(/^([A-Z0-9]{3})-(?:P)?(\d{3})/);
  if (m) return `${m[1]}-${m[2]}`;
  const r = key.match(/^([A-Z0-9]{3})-(R\d\d)/);
  return r ? `${r[1]}-${r[2]}` : key;
}

/** La carta del catálogo con ese código, y las otras de su mismo número. null si no existe o el total no cuadra. */
export function resolvePrinted(cat: ScanCatalog, p: Printed): { card: Card; siblings: Card[] } | null {
  // Las ediciones especiales solo tienen una versión: en K/DA va impresa con asterisco («001*/005»)
  const card = cat.byKey.get(p.key) ?? (cat.specials.some((s) => p.key.startsWith(`${s.id}-`)) ? cat.byKey.get(p.key.replace("*", "")) : undefined);
  if (!card) return null;
  // En las especiales el total impreso no es el de cartas que traen (fichas sin numerar, promos de otra expansión)
  if (p.total != null && card.variant !== "special") {
    const base = cat.sets.find((s) => s.id === card.set)?.base;
    if (base != null && p.total !== base) return null;
  }
  const g = groupOf(card.key);
  const siblings = cat.cards.filter((c) => c !== card && c.set === card.set && groupOf(c.key) === g);
  return { card, siblings };
}
