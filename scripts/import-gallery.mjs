// Importa el catálogo completo de Riftbound desde la galería oficial de Riot.
// Uso: node scripts/import-gallery.mjs
// Genera public/data/catalog.json (cartas normalizadas) y data/sets.json.
// Los nombres y textos se guardan por idioma (en, fr, ko, zh). Las imágenes no se descargan:
// se guarda la URL del CDN de Riot y la app las cachea en local cuando se ven.

import { writeFile, mkdir, readFile } from "node:fs/promises";
import { addExtras, sortCards } from "./extras.mjs";

const LOCALES = { en: "en-us", fr: "fr-fr", ko: "ko-kr", zh: "zh-cn" };
// Número de expansión que usa el código rápido (0704 = carta 070 de la expansión 4)
const SET_NUMBER = { OGN: 1, SFD: 2, UNL: 3, VEN: 4, RAD: 5 };
const UA = "Mozilla/5.0 (BulkSort personal catalog importer)";

async function fetchGallery(locale) {
  const url = `https://playriftbound.com/${locale}/card-gallery/`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`${url}: no se encontraron datos de cartas (¿ha cambiado la web?)`);
  const blade = JSON.parse(m[1]).props.pageProps.page.blades.find((b) => b.cards?.items);
  if (!blade) throw new Error(`${url}: estructura de página desconocida`);
  return blade.cards.items;
}

const val = (f) => (f?.value?.id ?? null);
const stripHtml = (s) => (s ?? "").replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "").trim();

function variantOf(id, code, number, total) {
  // ids tipo: ven-070-166, unl-116a-219 (alt art), ogn-299-star-298 (firmada), ven-sp2-006, ven-r03
  const num = id.split("-")[1] ?? "";
  if (id.includes("-star-") || (code ?? "").includes("*")) return "signature";
  if (/^\d+a$/.test(num)) return "alt";
  if (total && number > total) return "overnumbered";
  if (/^sp\d/.test(num)) return "showcase";
  if (/^r\d/.test(num)) return "rune";
  return "normal";
}

function normalize(c) {
  const setId = c.set?.value?.id;
  const [, printed, total] = (c.publicCode ?? "").match(/^[A-Z]+-([^/]+)\/(\d+)/) ?? [];
  return {
    id: c.id,
    code: c.publicCode,
    set: setId,
    setNumber: SET_NUMBER[setId] ?? null,
    number: c.collectorNumber,
    printed: printed ?? null,
    setTotal: total ? Number(total) : null,
    variant: variantOf(c.id, c.publicCode, c.collectorNumber, total ? Number(total) : 0),
    type: c.cardType?.type?.map((t) => t.id) ?? [],
    supertype: c.cardType?.superType?.map((t) => t.id) ?? [],
    rarity: val(c.rarity),
    domains: c.domain?.values?.map((d) => d.id) ?? [],
    energy: val(c.energy),
    might: val(c.might),
    power: val(c.power),
    tags: c.tags?.tags ?? c.tags?.values?.map((t) => t.label) ?? [],
    artist: c.illustrator?.values?.map((a) => a.label).join(", ") ?? null,
    image: c.cardImage?.url ?? null,
    orientation: c.orientation ?? "portrait",
    name: {},
    subtitle: {},
    text: {},
  };
}

const byId = new Map();
for (const [lang, locale] of Object.entries(LOCALES)) {
  const items = await fetchGallery(locale);
  console.log(`${locale}: ${items.length} cartas`);
  for (const c of items) {
    if (!c.name) continue; // entradas vacías o de prueba en la galería
    if (!byId.has(c.id)) byId.set(c.id, normalize(c));
    const card = byId.get(c.id);
    card.name[lang] = c.name;
    if (c.subtitle) card.subtitle[lang] = c.subtitle;
    card.text[lang] = stripHtml(c.text?.richText?.body);
  }
}

const cards = [...byId.values()];

/**
 * Corrige runas mal puestas en la galería de Riot (en Radiance hay muchas).
 * En todas las expansiones las cartas de un solo color van numeradas por bloques iguales:
 * Furia, Calma, Mente, Cuerpo, Caos y Orden; después vienen las de dos colores.
 * Si una carta de ese tramo no tiene el color de su bloque, se le pone el del bloque,
 * y lo mismo a sus otras versiones (alt, overnumbered…) con el mismo nombre.
 */
const DOMAIN_ORDER = ["fury", "calm", "mind", "body", "chaos", "order"];
function fixDomains(list) {
  const fixed = [];
  for (const set of new Set(list.map((c) => c.set))) {
    const inSet = list.filter((c) => c.set === set);
    const firstDual = Math.min(...inSet.filter((c) => c.variant === "normal" && c.domains.length === 2).map((c) => c.number));
    if (!Number.isFinite(firstDual) || (firstDual - 1) % 6) continue;
    const size = (firstDual - 1) / 6;
    const right = new Map(); // nombre completo -> runa correcta
    const full = (c) => `${c.name.en}|${c.subtitle.en ?? ""}`;
    const isToken = (c) => /-T\d/i.test(c.code ?? "") || c.supertype.includes("token");
    for (const c of inSet) {
      if ((c.variant !== "normal" && c.variant !== "alt") || isToken(c) || c.number < 1 || c.number >= firstDual || c.domains.length > 1) continue;
      const want = DOMAIN_ORDER[Math.floor((c.number - 1) / size)];
      right.set(full(c), want);
      if (c.domains[0] !== want) { fixed.push(`${c.code}: ${c.domains.join("/") || "sin runa"} → ${want}`); c.domains = [want]; }
    }
    for (const c of inSet) {
      const want = !isToken(c) && right.get(full(c));
      if (want && c.domains.length <= 1 && c.domains[0] !== want) { fixed.push(`${c.code}: ${c.domains.join("/") || "sin runa"} → ${want}`); c.domains = [want]; }
    }
  }
  if (fixed.length) console.log(`\nRunas corregidas (${fixed.length}):\n  ${fixed.join("\n  ")}`);
}
fixDomains(cards);

/**
 * Lo que no sale en la galería de Riot: promos, runas de algunas expansiones y fichas (tokens).
 * Viene del catálogo público de TCGplayer a través de tcgcsv.com (gratis, sin clave),
 * con la foto real de cada producto (las promos llevan su sello de "PROMO").
 */
const TCG = "https://tcgcsv.com/tcgplayer/89";
const TOTAL_TO_SET = {};
for (const c of cards) if (c.variant === "normal" && c.setTotal) TOTAL_TO_SET[String(c.setTotal).padStart(3, "0")] = c.set;
const EXPANSION_IDS = new Set(Object.values(TOTAL_TO_SET));
const tcgJson = async (path) => {
  const res = await fetch(`${TCG}${path}`, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`tcgcsv ${path} respondió ${res.status}`);
  return (await res.json()).results ?? [];
};
const ext = (p) => Object.fromEntries((p.extendedData ?? []).map((e) => [e.name, e.value]));
// Algunos productos aún no tienen foto en TCGplayer (imageCount 0): entonces no hay imagen.
const tcgImage = (p) => (p.imageCount ? `https://tcgplayer-cdn.tcgplayer.com/product/${p.productId}_in_1000x1000.jpg` : null);
/** Foto de la versión normal de una carta (para promos sin foto propia). */
/** Foto de otra versión de la misma runa (de esta expansión o, si no, de cualquiera). */
const runeImage = (set, color) => {
  const runes = cards.filter((c) => c.type.includes("rune") && c.image && c.name.en?.startsWith(color));
  return (runes.find((c) => c.set === set) ?? runes[0])?.image ?? null;
};
const baseImage = (set, num) => cards.find((c) => c.set === set && c.variant === "normal" && c.number === Number(num) && c.image)?.image ?? null;
const numOrNull = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const DOMAINS = ["fury", "calm", "mind", "body", "chaos", "order"];
const domainsOf = (v) => String(v ?? "").toLowerCase().split(/[;,]/).map((d) => d.trim()).filter((d) => DOMAINS.includes(d));
const MAIN_TYPES = ["legend", "unit", "spell", "gear", "battlefield", "rune"];
function typesOf(v) {
  const parts = String(v ?? "").toLowerCase().split(/[;,]/).flatMap((t) => t.trim().split(" "));
  const main = MAIN_TYPES.find((t) => parts.includes(t));
  return {
    type: main ? [main] : [],
    supertype: ["champion", "signature", "token"].filter((t) => parts.includes(t)),
  };
}
const cleanText = (s) => String(s ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<span[^>]*>.*?<\/span>/gis, "").replace(/<[^>]+>/g, "").replace(/\r/g, "").trim();
/** Letras para distinguir versiones de la misma promo: (Metal) (Best Of) → MB. */
const suffixOf = (name) => [...name.matchAll(/\(([^)]+)\)/g)].map((m) => m[1].trim()[0]?.toUpperCase() ?? "").join("");
const keys = new Set(cards.map((c) => c.code.split("/")[0].toUpperCase()));
const uniqueKey = (k) => { let key = k; for (let i = 2; keys.has(key.toUpperCase()); i++) key = `${k}-${i}`; keys.add(key.toUpperCase()); return key; };

let groups = [];
try { groups = await tcgJson("/groups"); } catch (e) { console.warn(`\n⚠ No se pudo leer tcgcsv: ${e.message}`); }
const groupId = (abbr) => groups.find((g) => g.abbreviation === abbr)?.groupId;
const added = { promo: 0, rune: 0, token: 0 };

// Promos: grupos OPP (juego organizado), PR (promos) y JDG (jueces). Van a su expansión por el total del número: 263/298 → OGN.
for (const abbr of ["PR", "OPP", "JDG"]) {
  const gid = groupId(abbr);
  if (!gid) continue;
  for (const p of await tcgJson(`/${gid}/products`)) {
    const x = ext(p);
    const [, num, letter, total] = String(x.Number ?? "").match(/^(\d+)([a-z]?)\/(\d+)$/i) ?? [];
    const set = TOTAL_TO_SET[total];
    if (!set) continue; // fichas o productos sin número
    const t = typesOf(x["Card Type"]);
    const key = uniqueKey(`${set}-P${num}${letter.toUpperCase()}${suffixOf(p.name)}`);
    cards.push({
      id: `tcg-${p.productId}`, code: key, set, setNumber: null, number: Number(num), printed: null, setTotal: null,
      variant: "promo", type: t.type, supertype: t.supertype, rarity: "promo", domains: domainsOf(x.Domain),
      energy: numOrNull(x["Energy Cost"]), might: numOrNull(x.Might), power: numOrNull(x["Power Cost"]) || null,
      tags: String(x.Tag ?? "").split(";").filter(Boolean), artist: null, image: tcgImage(p) ?? baseImage(set, num), orientation: "portrait",
      name: { en: p.name }, subtitle: {}, text: { en: cleanText(x.Description) },
    });
    added.promo++;
  }
}

// Runas y fichas de cada expansión que la galería de Riot no trae.
for (const set of EXPANSION_IDS) {
  const gid = groupId(set);
  if (!gid) continue;
  const riotTokens = cards.filter((c) => c.set === set && c.supertype.includes("token")).length;
  for (const p of await tcgJson(`/${gid}/products`)) {
    const x = ext(p);
    const n = String(x.Number ?? "");
    const rune = n.match(/^R(\d+)([a-z]?)$/i);
    // Runas: R01, R01a, R01b… (Origins ya las trae de Riot con otra numeración)
    if (rune && set !== "OGN") {
      const code = `${set}-R${rune[1]}${rune[2].toLowerCase()}`;
      if (keys.has(code.toUpperCase())) continue;
      keys.add(code.toUpperCase());
      const d = domainsOf(x.Domain).length ? domainsOf(x.Domain) : domainsOf(p.name.split(" ")[0]);
      cards.push({
        id: `tcg-${p.productId}`, code, set, setNumber: null, number: Number(rune[1]), printed: null, setTotal: null,
        variant: "rune", type: ["rune"], supertype: [], rarity: null, domains: d, energy: null, might: null, power: null,
        tags: [], artist: null, image: tcgImage(p) ?? runeImage(set, p.name.split(" ")[0]), orientation: "portrait",
        name: { en: p.name.replace(/\s*\([^)]*\)\s*$/, "") }, subtitle: {}, text: { en: "" },
      });
      added.rune++;
      continue;
    }
    // Fichas: cartas de dos caras (Mech // Buff, T01 // T04). Solo donde Riot apenas trae fichas.
    const tok = n.match(/^T(\d+)(?:\s*\/\/\s*T(\d+))?$/i);
    if (tok && riotTokens < 3) {
      const base = `${set}-T${tok[1]}${tok[2] ? `-T${tok[2]}` : ""}${/full art/i.test(p.name) ? "A" : ""}`;
      if (keys.has(base.toUpperCase())) continue;
      const code = uniqueKey(base);
      cards.push({
        id: `tcg-${p.productId}`, code, set, setNumber: null, number: 900 + Number(tok[1]), printed: null, setTotal: null,
        variant: "normal", type: ["unit"], supertype: ["token"], rarity: null, domains: [], energy: null, might: null, power: null,
        tags: [], artist: null, image: tcgImage(p), orientation: "portrait",
        name: { en: p.name }, subtitle: {}, text: { en: cleanText(x.Description) },
      });
      added.token++;
    }
  }
}
console.log(`\nDe TCGplayer (tcgcsv): ${added.promo} promos, ${added.rune} runas y ${added.token} fichas`);

console.log(`De scripts/extra-cards.json: ${addExtras(cards)} cartas`);
// Fotos que TCGplayer o Riot traen de otra versión (runas con otro dibujo, promos en chino…)
const photoFixes = JSON.parse(await readFile("scripts/photo-fixes.json", "utf8"));
for (const c of cards) c.image = photoFixes[c.code.split("/")[0].toUpperCase()] ?? c.image;
sortCards(cards);

const sets = {};
for (const c of cards) {
  const s = (sets[c.set] ??= { id: c.set, number: c.setNumber, base: c.setTotal, printings: 0 });
  s.printings++;
  if (c.variant === "normal" && c.setTotal) s.base = c.setTotal;
}

// Las ediciones especiales (K/DA, T1, promos) no están en la galería: se mantienen a mano.
let specials = [];
try { specials = JSON.parse(await readFile("public/data/specials.json", "utf8")).products ?? []; } catch {}

await mkdir("public/data", { recursive: true });
await writeFile("public/data/catalog.json", JSON.stringify({ source: "playriftbound.com/card-gallery + tcgcsv.com (promos, runas y fichas)", fetchedAt: new Date().toISOString(), cards }, null, 1));
await writeFile("public/data/sets.json", JSON.stringify(Object.values(sets), null, 2));
console.log(`\n${cards.length} cartas únicas guardadas en data/catalog.json`);
console.table(Object.values(sets));
console.log(`${specials.length} productos especiales en data/specials.json (mantenidos a mano)`);
