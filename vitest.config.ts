import { defineConfig } from "vitest/config";

// Pruebas automáticas (npm test). jsdom imita el navegador; fake-indexeddb, el almacén de la app.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify("test") },
  test: { environment: "jsdom", setupFiles: ["src/test-setup.ts"] },
});
