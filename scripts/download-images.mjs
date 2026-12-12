// Descarga una foto de cada carta del catálogo a public/cards/ para que la app no dependa de webs externas.
// Fuente preferida: Piltover Archive (lista sacada con scripts/pa-list.mjs). Si no la tiene
// (promos, algunas runas, campos de batalla en horizontal), usa la foto que ya trae el catálogo (Riot o TCGplayer).
// Escribe public/data/local-images.json (clave de carta -> ruta local). Las que ya existen no se vuelven a bajar.
// Uso: node scripts/pa-list.mjs && node scripts/download-images.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const UA = "Mozilla/5.0 (Bulky card catalog)";
const W = 600; // ancho de las verticales (la ficha grande usa 600)
const DIR = "public/cards";
mkdirSync(DIR, { recursive: true });

const cat = JSON.parse(readFileSync("public/data/catalog.json", "utf8")).cards;
const pa = existsSync("scripts/.cache/pa-variants.json") ? JSON.parse(readFileSync("scripts/.cache/pa-variants.json", "utf8")) : [];
const paByNum = new Map(pa.map((p) => [p.n.toUpperCase(), p]));
const paByTcg = new Map(pa.filter((p) => p.tcg).map((p) => [p.tcg, p]));

/** Impresión de Piltover Archive para una carta nuestra. */
function paFor(c, key) {
  if (c.orientation === "landscape") return null; // allí los campos de batalla están girados en vertical
  const hit = paByNum.get(key) ?? (c.id.startsWith("tcg-") ? paByTcg.get(Number(c.id.slice(4))) : undefined);
  if (hit) return hit;
  // Fichas de dos caras: "VEN-T05-T06" -> la cara "VEN-T05" (no la versión Full Art, que acaba en A)
  const two = key.match(/^([A-Z]+-T\d+)-T\d+$/);
  return two ? paByNum.get(two[1]) : undefined;
}

function sourceFor(c) {
  const key = c.code.split("/")[0].toUpperCase();
  const p = paFor(c, key);
  if (p) return { key, url: `${p.img}?width=${W}&format=webp`, ext: "webp", from: "pa" };
  if (!c.image?.startsWith("http")) return null;
  if (c.image.includes("rgpub.io")) return { key, url: `${c.image}&w=${c.orientation === "landscape" ? 840 : W}&fm=webp`, ext: "webp", from: "riot" };
  return { key, url: c.image, ext: c.image.match(/\.(jpe?g|png|webp)(\?|$)/i)?.[1].toLowerCase().replace("jpeg", "jpg") ?? "jpg", from: "otra" };
}

const fileName = (key) => key.replace(/\*/g, "s").replace(/[^A-Za-z0-9_-]/g, "_");

const jobs = [];
const map = {};
const seen = new Set();
for (const c of cat) {
  const s = sourceFor(c);
  if (!s || seen.has(s.key)) continue;
  seen.add(s.key);
  // Si ya hay una foto en webp se queda (algunas están elegidas a mano: scripts/photo-fixes.json)
  const webp = `${DIR}/${fileName(s.key)}.webp`;
  const path = existsSync(webp) ? webp : `${DIR}/${fileName(s.key)}.${s.ext}`;
  map[s.key] = "/" + path.replace(/^public\//, "");
  if (!existsSync(path)) jobs.push({ ...s, path });
}

const count = { pa: 0, riot: 0, otra: 0 };
console.log(`${Object.keys(map).length} cartas con foto, ${jobs.length} por descargar`);

const failed = [];
let done = 0;
async function worker() {
  for (let j; (j = jobs.shift()); ) {
    try {
      const res = await fetch(j.url, { headers: { "User-Agent": UA } });
      if (!res.ok) throw new Error(String(res.status));
      writeFileSync(j.path, Buffer.from(await res.arrayBuffer()));
      count[j.from]++;
    } catch (e) {
      failed.push(`${j.key} (${e.message})`);
      delete map[j.key];
    }
    if (++done % 100 === 0) console.log(done, "descargadas");
    await new Promise((r) => setTimeout(r, 120));
  }
}
await Promise.all([1, 2, 3, 4].map(worker));

writeFileSync("public/data/local-images.json", JSON.stringify(map));
console.log("nuevas:", count, "fallos:", failed.length ? failed.join(", ") : "ninguno");
