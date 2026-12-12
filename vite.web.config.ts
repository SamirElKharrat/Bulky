import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import pkg from "./package.json";

// Web pública (Vercel): la landing (index.html), la página de listas de venta (share.html) y la política de privacidad (privacidad.html).
// La app de escritorio no se incluye aquí.
export default defineConfig({
  root: resolve(__dirname, "web"),
  publicDir: resolve(__dirname, "web/public"),
  // %APP_VERSION% en el HTML: la landing enseña siempre la versión de package.json
  plugins: [react(), { name: "app-version", transformIndexHtml: { order: "pre", handler: (html: string) => html.replaceAll("%APP_VERSION%", pkg.version) } }],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5174, strictPort: true },
  build: {
    outDir: resolve(__dirname, "dist-web"),
    emptyOutDir: true,
    rollupOptions: { input: { index: resolve(__dirname, "web/index.html"), share: resolve(__dirname, "web/share.html"), privacidad: resolve(__dirname, "web/privacidad.html") } },
  },
});
