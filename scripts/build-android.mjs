// Compila la web para la app de Android SIN las fotos de las cartas (~130 MB):
// el móvil las descarga la primera vez que se abre (src/core/cardsPack.ts).
import { execSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";

execSync("npm run build", { stdio: "inherit" });
rmSync("dist/cards", { recursive: true, force: true });
writeFileSync("dist/data/local-images.json", "{}");
console.log("Android: dist/ sin fotos (se descargan al abrir la app).");
