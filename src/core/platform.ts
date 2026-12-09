/** Dónde se está ejecutando Bulky: la web, la app de escritorio o la de Android. */
export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const isAndroid = (): boolean => isTauri() && /Android/i.test(navigator.userAgent);
/** En pantallas táctiles no se enfoca ningún cuadro de texto solo: haría saltar el teclado sin que lo pidas. */
export const canAutoFocus = (): boolean => typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches;
