import { useRef } from "react";
import type { SetMeta } from "../core/types";
import { resizeImage } from "../core/exporters";
import { useStore } from "../core/store";
import { eur } from "../core/prices";
import { notify } from "./Toast";
import { locale, t } from "../core/i18n";

/** Qué parte de la expansión tienes, de 0 a 100. */
export const pctOf = (set: SetMeta, owned: number) => (set.base ? Math.min(100, Math.round((owned / set.base) * 100)) : 0);

/** Cuadradito de una expansión en el móvil: portada, código, nombre y cuánto llevas. */
export function CoverTile({ set, owned, onOpen }: { set: SetMeta; owned: number; onOpen: () => void }) {
  const custom = useStore((s) => s.covers[set.id]);
  const art = custom ?? set.art;
  const pct = pctOf(set, owned);
  return (
    <button className="cv-tile" onClick={onOpen} style={{ ["--sc" as string]: set.color, ["--art" as string]: art ? `url("${art}")` : "none" }}
      aria-label={`${t("Abrir {name}", { name: set.name })} · ${pct}%`}>
      <em>{set.id}</em>
      <b>{set.short ?? set.name}</b>
      <span>{pct}%</span>
      <i><u style={{ width: `${pct}%` }} /></i>
    </button>
  );
}

/** Tapa de carpeta: arte de la expansión o edición especial, lomo de color y progreso. */
export function Cover({ set, owned, copies, value, onOpen }: { set: SetMeta; owned: number; copies: number; value?: number | null; onOpen: () => void }) {
  const custom = useStore((s) => s.covers[set.id]);
  const setCover = useStore((s) => s.setCover);
  const file = useRef<HTMLInputElement>(null);
  const art = custom ?? set.art;
  const pct = pctOf(set, owned);

  const pick = async (f?: File) => {
    if (!f) return;
    try { setCover(set.id, await resizeImage(f)); } catch (e) { notify((e as Error).message, true); }
  };

  return (
    <div
      className="cover" role="button" tabIndex={0}
      style={{ ["--sc" as string]: set.color, ["--art" as string]: art ? `url("${art}")` : "none" }}
      onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      aria-label={t("Abrir {name}", { name: set.name })}
    >
      <div className="cover-edit" onClick={(e) => e.stopPropagation()}>
        <span role="button" tabIndex={0} onClick={() => file.current?.click()} onKeyDown={(e) => e.key === "Enter" && file.current?.click()}>{t("Cambiar foto")}</span>
        {custom && <span role="button" tabIndex={0} onClick={() => setCover(set.id, null)} onKeyDown={(e) => e.key === "Enter" && setCover(set.id, null)}>{t("Original")}</span>}
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <div className="body">
        <div className="top">
          <div>
            <div className="nm">{set.name}</div>
            <div className="sub">
              {set.release ? new Date(set.release).toLocaleDateString(locale(), { month: "short", year: "numeric" }) : ""}
              {set.note ? ` · ${set.note}` : ""}
            </div>
          </div>
          <div className="tape"><b>{set.id}</b><span>{set.number != null ? String(set.number).padStart(2, "0") : "★"}</span></div>
        </div>
        {set.base > 0 && (
          <>
            <div className="pct-row">
              <span className={`pct${pct === 100 ? " full" : ""}`}>{pct}<small>%</small></span>
              <span className="nums-col"><span>{set.kind === "special" ? t("{owned} / {base} cartas", { owned, base: set.base }) : t("{owned} / {base} base", { owned, base: set.base })}</span><span>{copies === 1 ? t("1 copia") : t("{n} copias", { n: copies })}</span>{value != null && copies > 0 && <span className="cover-value">{eur(value)}</span>}</span>
            </div>
            <div className="track"><i style={{ width: `${pct}%` }} /></div>
          </>
        )}
      </div>
    </div>
  );
}
