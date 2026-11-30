// Lista de impresiones de Piltover Archive (piltoverarchive.com/cards?page=N): número, tcgplayerId e imagen.
// Guarda scripts/.cache/pa-variants.json. Uso: node scripts/pa-list.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const UA = "Mozilla/5.0 (Bulky card catalog)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = new Map();
for (let page = 1; page < 200; page++) {
  const res = await fetch(`https://piltoverarchive.com/cards?page=${page}`, { headers: { "User-Agent": UA } });
  if (!res.ok) { console.log("página", page, res.status); break; }
  const html = (await res.text()).replace(/\\"/g, '"');
  let added = 0;
  // Cada impresión: {"id":"…","variantNumber":"OGN-007a", … "imageUrl":"…", … "tcgplayerId":652778, …}
  for (const m of html.matchAll(/\{"id":"[0-9a-f-]{36}","variantNumber":"([^"]+)"(.*?)"parentVariantId"/g)) {
    const body = m[2];
    const img = body.match(/"imageUrl":"([^"]+)"/)?.[1];
    if (!img) continue;
    const tcg = body.match(/"tcgplayerId":(\d+)/)?.[1];
    const type = body.match(/"variantType":"([^"]*)"/)?.[1];
    if (!out.has(m[1])) { out.set(m[1], { n: m[1], img, tcg: tcg ? +tcg : null, type }); added++; }
  }
  console.log("página", page, "+", added, "total", out.size);
  if (!added) break;
  await sleep(800);
}
mkdirSync("scripts/.cache", { recursive: true });
writeFileSync("scripts/.cache/pa-variants.json", JSON.stringify([...out.values()], null, 1));
