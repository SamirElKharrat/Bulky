import { useState } from "react";
import { useStore } from "../core/store";
import { locale, t } from "../core/i18n";
import { resolvePrompt, useSync } from "../core/sync/engine";
import { GAP } from "./icons";

const when = (d: string | number) => new Date(d).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const counts = (s: { copies: number; collections: number; decks: number; saleLists: number }) => t("{copies} copias, {collections} colecciones, {decks} mazos, {lists} listas de venta",
  { copies: s.copies, collections: s.collections, decks: s.decks, lists: s.saleLists });

/** Tapa la app mientras se comprueba Drive o hasta que se contesta qué versión usar. */
export function SyncPrompt() {
  const { prompt, blocking, status } = useSync();
  const here = useStore((s) => s.sync.deviceName);
  const [busy, setBusy] = useState(false);
  if (!prompt && !blocking) return null;
  const choose = async (c: "remote" | "local") => { setBusy(true); try { await resolvePrompt(c); } finally { setBusy(false); } };

  return (
    <div className="overlay sync-overlay" role="presentation">
      {!prompt ? (
        <div className="sync-loading" role="status" aria-live="polite">
          <div className="sync-ring" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.2 4.2 0 0 0 7 18z" /></svg>
          </div>
          <b>{t("Sincronizando con Google Drive")}</b>
          <span className="muted">{status === "uploading" ? t("Subiendo tus datos…") : status === "downloading" ? t("Cargando tus datos…") : t("Comprobando cambios…")}</span>
        </div>
      ) : prompt.kind === "load" ? (
        <div className="modal sync-modal" role="alertdialog" aria-modal="true" aria-labelledby="sync-t">
          <h2 id="sync-t">{t("Hay cambios del {device} de {when}", { device: prompt.remote.deviceName || t("otro aparato"), when: when(prompt.remote.savedAt) })}</h2>
          <p className="muted">{t("Cárgalos antes de seguir para tener lo mismo en todos tus aparatos.")}</p>
          <button className="btn btn-primary" disabled={busy} onClick={() => choose("remote")}>{busy ? t("Cargando…") : t("Cargar ahora")}</button>
        </div>
      ) : (
        <div className="modal sync-modal" role="alertdialog" aria-modal="true" aria-labelledby="sync-t">
          <h2 id="sync-t">{prompt.first ? t("Ya tienes datos en este aparato y en tu Drive. ¿Cuáles quieres usar?") : t("Este aparato y {device} tienen cambios distintos. ¿Con cuál te quedas?", { device: prompt.remote.deviceName || t("otro aparato") })}</h2>
          <div className="sync-sides">
            {([["local", here || t("Este aparato"), t("Este aparato"), prompt.local.savedAt, prompt.local], ["remote", prompt.remote.deviceName || t("otro aparato"), t("En tu Drive"), prompt.remote.savedAt, prompt.remote]] as const).map(([c, name, sub, date, s]) => (
              <div key={c} className="sync-side">
                <b>{name}</b>
                <small className="muted">{sub}{GAP}{when(date)}</small>
                <span>{counts(s)}</span>
                <button className="btn btn-primary" disabled={busy} onClick={() => choose(c)}>{t("Quedarme con esta")}</button>
              </div>
            ))}
          </div>
          <p className="hint">{t("La otra versión se guarda en tu Drive 7 días (Ajustes → Cuenta y sincronización → Versiones anteriores).")}</p>
        </div>
      )}
    </div>
  );
}
