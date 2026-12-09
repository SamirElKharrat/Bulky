/**
 * Fotos de las cartas en el móvil. La app de Android no las lleva dentro (pesan ~130 MB):
 * la primera vez que se abre las descarga del último release de GitHub (cards-pack.zip),
 * comprueba que no estén corruptas y las descomprime en la carpeta de datos de la app.
 */
import { create } from "zustand";
import { isAndroid } from "./platform";

export interface PackStatus { installed: string | null; dir: string }
interface Progress { done: number; total: number }

/** Convierte el mapa del paquete ("/cards/X.webp") en direcciones que el WebView puede abrir. */
export function localImageMap(raw: Record<string, string>, dir: string, toUrl: (p: string) => string): Record<string, string> {
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, toUrl(dir + v)]));
}

export const useCardsPack = create<{ state: "idle" | "downloading" | "ready" | "error"; done: number; total: number; error: string | null }>(() => ({
  state: "idle", done: 0, total: 0, error: null,
}));

/**
 * En Android: instala o actualiza las fotos si hace falta. Devuelve true si hay fotos
 * nuevas (hay que volver a leer el mapa de imágenes). En el PC y la web no hace nada.
 */
export async function ensureCardsPack(): Promise<boolean> {
  if (!isAndroid() || useCardsPack.getState().state === "downloading") return false;
  useCardsPack.setState({ state: "downloading", done: 0, total: 0, error: null });
  try {
    const { invoke, Channel } = await import("@tauri-apps/api/core");
    const before = await invoke<PackStatus>("cards_pack_status");
    const onProgress = new Channel<Progress>();
    onProgress.onmessage = (p) => useCardsPack.setState({ done: p.done, total: p.total });
    try {
      const sha = await invoke<string>("cards_pack_install", { onProgress });
      useCardsPack.setState({ state: "ready" });
      return sha !== before.installed;
    } catch (e) {
      // Ya hay fotos (sin internet, o falló una actualización): se siguen usando sin avisar
      if (before.installed) { useCardsPack.setState({ state: "ready" }); return false; }
      throw e;
    }
  } catch (e) {
    useCardsPack.setState({ state: "error", error: String((e as Error)?.message ?? e) });
    return false;
  }
}

/** Mapa de fotos del paquete instalado (Android), o {} si no hay. */
export async function installedImageMap(): Promise<Record<string, string>> {
  if (!isAndroid()) return {};
  try {
    const { invoke, convertFileSrc } = await import("@tauri-apps/api/core");
    const st = await invoke<PackStatus>("cards_pack_status");
    if (!st.installed) return {};
    const res = await fetch(convertFileSrc(st.dir + "/data/local-images.json"));
    if (!res.ok) return {};
    return localImageMap(await res.json(), st.dir, (p) => convertFileSrc(p));
  } catch {
    return {};
  }
}
