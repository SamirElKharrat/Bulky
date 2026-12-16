// Cartas que no traen ni la galería de Riot ni tcgcsv (firmadas de Radiance, runas «b», promos de Worlds…).
// La lista está en scripts/extra-cards.json (sacada de riftbound.gg): clave, versión, foto y, en `from`, la carta
// de la que se copian los datos (texto, coste, colores…). `name` solo si el nombre es distinto.
// Uso: node scripts/extras.mjs (las añade al catálogo actual). import-gallery.mjs también las añade al regenerarlo.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const keyOf = (c) => c.code.split("/")[0].toUpperCase();

/** Añade a `cards` las que falten. Devuelve cuántas ha puesto. */
export function addExtras(cards, extras = JSON.parse(readFileSync("scripts/extra-cards.json", "utf8"))) {
  const byKey = new Map(cards.map((c) => [keyOf(c), c]));
  let n = 0;
  for (const x of extras) {
    if (byKey.has(x.key.toUpperCase())) continue; // la fuente oficial ya la trae
    const base = byKey.get(x.from);
    if (!base) throw new Error(`${x.key}: no existe la carta base ${x.from}`);
    const promo = x.variant === "promo";
    const sign = x.variant === "signature";
    const c = {
      ...structuredClone(base), id: `extra-${x.key.toLowerCase().replace("*", "-star")}`,
      code: sign && base.setTotal ? `${x.key}/${base.setTotal}` : x.key,
      variant: x.variant, image: x.image, orientation: x.orientation ?? "portrait",
      printed: sign ? `${base.printed}*` : null, ...(promo ? { rarity: "promo", setNumber: null, setTotal: null } : {}),
      ...(x.number ? { number: x.number } : {}),
      ...(x.name ? { name: { en: x.name }, subtitle: {} } : {}),
    };
    if (x.label) c.name = { ...c.name, en: `${c.name.en}${c.subtitle.en ? `, ${c.subtitle.en}` : ""} (${x.label})` }, c.subtitle = {};
    cards.push(c);
    byKey.set(x.key.toUpperCase(), c);
    n++;
  }
  return n;
}

export const sortCards = (cards) => cards.sort(
  (a, b) => (a.setNumber ?? 99) - (b.setNumber ?? 99) || a.set.localeCompare(b.set) || a.number - b.number || a.id.localeCompare(b.id)
);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cat = JSON.parse(readFileSync("public/data/catalog.json", "utf8"));
  const n = addExtras(cat.cards);
  sortCards(cat.cards);
  writeFileSync("public/data/catalog.json", JSON.stringify(cat, null, 1));
  const sets = JSON.parse(readFileSync("public/data/sets.json", "utf8"));
  for (const s of sets) s.printings = cat.cards.filter((c) => c.set === s.id).length;
  writeFileSync("public/data/sets.json", JSON.stringify(sets, null, 2));
  console.log(`${n} cartas añadidas · ${cat.cards.length} en total`);
}
