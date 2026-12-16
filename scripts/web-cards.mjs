// Prepara las cartas de la web pública (npm run build:web / dev:web):
//   web/public/cards.json  clave de carta -> [nombre, foto]
//   web/public/c/          las fotos que no están en la web de Riot (runas, promos, fichas, firmadas…)
// Así los enlaces de las listas de venta solo llevan el código de cada carta, no su nombre ni su imagen.
// La foto es el id de imagen de Riot o, si Riot no la tiene, la ruta de la copia que sirve la propia web.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const json = (p) => JSON.parse(readFileSync(resolve(p), "utf8"));
const riotId = (url) => url?.match(/game_data_live\/([0-9a-f]+-\d+x\d+)\.png/)?.[1] ?? "";

/** { cards: clave -> [nombre, foto], files: ruta en la web -> archivo del proyecto } */
export function webCards() {
  const catalog = json("public/data/catalog.json");
  const specials = json("public/data/specials.json");
  const local = json("public/data/local-images.json");
  const fixes = json("scripts/photo-fixes.json"); // cartas cuya foto buena es la nuestra, no la de Riot
  const cards = {}, files = {};

  const photo = (key, url, own) => {
    const id = key in fixes ? "" : riotId(url);
    const file = own?.startsWith("/") ? resolve("public", own.slice(1)) : null;
    if (id || !file || !existsSync(file)) return id || riotId(url);
    const web = `/c/${basename(file)}`;
    files[web] = file;
    return web;
  };

  for (const r of catalog.cards) {
    const base = r.name?.en;
    if (!base || !r.code) continue;
    const key = r.code.split("/")[0].toUpperCase();
    if (cards[key]) continue;
    // Mismo nombre que en la app (src/core/catalog.ts): "Campeón, Título" en leyendas y "Nombre, Subtítulo" en el resto.
    const tags = r.tags ?? [];
    const isLegend = (r.type ?? []).includes("legend");
    const sub = r.subtitle?.en;
    const name = isLegend && tags[0] ? (base.startsWith(tags[0]) ? base : `${tags[0]}, ${base}`) : sub ? `${base}, ${sub}` : base;
    cards[key] = [name, photo(key, r.image, local[key])];
  }
  for (const p of specials.products ?? []) {
    for (const c of p.cards ?? []) {
      const key = c.key ?? `${p.code}-${String(c.n).padStart(3, "0")}`;
      cards[key] = [c.name, photo(key, c.image, c.image)];
    }
  }
  return { cards, files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { cards, files } = webCards();
  rmSync("web/public/c", { recursive: true, force: true });
  mkdirSync("web/public/c", { recursive: true });
  for (const [web, file] of Object.entries(files)) copyFileSync(file, `web/public${web}`);
  writeFileSync("web/public/cards.json", JSON.stringify(cards));
  console.log(`cards.json: ${Object.keys(cards).length} cartas, ${Object.keys(files).length} fotos propias`);
}
