import { create } from "zustand";
import en from "../i18n/en.json";
import fr from "../i18n/fr.json";
import zh from "../i18n/zh.json";

/**
 * Idiomas de la interfaz. El texto en español es la clave: t("Buscar") devuelve "Search" en inglés.
 * Si a un idioma le falta una frase, se muestra en español.
 * Variables: t("Tienes {n} copias", { n: 3 }).
 * Contexto: t("Todos|idiomas") se ve "Todos" en español y permite otra traducción que t("Todos").
 * Para comprobar que no falta nada: node scripts/i18n-check.mjs
 */
export type UiLang = "es" | "en" | "fr" | "zh";

export const UI_LANGS: { id: UiLang; label: string; locale: string }[] = [
  { id: "es", label: "Español", locale: "es-ES" },
  { id: "en", label: "English", locale: "en-GB" },
  { id: "fr", label: "Français", locale: "fr-FR" },
  { id: "zh", label: "中文", locale: "zh-CN" },
];

const DICTS: Record<UiLang, Record<string, string>> = { es: {}, en, fr, zh };

let current: UiLang = "es";
try { const v = localStorage.getItem("bs-lang"); if (v && v in DICTS) current = v as UiLang; } catch { /* sin almacenamiento */ }

export const getUiLang = () => current;
/** Para que la interfaz se vuelva a pintar al cambiar de idioma. */
export const useUiLang = create<{ lang: UiLang }>(() => ({ lang: current }));
export function setUiLang(l: UiLang) {
  current = l;
  useUiLang.setState({ lang: l });
  try { localStorage.setItem("bs-lang", l); } catch { /* sin almacenamiento */ }
  document.documentElement.lang = l;
}
if (typeof document !== "undefined") document.documentElement.lang = current;

/** Configuración regional para fechas y números ("es-ES", "en-GB"…). */
export const locale = () => UI_LANGS.find((x) => x.id === current)!.locale;

/** Traduce un texto escrito en español. */
export function t(es: string, vars?: Record<string, string | number>): string {
  // "Todos|idiomas": lo que va tras | solo distingue frases iguales en español con otra traducción
  let s = DICTS[current][es] || es.replace(/\|[^|]*$/, "");
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** Marca un texto para traducir más tarde (en listas y constantes). Devuelve el mismo texto. */
export const N = (es: string) => es;

/** Pone un nombre entre las comillas del idioma: "Mi bulk", « Mi bulk », “Mi bulk”. */
export const q = (s = "") => (current === "fr" ? `« ${s} »` : current === "zh" ? `“${s}”` : `"${s}"`);

/** Número con el formato del idioma. */
export const num = (v: number, opts?: Intl.NumberFormatOptions) => v.toLocaleString(locale(), opts);
