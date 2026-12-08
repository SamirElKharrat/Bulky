import { t } from "../core/i18n";
import { useSync } from "../core/sync/engine";

/** Nube junto a Ajustes con el estado de la sincronización. Sin cuenta no se ve. */
export function SyncBadge({ onClick }: { onClick: () => void }) {
  const status = useSync((s) => s.status);
  if (status === "off") return null;
  const label = {
    ok: t("Sincronizado con Google Drive"),
    checking: t("Sincronizando…"),
    uploading: t("Sincronizando…"),
    downloading: t("Sincronizando…"),
    pending: t("Cambios sin subir"),
    error: t("Error al sincronizar"),
    auth: t("Vuelve a entrar con Google."),
  }[status];
  return (
    <button className={`sync-badge s-${status}`} onClick={onClick} title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.6 4.2 4.2 0 0 0 7 18z" /></svg>
      {status !== "ok" && <i />}
    </button>
  );
}
