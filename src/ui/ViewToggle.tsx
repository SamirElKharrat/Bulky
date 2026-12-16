import { t } from "../core/i18n";

/** Cambia entre cuadrícula y lista. Solo iconos: el nombre va para el lector de pantalla y al pasar el ratón. */
export function ViewToggle({ view, onView }: { view: "grid" | "list"; onView: (v: "grid" | "list") => void }) {
  return (
    <div className="toggle view-toggle" role="group" aria-label={t("Vista")}>
      <button aria-pressed={view === "grid"} onClick={() => onView("grid")} aria-label={t("Cuadrícula")} title={t("Cuadrícula")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" /></svg>
      </button>
      <button aria-pressed={view === "list"} onClick={() => onView("list")} aria-label={t("Lista")} title={t("Lista")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></svg>
      </button>
    </div>
  );
}
