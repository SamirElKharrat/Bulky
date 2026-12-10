import type { Card } from "../types";
import { groupOf, type ScanCatalog } from "./printed";

const cache = new WeakMap<ScanCatalog, Map<string, Card[]>>();
const idOf = (c: Card) => `${c.set}|${c.name}`;

/**
 * Las versiones de una carta que el usuario puede elegir en el escáner: las de su mismo número
 * (alternativa, promo, firmada…) y las de su mismo nombre en la expansión (overnumbered).
 * Ordenadas por código, empezando por la propia carta si es la de menor código.
 */
export function variantsOf(cat: ScanCatalog, card: Card): Card[] {
  let byName = cache.get(cat);
  if (!byName) {
    byName = new Map();
    for (const c of cat.cards) byName.set(idOf(c), [...(byName.get(idOf(c)) ?? []), c]);
    cache.set(cat, byName);
  }
  const g = groupOf(card.key);
  const same = cat.cards.filter((c) => c.set === card.set && groupOf(c.key) === g);
  const out = new Map<string, Card>();
  for (const c of [...same, ...(byName.get(idOf(card)) ?? [])]) out.set(c.key, c);
  out.set(card.key, card);
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Decidido por el dueño: de rara para arriba las cartas son siempre foil; comunes e infrecuentes no. */
export function foilByRarity(card: Card): boolean {
  return card.rarity !== "common" && card.rarity !== "uncommon";
}
