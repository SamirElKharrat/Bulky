import { useEffect, useRef, useState } from "react";
import { t } from "../core/i18n";
import { Ic } from "./icons";

export interface MOption { value: string; label: string }

/** Desplegable en el que se pueden marcar varias opciones. Vacío = todas. */
export function MultiSelect({ id, options, value, onChange, all = t("Todos") }: {
  id?: string;
  options: MOption[];
  value: Set<string>;
  onChange: (v: Set<string>) => void;
  all?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const picked = options.filter((o) => value.has(o.value));
  const text = !picked.length ? all : (picked.length === 1 ? t("1 elegido") : t("{n} elegidos", { n: picked.length }));
  const flip = (v: string) => { const n = new Set(value); n.has(v) ? n.delete(v) : n.add(v); onChange(n); };

  return (
    <div className="msel" ref={ref}>
      <button id={id} type="button" className={`msel-btn${picked.length ? " on" : ""}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{text}</span><Ic n="down" />
      </button>
      {open && (
        <div className="msel-pop" role="listbox" aria-multiselectable="true">
          {options.map((o) => (
            <label key={o.value} className="msel-opt">
              <input type="checkbox" checked={value.has(o.value)} onChange={() => flip(o.value)} /> {o.label}
            </label>
          ))}
          {picked.length > 0 && <button type="button" className="btn btn-sm btn-quiet" onClick={() => onChange(new Set())}>{all}</button>}
        </div>
      )}
      {picked.length > 0 && (
        <div className="msel-chips">
          {picked.map((o) => (
            <span key={o.value} className="msel-chip">
              {o.label}
              <button type="button" onClick={() => flip(o.value)} aria-label={t("Quitar {label}", { label: o.label })}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
