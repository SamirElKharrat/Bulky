import { useEffect, useRef, useState } from "react";
import { resizeImage } from "../core/exporters";
import { useStore, type Collection } from "../core/store";
import { t } from "../core/i18n";
import { GAP } from "./icons";

export const COLL_COLORS = [
  "#C8324A", "#E5484D", "#F2725C", "#E8761C", "#F0A03C", "#C99A00", "#E3C01F", "#93B52E", "#4F8A3C", "#2D7A4B", "#1FA66A", "#127F78",
  "#16A5B8", "#4BA3E8", "#2C72D6", "#24478F", "#4558C9", "#7A78E6", "#8445D6", "#B072E0", "#B83C74", "#E56BA5", "#8A5A3C", "#5F636B",
];
const DEFAULT_COLOR = "#4558C9";

/** Ventana para crear o editar una colección: nombre, color e imagen opcional. */
export function CollectionDialog({ initial, onClose, onSaved }: { initial?: Collection; onClose: () => void; onSaved?: (c: Collection) => void }) {
  const saveCollection = useStore((s) => s.saveCollection);
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? DEFAULT_COLOR);
  const [image, setImage] = useState<string | null>(initial?.image ?? null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const save = () => {
    if (!name.trim()) { setError(t("Ponle un nombre a la colección.")); return; }
    const c: Collection = { id: initial?.id ?? crypto.randomUUID(), name: name.trim(), color, image, createdAt: initial?.createdAt ?? Date.now() };
    saveCollection(c);
    onSaved?.(c);
    onClose();
  };
  const pick = async (f?: File) => {
    if (!f) return;
    try { setImage(await resizeImage(f, 900)); } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="coll-dlg-t" onClick={(e) => e.stopPropagation()} style={{ ["--acc" as string]: color }}>
        <h2 id="coll-dlg-t">{initial ? t("Editar colección") : t("Nueva colección")}</h2>
        <div className="field">
          <label className="lbl" htmlFor="coll-name">{t("Nombre")}</label>
          <input ref={input} id="coll-name" type="text" value={name} placeholder={t("Caja bulk 1, Carpeta Rares…")} onChange={(e) => { setName(e.target.value); setError(null); }}
            onKeyDown={(e) => e.key === "Enter" && save()} />
        </div>
        <div className="field">
          <span className="lbl">{t("Color")}</span>
          <div className="swatches">
            {COLL_COLORS.map((c) => <button key={c} className={`sw${c === color ? " on" : ""}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={t("Color {c}", { c })} aria-pressed={c === color} />)}
          </div>
        </div>
        <div className="field">
          <span className="lbl">{t("Imagen (opcional)")}</span>
          <div className="row">
            <button className="btn btn-sm" onClick={() => file.current?.click()}>{image ? t("Cambiar imagen") : t("Subir imagen")}</button>
            {image && <button className="btn btn-sm btn-quiet" onClick={() => setImage(null)}>{t("Quitar imagen")}</button>}
            <span className="hint">{image ? "" : t("Sin imagen se usa solo el color.")}</span>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        </div>
        <div className="field">
          <span className="lbl">{t("Vista previa")}</span>
          <div className="binder static" style={binderStyle({ color, image })}>
            <div className="b"><span className="n">{name || t("Sin nombre")}</span><span className="s">{t("{n} copias", { n: 0 })}</span></div>
          </div>
        </div>
        {error && <div className="notice bad">{error}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>{t("Cancelar")}</button>
          <button className="btn btn-primary" onClick={save}>{initial ? t("Guardar") : t("Crear colección")}</button>
        </div>
      </div>
    </div>
  );
}

export const binderStyle = (c: { color: string; image?: string | null }) =>
  ({ ["--c" as string]: c.color, ["--art" as string]: c.image ? `url("${c.image}")` : "none" }) as React.CSSProperties;

/** Ventana para elegir en qué colección se guarda lo que vas a añadir. */
export function DestinationDialog({ copies, onPick, onClose, title, hint }: { copies: number; onPick: (id: string) => void; onClose: () => void; title?: string; hint?: string }) {
  const collections = useStore((s) => s.collections);
  const entries = useStore((s) => s.entries);
  const last = useStore((s) => s.lastCollection);
  const [sel, setSel] = useState(collections.some((c) => c.id === last) ? last : collections[0]?.id);
  const [creating, setCreating] = useState(false);
  const counts = new Map<string, number>();
  for (const [k, v] of Object.entries(entries)) { const c = k.split("|")[3]; counts.set(c, (counts.get(c) ?? 0) + v); }
  const chosen = collections.find((c) => c.id === sel);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (creating) return; if (e.key === "Escape") onClose(); if (e.key === "Enter" && sel) onPick(sel); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [creating, sel, onClose, onPick]);

  if (creating) return <CollectionDialog onClose={() => setCreating(false)} onSaved={(c) => setSel(c.id)} />;
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="dest-t" onClick={(e) => e.stopPropagation()} style={{ ["--acc" as string]: chosen?.color }}>
        <h2 id="dest-t">{title ?? (copies === 1 ? t("¿Dónde guardas esta copia?") : t("¿Dónde guardas estas {n} copias?", { n: copies }))}</h2>
        {hint && <p className="muted" style={{ margin: 0 }}>{hint}</p>}
        <div className="dest-list" role="radiogroup">
          {collections.map((c) => (
            <button key={c.id} role="radio" aria-checked={c.id === sel} className={`dest-opt${c.id === sel ? " on" : ""}`} style={{ ["--c" as string]: c.color }}
              onClick={() => setSel(c.id)} onDoubleClick={() => onPick(c.id)}>
              <span className="dot" />
              <span><b>{c.name}</b><small>{(counts.get(c.id) ?? 0) === 1 ? t("1 copia") : t("{n} copias", { n: counts.get(c.id) ?? 0 })}{c.id === last ? `${GAP}${t("usada la última vez")}` : ""}</small></span>
            </button>
          ))}
        </div>
        <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setCreating(true)}>+ {t("Nueva colección")}</button>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>{t("Cancelar")}</button>
          <button className="btn btn-primary" disabled={!sel} onClick={() => sel && onPick(sel)}>{t("Guardar en {name}", { name: chosen?.name ?? "…" })}</button>
        </div>
      </div>
    </div>
  );
}
