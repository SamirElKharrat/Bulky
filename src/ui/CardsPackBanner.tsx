import { ensureCardsPack, useCardsPack } from "../core/cardsPack";
import { t } from "../core/i18n";

/** Android: franja encima de la barra de abajo mientras se descargan las fotos de las cartas. */
export function CardsPackBanner({ onInstalled }: { onInstalled: () => void }) {
  const { state, done, total } = useCardsPack();
  if (state === "error") {
    return (
      <div className="pack-banner bad" role="status">
        <span>{t("No se pudieron descargar las fotos.")}</span>
        <button className="btn btn-sm" onClick={() => ensureCardsPack().then((n) => n && onInstalled())}>{t("Reintentar")}</button>
      </div>
    );
  }
  // Solo se enseña cuando de verdad se está bajando algo (si ya están, la comprobación es instantánea)
  if (state !== "downloading" || !total) return null;
  const pct = Math.min(100, Math.floor((done / total) * 100));
  return (
    <div className="pack-banner" role="status">
      <span>{t("Descargando fotos de las cartas… {pct}%", { pct })}</span>
      <div className="pack-bar"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
