import { useSyncExternalStore } from "react";

/** Pantalla de móvil (misma medida que en styles.css). */
const PHONE = "(max-width: 640px)";
const subscribe = (cb: () => void) => { const m = matchMedia(PHONE); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };

/** true en pantallas estrechas: ahí algunas vistas cambian de diseño. */
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(PHONE).matches);
