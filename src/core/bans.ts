import type { Card } from "./types";
import { norm } from "./catalog";

/**
 * Cartas prohibidas en Construido estándar (lista oficial de Riot, en vigor desde el 23 de noviembre de 2026).
 * Se comparan por nombre, así que cuentan todas las impresiones (alternativas, promos, overnumbered…).
 */
export const BANNED_NAMES = [
  // 31 de marzo de 2026
  "Called Shot", "Draven, Vanquisher", "Fight or Flight", "Scrapheap",
  "The Dreaming Tree", "Obelisk of Power", "Reaver's Row",
  // 24 de julio de 2026
  "Stealthy Pursuer", "The Arena's Greatest", "Aspirant's Climb",
  // 18 de septiembre de 2026
  "Ekko, Recurrent", "Stacked Deck",
  // 23 de noviembre de 2026
  "Riven, Broken Blade", "Zhonya's Hourglass", "Stellacorn Herder", "Nocturne, Horrifying",
  "Rhasa the Sunderer", "Brynhir Thundersong", "Dazzling Aurora", "Baited Hook",
  "Emperor's Dais", "Star Spring",
];

const BANNED = new Set(BANNED_NAMES.map(norm));

/** Nombre sin los añadidos de las promos ("(Metal) (Best Of)") ni el artículo inicial. */
const baseName = (name: string) => norm(name.replace(/\s*\([^)]*\)/g, "").trim());

export function isBanned(c: Card): boolean {
  if (c.token) return false;
  const n = baseName(c.name);
  return BANNED.has(n) || BANNED.has(norm(`the ${n}`));
}
