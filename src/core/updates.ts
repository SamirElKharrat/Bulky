import { isTauri } from "./platform";
import { create } from "zustand";
import { GITHUB_REPO } from "./web";
import { N, t } from "./i18n";

/** Versión instalada. */
export const APP_VERSION = __APP_VERSION__;

/**
 * Repositorio de GitHub donde se publican las versiones ("usuario/repositorio").
 * Vacío hasta que exista: entonces "Buscar actualizaciones" avisa de que aún no hay sitio configurado.
 */
export const UPDATE_REPO = GITHUB_REPO;

/** Lista de cambios que se ve en Ajustes. La primera es la versión actual. */
export const CHANGELOG: { version: string; items: string[] }[] = [
  {
    version: "0.8.0",
    items: [
      N("Primer inicio con los ajustes básicos"),
      N("Elige el diseño de cada carta de tus mazos"),
      N("Compara dos mazos y mira en qué cambian"),
      N("Importa una lista dentro de un mazo ya creado"),
      N("Las cartas foil brillan y se distinguen con su etiqueta"),
      N("Una copia automática al día, y otra antes de restaurar"),
      N("Ordena las listas pulsando el título de cada columna"),
      N("Diseño más limpio en toda la app, con las cartas de Colecciones más a mano"),
    ],
  },
  {
    version: "0.7.1",
    items: [
      N("En el móvil, las expansiones en cuadraditos con la última en grande"),
      N("En el móvil, los filtros de cada expansión se abren con su botón"),
      N("Ordena las cartas por más caras o más baratas"),
      N("Los mismos filtros en expansiones, colecciones, mazos y ventas"),
      N("Busca en todas las cartas de Riftbound y añade copias desde ahí"),
      N("Worlds 2025 y 2026, la caja china de Irelia y la Akali de Gift of the Rift"),
      N("Toca la nube para sincronizar sin salir de donde estás"),
      N("Las listas de venta en la web ya enseñan todas las fotos"),
    ],
  },
  {
    version: "0.7.0",
    items: [
      N("Más cartas: firmadas de Radiance, K/DA, Secret Garden, runas y promos que faltaban"),
      N("Los precios de Cardmarket se actualizan solos al entrar"),
      N("En el móvil, mantén pulsada una carta para seleccionar varias"),
      N("El escáner muestra solo las copias que estás añadiendo"),
      N("Más colores para la app y tus colecciones"),
    ],
  },
  {
    version: "0.6.0",
    items: [
      N("Escáner de cartas en Android: apunta la cámara y la carta entra en la lista"),
      N("Reconoce la carta por el código impreso y también por su ilustración"),
      N("Elige qué cartas de la lista guardar y en qué colección"),
    ],
  },
  {
    version: "0.5.1",
    items: [
      N("En el PC, actualiza Bulky desde Ajustes con un clic"),
      N("«Descargar» baja directamente el archivo de tu sistema"),
      N("Se sincroniza solo al volver la conexión"),
    ],
  },
  {
    version: "0.5.0",
    items: [
      N("Bulky en Android: tu colección en el móvil"),
      N("Entra con Google en el móvil y sincroniza con el PC"),
      N("Fotos de las cartas sin internet"),
      N("Salir solo desconecta ese aparato"),
    ],
  },
  {
    version: "0.4.0",
    items: [
      N("Entra con Google y ten tu colección igual en varios ordenadores"),
      N("Aviso al abrir si otro aparato tiene cambios"),
      N("Versiones anteriores guardadas 7 días en tu Drive"),
    ],
  },
  {
    version: "0.3.0",
    items: [
      N("Bulky se adapta a ventanas estrechas y a pantallas de móvil"),
      N("Cada cambio en tu colección queda apuntado, para poder sincronizar más adelante"),
      N("Fotos de las cartas preparadas para la futura app del móvil"),
    ],
  },
  {
    version: "0.2.2",
    items: [
      N("Bulky en inglés, francés y chino (Ajustes → Idioma)"),
      N("Fotos de las cartas guardadas en la app, sin depender de internet"),
      N("Promos, runas y fichas dentro de cada expansión"),
      N("Cartas prohibidas marcadas y avisadas en los mazos"),
      N("Botones − + en las cartas que recuerdan su colección"),
      N("Filtros de varias opciones y colecciones que se pueden reordenar"),
      N("Corregidos los dominios de algunas cartas de Radiance"),
      N("Aviso al abrir si hay una versión nueva"),
    ],
  },
  {
    version: "0.2.1",
    items: [
      N("Cambios mínimos en textos y filtros"),
    ],
  },
  {
    version: "0.2.0",
    items: [
      N("Nuevo nombre e icono: Bulky"),
      N("Buscador de cartas y listas (Ctrl F)"),
      N("Quitar, mover o vender cartas en bloque"),
      N("Eliminar cartas desde Colecciones"),
      N("Copia de seguridad completa"),
      N("Ficha de carta más clara"),
      N("Aviso al salir de Añadir cartas"),
      N("El chino sale como CN"),
    ],
  },
  {
    version: "0.1.0",
    items: [
      N("Primera versión"),
    ],
  },
];


/** Compara versiones tipo 1.2.3. Positivo si a es más nueva que b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/i, "").split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export interface UpdateInfo { version: string; notes: string; url: string; date: string }

export type DownloadOs = "android" | "windows" | "mac" | "other";

/** Archivo de cada sistema en la Release (los nombres que pone release.yml). */
const FILES: Record<Exclude<DownloadOs, "other">, (v: string) => string> = {
  android: (v) => `Bulky_${v}_android.apk`,
  windows: (v) => `Bulky_${v}_x64-setup.exe`,
  mac: (v) => `Bulky_${v}_universal.dmg`,
};

/**
 * Adónde lleva «Descargar»: directo al archivo de ese sistema (en Android se instala
 * encima sin perder nada; en el PC se abre el instalador). En otro sistema, la página de la versión.
 */
export function downloadUrl(info: UpdateInfo, os: DownloadOs): string {
  if (os === "other") return info.url;
  return info.url.replace(/\/releases\/.*$/, `/releases/download/v${info.version}/${FILES[os](info.version)}`);
}

/** Sistema en el que corre la app, para elegir el archivo que se descarga. */
export function currentOs(): DownloadOs {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "mac";
  return "other";
}

type Status = "idle" | "checking" | "latest" | "available" | "error";
interface UpdateState {
  status: Status;
  info: UpdateInfo | null;
  error: string | null;
  checkedAt: number | null;
  /** quiet: al abrir la app, sin mostrar errores. */
  check: (quiet?: boolean) => Promise<void>;
}

/** Consulta la última versión publicada en GitHub (Releases). */
export const useUpdates = create<UpdateState>()((set, get) => ({
  status: "idle",
  info: null,
  error: null,
  checkedAt: null,
  check: async (quiet = false) => {
    if (get().status === "checking") return;
    if (quiet && (!UPDATE_REPO || !isTauri())) return;
    if (!UPDATE_REPO) { set({ status: "error", error: t("Todavía no hay un sitio de actualizaciones configurado.") }); return; }
    if (!isTauri()) { set({ status: "error", error: t("Solo se puede buscar desde la app de escritorio.") }); return; }
    set({ status: "checking", error: null });
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      // Se mira la lista completa y no /releases/latest: esa no cuenta las versiones marcadas como "pre-release"
      const raw = await invoke<string>("fetch_url", { url: `https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=20` });
      type Rel = { tag_name?: string; body?: string; html_url?: string; published_at?: string; draft?: boolean };
      const list = (JSON.parse(raw) as Rel[]).filter((x) => !x.draft && /^v?\d+\.\d+/.test(x.tag_name ?? ""));
      const r = list.sort((a, b) => compareVersions(b.tag_name!, a.tag_name!))[0];
      if (!r?.tag_name) throw new Error(t("No hay ninguna versión publicada todavía."));
      const info: UpdateInfo = { version: r.tag_name.replace(/^v/i, ""), notes: r.body ?? "", url: r.html_url ?? `https://github.com/${UPDATE_REPO}/releases/latest`, date: r.published_at ?? "" };
      const newer = compareVersions(info.version, APP_VERSION) > 0;
      // Al abrir la app solo importa si hay una nueva; "tienes la última" se dice al pulsar el botón
      set({ status: newer ? "available" : quiet ? "idle" : "latest", info, checkedAt: Date.now() });
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      if (quiet) { set({ status: "idle" }); return; }
      set({ status: "error", error: /404/.test(m) ? t("No hay ninguna versión publicada todavía.") : t("No se pudo comprobar: {err}", { err: m }) });
    }
  },
}));
