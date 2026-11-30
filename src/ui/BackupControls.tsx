import { useEffect, useRef, useState } from "react";
import { applyBackup, backupFileName, makeBackup, parseBackup, type BackupSummary, type FullBackup } from "../core/backup";
import { download } from "../core/exporters";
import { locale, t } from "../core/i18n";


/** Botones "Hacer copia de seguridad" y "Restaurar copia", con la ventana para elegir cómo restaurar. */
export function BackupControls({ onDone, small }: { onDone?: (msg: string, bad?: boolean) => void; small?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ backup: FullBackup; summary: BackupSummary; name: string } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const [saving, setSaving] = useState(false);
  /** En la app de escritorio se abre "Guardar como" para elegir carpeta y nombre; en el navegador va a Descargas. */
  const save = async () => {
    const text = JSON.stringify(makeBackup());
    if (!("__TAURI_INTERNALS__" in window)) {
      download(backupFileName(), text, "application/json");
      onDone?.(t("Copia de seguridad guardada en tu carpeta de Descargas."));
      return;
    }
    setSaving(true);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const path = await invoke<string | null>("save_file", { name: backupFileName(), content: text });
      if (path) onDone?.(t("Copia de seguridad guardada en {path}", { path }));
    } catch (e) {
      onDone?.(t("No se pudo guardar la copia: {err}", { err: String((e as Error)?.message ?? e) }), true);
    } finally { setSaving(false); }
  };
  const pick = async (f?: File) => {
    if (!f) return;
    try { setPending({ ...parseBackup(await f.text()), name: f.name }); setConfirmReplace(false); }
    catch (e) { onDone?.((e as Error).message, true); }
  };
  const apply = (mode: "replace" | "merge") => {
    if (!pending) return;
    applyBackup(pending.backup, mode);
    onDone?.(mode === "replace" ? t("Copia restaurada: la app está como en la copia.") : t("Copia sumada a lo que ya tenías."));
    setPending(null);
  };

  useEffect(() => {
    if (!pending) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setPending(null); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [pending]);

  const s = pending?.summary;
  return (
    <>
      <button className={`btn${small ? " btn-sm" : ""}`} onClick={save} disabled={saving}>{saving ? t("Guardando…") : t("Hacer copia de seguridad")}</button>
      <button className={`btn${small ? " btn-sm" : ""}`} onClick={() => file.current?.click()}>{t("Restaurar copia")}</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {pending && s && (
        <div className="overlay" onClick={() => setPending(null)} role="presentation">
          <div className="confirm" role="dialog" aria-modal="true" aria-labelledby="bk-t" onClick={(e) => e.stopPropagation()}>
            <h2 id="bk-t">{t("Restaurar copia")}</h2>
            <p className="mono bk-file">{pending.name}{s.exportedAt ? ` · ${new Date(s.exportedAt).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</p>
            <ul className="bk-list">
              <li>{s.copies === 1 ? t("1 copia") : t("{n} copias", { n: s.copies })} {s.collections === 1 ? t("en 1 colección") : t("en {n} colecciones", { n: s.collections })}</li>
              {s.full ? (
                <>
                  <li>{s.decks === 1 ? t("1 mazo") : t("{n} mazos", { n: s.decks })}</li>
                  <li>{s.saleLists === 1 ? t("1 lista de venta") : t("{n} listas de venta", { n: s.saleLists })}{s.onSale ? ` (${s.onSale === 1 ? t("1 copia") : t("{n} copias", { n: s.onSale })})` : ""}</li>
                  <li>{s.images === 1 ? t("1 foto tuya y tus ajustes") : t("{n} fotos tuyas y tus ajustes", { n: s.images })}</li>
                </>
              ) : <li className="muted">{t("Copia antigua: solo trae cartas y colecciones.")}</li>}
            </ul>
            {confirmReplace ? (
              <>
                <p className="bk-warn">{t("Todo lo que tienes ahora en la app se cambiará por lo de la copia. Lo que no esté en la copia se perderá.")}</p>
                <div className="confirm-actions">
                  <span style={{ flex: 1 }} />
                  <button className="btn" onClick={() => setConfirmReplace(false)}>{t("Volver")}</button>
                  <button className="btn btn-danger-solid" onClick={() => apply("replace")}>{t("Sí, reemplazar todo")}</button>
                </div>
              </>
            ) : (
              <>
                <p>{t("¿Cómo la quieres restaurar?")}</p>
                <div className="bk-opts">
                  <button className="bk-opt" onClick={() => setConfirmReplace(true)}>
                    <b>{t("Reemplazar todo")}</b><span>{t("La app queda exactamente como en la copia. Úsalo al pasar a un PC nuevo o a una instalación nueva.")}</span>
                  </button>
                  <button className="bk-opt" onClick={() => apply("merge")}>
                    <b>{t("Sumar a lo que tengo")}</b><span>{t("Suma las cartas y añade colecciones, mazos, listas y fotos que no tengas. No cambia tus ajustes.")}</span>
                  </button>
                </div>
                <div className="confirm-actions"><span style={{ flex: 1 }} /><button className="btn" onClick={() => setPending(null)}>{t("Cancelar")}</button></div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
