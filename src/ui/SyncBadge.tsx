import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../core/i18n";
import { syncNow, useSync } from "../core/sync/engine";

/** Nube junto a Ajustes con el estado de la sincronización: al tocarla sincroniza sin moverte de donde estás. Sin cuenta no se ve. */
export function SyncBadge({ onSignIn }: { onSignIn: () => void }) {
  const status = useSync((s) => s.status);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(id);
  }, [msg]);
  if (status === "off") return null;
  const label = {
    ok: t("Sincronizado con Google Drive"),
    checking: t("Sincronizando…"),
    uploading: t("Sincronizando…"),
    downloading: t("Sincronizando…"),
    pending: t("Cambios sin subir"),
    error: t("Error al sincronizar"),
    auth: t("Vuelve a entrar con Google."),
  };
  const working = status === "checking" || status === "uploading" || status === "downloading";
  const run = async () => {
    if (working) return;
    setMsg(null);
    await syncNow("button");
    const s = useSync.getState();
    if (s.prompt || s.status === "off") return; // ya sale la pregunta de qué datos quedarse
    if (s.status === "auth") onSignIn(); // solo aquí hace falta ir a Ajustes: hay que volver a entrar
    setMsg(s.error ?? label[s.status]);
  };
  return (
    <>
      <button className={`sync-badge s-${status}`} onClick={() => void run()} aria-busy={working} title={`${label[status]} · ${t("Sincronizar ahora")}`} aria-label={`${label[status]} · ${t("Sincronizar ahora")}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.2 4.2 0 0 0 7 18z" /></svg>
        {status !== "ok" && <i />}
      </button>
      {msg && createPortal(<div className="toast" role="status">{msg}</div>, document.body)}
    </>
  );
}
