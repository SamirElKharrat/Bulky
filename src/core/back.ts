/**
 * Botón atrás de Android. Tauri nos pasa cada pulsación (onBackButtonPress) en
 * lugar de retroceder en el historial del navegador, y aquí decidimos:
 *  1. Si hay una ventana abierta (ajustes, carta, menú) → la cierra con Escape.
 *     Si se están seleccionando cartas, sale de la selección.
 *  2. Si hay pantalla anterior → vuelve a ella.
 *  3. En la primera pantalla → avisa «pulsa otra vez para salir»; si vuelves
 *     a pulsar antes de 2 segundos, sale de la app.
 */
const OPEN_WINDOW = ".overlay, .mcard, .menu, .welcome.can-back";
export const EXIT_WINDOW_MS = 2000;

export function backHandler(opts: {
  goBack: () => boolean;
  onExitHint: () => void;
  exit: () => void;
  now?: () => number;
}): () => void {
  const now = opts.now ?? Date.now;
  let hintAt = -Infinity;
  return () => {
    if (document.querySelector(OPEN_WINDOW)) {
      const target = (document.activeElement as HTMLElement | null) ?? document.body;
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      // Algunos menús no escuchan Escape: se cierran al tocar fuera, así que se simula ese toque
      if (document.querySelector(".menu")) {
        for (const type of ["pointerdown", "mousedown"]) document.body.dispatchEvent(new MouseEvent(type, { bubbles: true }));
      }
    } else if (document.querySelector(".selbar-x")) {
      document.querySelector<HTMLElement>(".selbar-x")!.click();
    } else if (opts.goBack()) {
      hintAt = -Infinity;
    } else if (now() - hintAt < EXIT_WINDOW_MS) {
      opts.exit();
    } else {
      hintAt = now();
      opts.onExitHint();
    }
  };
}
