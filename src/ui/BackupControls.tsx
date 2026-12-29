import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { backupFileName, makeBackup, parseBackup, summarizeBackup, type BackupSummary, type FullBackup } from "../core/backup";
import { backupOf, listAutoCopies, restoreSafely, type AutoCopy } from "../core/autoBackup";
import { download } from "../core/exporters";
import { locale, t } from "../core/i18n";
import { isTauri } from "../core/platform";
import { notify } from "./Toast";
import { GAP } from "./icons";

/** Botones "Hacer copia de seguridad" y "Restaurar copia", con la ventana para elegir cómo restaurar. */
export function BackupControls({ small, menu }: { small?: boolean; menu?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ backup: FullBackup; summary: BackupSummary; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  /** En la app de escritorio se abre "Guardar como" para elegir carpeta y nombre; en el navegador va a Descargas. */
  const save = async () => {
    const text = JSON.stringify(makeBackup());
    if (!isTauri()) {
      await download(backupFileName(), text, "application/json");
      notify(t("Copia de seguridad guardada en tu carpeta de Descargas."));
      return;
    }
    setSaving(true);
    try {
      const path = await download(backupFileName(), text, "application/json");
      if (path) notify(t("Copia de seguridad guardada en {path}", { path }));
    } catch (e) {
      notify(t("No se pudo guardar la copia: {err}", { err: String((e as Error)?.message ?? e) }), true);
    } finally { setSaving(false); }
  };
  const pick = async (f?: File) => {
    if (!f) return;
    try { setPending({ ...parseBackup(await f.text()), name: f.name }); }
    catch (e) { notify((e as Error).message, true); }
  };

  return (
    <>
      <button className={menu ? undefined : `btn${small ? " btn-sm" : ""}`} role={menu ? "menuitem" : undefined} onClick={save} disabled={saving}>{saving ? t("Guardando…") : t("Hacer copia de seguridad")}</button>
      <button className={menu ? undefined : `btn${small ? " btn-sm" : ""}`} role={menu ? "menuitem" : undefined} onClick={() => file.current?.click()}>{t("Restaurar copia")}</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {pending && createPortal(<RestoreDialog {...pending} onClose={() => setPending(null)} />, document.body)}
    </>
  );
}

/** Ventana para elegir cómo restaurar una copia. Antes de cambiar nada se guarda lo que hay ahora. */
function RestoreDialog({ backup, summary: s, name, onClose }: { backup: FullBackup; summary: BackupSummary; name: string; onClose: () => void }) {
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const apply = async (mode: "replace" | "merge") => {
    setBusy(true);
    try {
      await restoreSafely(backup, mode);
      notify(mode === "replace" ? t("Copia restaurada. Lo que tenías antes está en Ajustes → Tus datos.") : t("Copia sumada a lo que ya tenías."));
    } catch (e) {
      notify(t("No se ha restaurado nada: {err}", { err: String((e as Error)?.message ?? e) }), true);
    }
    onClose();
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="confirm" role="dialog" aria-modal="true" aria-labelledby="bk-t" onClick={(e) => e.stopPropagation()}>
        <h2 id="bk-t">{t("Restaurar copia")}</h2>
        <p className="mono bk-file">{name}{s.exportedAt ? `${GAP}${new Date(s.exportedAt).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</p>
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
            <p className="bk-warn">{t("Todo lo que tienes ahora en la app se cambiará por lo de la copia. Antes se guarda una copia de lo que tienes en Ajustes → Tus datos.")}</p>
            <div className="confirm-actions">
              <span style={{ flex: 1 }} />
              <button className="btn" onClick={() => setConfirmReplace(false)}>{t("Volver")}</button>
              <button className="btn btn-danger-solid" disabled={busy} onClick={() => apply("replace")}>{t("Sí, reemplazar todo")}</button>
            </div>
          </>
        ) : (
          <>
            <p>{t("¿Cómo la quieres restaurar?")}</p>
            <div className="bk-opts">
              <button className="bk-opt" onClick={() => setConfirmReplace(true)}>
                <b>{t("Reemplazar todo")}</b><span>{t("La app queda exactamente como en la copia. Úsalo al pasar a un PC nuevo o a una instalación nueva.")}</span>
              </button>
              <button className="bk-opt" disabled={busy} onClick={() => apply("merge")}>
                <b>{t("Sumar a lo que tengo")}</b><span>{t("Suma las cartas y añade colecciones, mazos, listas y fotos que no tengas. No cambia tus ajustes.")}</span>
              </button>
            </div>
            <div className="confirm-actions"><span style={{ flex: 1 }} /><button className="btn" onClick={onClose}>{t("Cancelar")}</button></div>
          </>
        )}
      </div>
    </div>
  );
}

/** Copias que la app guarda sola en este aparato, para volver a una de ellas. */
export function AutoCopies() {
  const [list, setList] = useState<AutoCopy[] | null>(null);
  const [pick, setPick] = useState<{ backup: FullBackup; summary: BackupSummary; name: string } | null>(null);
  const load = () => { listAutoCopies().then(setList).catch(() => setList([])); };
  useEffect(load, []);
  const kind = (c: AutoCopy) => (c.kind === "daily" ? t("Copia del día") : t("Antes de restaurar"));
  return (
    <div className="set-line set-autos">
      <span className="set-name">{t("Copias automáticas")}<small>{t("Se guardan solo en este dispositivo: una al día, sin fotos, y otra completa antes de restaurar.")}</small></span>
      {list && !list.length && <small className="muted">{t("Todavía no hay ninguna.")}</small>}
      {!!list?.length && (
        <ul>
          {list.map((c) => {
            const n = Object.values(c.backup.entries).reduce((a, x) => a + x, 0);
            return (
              <li key={c.id}>
                <span>{new Date(c.at).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}<small>{kind(c)}{GAP}{n === 1 ? t("1 copia") : t("{n} copias", { n })}</small></span>
                <button className="btn btn-sm" onClick={() => { const backup = backupOf(c); setPick({ backup, summary: summarizeBackup(backup), name: kind(c) }); }}>{t("Restaurar")}</button>
              </li>
            );
          })}
        </ul>
      )}
      {pick && <RestoreDialog {...pick} onClose={() => { setPick(null); load(); }} />}
    </div>
  );
}
