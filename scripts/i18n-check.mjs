// Busca todos los textos marcados con t("…") o N("…") en src/ y dice cuáles faltan en cada idioma.
// Uso: node scripts/i18n-check.mjs            -> informe
//      node scripts/i18n-check.mjs --missing  -> escribe scripts/.cache/i18n-missing-<idioma>.json con lo que falta
//      node scripts/i18n-check.mjs --prune    -> además quita de los diccionarios las frases que ya no se usan
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LANGS = ["en", "fr", "zh"];
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } };
walk("src");

const keys = new Map(); // texto -> primer archivo
const re = /\b(?:t|N)\(\s*"((?:[^"\\]|\\.)*)"/g;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(re)) {
    const k = JSON.parse(`"${m[1]}"`);
    if (!keys.has(k)) keys.set(k, f);
  }
}
console.log(`${keys.size} textos marcados`);

const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
let bad = 0;
for (const l of LANGS) {
  const path = `src/i18n/${l}.json`;
  const dict = JSON.parse(readFileSync(path, "utf8"));
  const missing = [...keys.keys()].filter((k) => !dict[k]);
  const unused = Object.keys(dict).filter((k) => !keys.has(k));
  const wrongVars = Object.keys(dict).filter((k) => keys.has(k) && vars(k) !== vars(dict[k]));
  console.log(`${l}: faltan ${missing.length}, sin usar ${unused.length}, variables distintas ${wrongVars.length}`);
  for (const k of wrongVars) console.log(`   ${l} variables: ${JSON.stringify(k)} -> ${JSON.stringify(dict[k])}`);
  bad += missing.length + wrongVars.length;
  if (process.argv.includes("--missing")) {
    mkdirSync("scripts/.cache", { recursive: true });
    writeFileSync(`scripts/.cache/i18n-missing-${l}.json`, JSON.stringify(Object.fromEntries(missing.map((k) => [k, ""])), null, 1));
  }
  if (process.argv.includes("--prune") && unused.length) {
    for (const k of unused) delete dict[k];
    const sorted = Object.fromEntries(Object.entries(dict).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(path, JSON.stringify(sorted, null, 1) + "\n");
  }
}
process.exitCode = bad ? 1 : 0;
