import { useEffect, useState } from "react";
import type { Catalog } from "../core/catalog";
import { useStore, type Theme } from "../core/store";
import { PROFILES, canRefreshPrices, usePrices, useProfileStore } from "../core/prices";
import { COLL_COLORS } from "./CollectionDialog";
import { APP_VERSION, CHANGELOG, currentOs, downloadUrl, useUpdates } from "../core/updates";
import { canSelfUpdate, installUpdate } from "../core/selfUpdate";
import { openExternal } from "../core/news";
import { BackupControls } from "./BackupControls";
import { SyncSection } from "./SyncSection";
import { usePhone } from "./usePhone";
import { isAndroid } from "../core/platform";
import { useScanPrefs } from "../core/scan/prefs";
import { N, UI_LANGS, locale, setUiLang, t, useUiLang } from "../core/i18n";

export type TextSize = "normal" | "large" | "xlarge";
export const TEXT_SIZES: { id: TextSize; label: string; zoom: number }[] = [
  { id: "normal", label: N("Normal"), zoom: 1 },
  { id: "large", label: N("Grande"), zoom: 1.12 },
  { id: "xlarge", label: N("Muy grande"), zoom: 1.25 },
];

type SectionId = "apariencia" | "precios" | "datos" | "cuenta" | "acerca";
/** Secciones de Ajustes. Para añadir opciones nuevas: una fila en su sección, o una sección nueva aquí. */
const SECTIONS: { id: SectionId; label: string; hint: string }[] = [
  { id: "apariencia", label: N("Apariencia"), hint: N("Idioma, tema, color y texto") },
  { id: "precios", label: N("Precios"), hint: N("Precio de Cardmarket que se muestra") },
  { id: "datos", label: N("Tus datos"), hint: N("Copia de seguridad") },
  { id: "cuenta", label: N("Cuenta"), hint: N("Google Drive y sincronización") },
  { id: "acerca", label: N("Acerca de"), hint: N("Versión y actualizaciones") },
];

/**
 * Ajustes: en el PC, secciones a la izquierda y su contenido a la derecha;
 * en el móvil, la lista de secciones y cada una en su pantalla (atrás vuelve a la lista).
 */
export function SettingsPanel({ cat, onClose }: { cat: Catalog | null; onClose: () => void }) {
  const phone = usePhone();
  const [picked, setPicked] = useState<SectionId | null>(null);
  const current: SectionId | null = picked ?? (phone ? null : "apariencia");
  const updateReady = useUpdates((s) => s.status === "available");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (phone && picked) setPicked(null); else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, phone, picked]);

  const title = phone && current ? t(SECTIONS.find((x) => x.id === current)!.label) : t("Ajustes");
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-t" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head set-head">
          {phone && current && <button className="btn btn-quiet btn-sm set-back" onClick={() => setPicked(null)} aria-label={t("Volver a Ajustes")}>‹</button>}
          <h2 id="settings-t">{title}</h2>
          <button className="btn btn-quiet btn-sm close-x" onClick={onClose} aria-label={t("Cerrar ajustes")}>✕</button>
        </div>
        <div className="set-layout">
          {(!phone || !current) && (
            <nav className="set-nav" aria-label={t("Secciones de ajustes")}>
              {SECTIONS.map((x) => (
                <button key={x.id} aria-current={current === x.id ? "page" : undefined} onClick={() => setPicked(x.id)}>
                  <span className="set-nav-t">{t(x.label)}{x.id === "acerca" && updateReady && <i className="upd-dot" aria-label={t("Hay una versión nueva")} />}</span>
                  <small>{t(x.hint)}</small>
                </button>
              ))}
            </nav>
          )}
          {current && (
            <div className="set-pane" key={current}>
              {!phone && <h3 className="set-title">{t(SECTIONS.find((x) => x.id === current)!.label)}</h3>}
              {current === "apariencia" && <AppearanceSection />}
              {current === "precios" && <PricesSection cat={cat} />}
              {current === "datos" && <DataSection />}
              {current === "cuenta" && <SyncSection heading={false} />}
              {current === "acerca" && <AboutSection cat={cat} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AppearanceSection() {
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const textSize = useStore((s) => s.textSize);
  const setTextSize = useStore((s) => s.setTextSize);
  const accent = useStore((s) => s.accent);
  const setAccent = useStore((s) => s.setAccent);
  const uiLang = useUiLang((s) => s.lang);
  return (
    <div className="set-box">
      <div className="set-line">
        <span className="set-name">{t("Idioma")}</span>
        <div className="toggle" role="group" aria-label={t("Idioma")}>
          {UI_LANGS.map((l) => <button key={l.id} lang={l.id} aria-pressed={uiLang === l.id} onClick={() => setUiLang(l.id)}>{l.label}</button>)}
        </div>
      </div>
      <div className="set-line">
        <span className="set-name">{t("Tema")}</span>
        <div className="toggle" role="group" aria-label={t("Tema")}>
          {(["system", "light", "dark"] as Theme[]).map((th) => (
            <button key={th} aria-pressed={theme === th} onClick={() => setTheme(th)}>{th === "system" ? t("Auto") : th === "light" ? t("Claro") : t("Oscuro")}</button>
          ))}
        </div>
      </div>
      <div className="set-line">
        <span className="set-name">{t("Color")}<small>{t("Color de los botones y detalles de la app")}</small></span>
        <div className="swatches sm" role="radiogroup" aria-label={t("Color de la app")}>
          {COLL_COLORS.map((c) => <button key={c} role="radio" aria-checked={accent === c} className={`sw${accent === c ? " on" : ""}`} style={{ background: c }} onClick={() => setAccent(c)} aria-label={t("Color {c}", { c })} />)}
        </div>
      </div>
      <div className="set-line">
        <span className="set-name">{t("Tamaño del texto")}</span>
        <div className="toggle" role="group" aria-label={t("Tamaño del texto")}>
          {TEXT_SIZES.map((ts) => <button key={ts.id} aria-pressed={textSize === ts.id} onClick={() => setTextSize(ts.id)}>{t(ts.label)}</button>)}
        </div>
      </div>
    </div>
  );
}

function PricesSection({ cat }: { cat: Catalog | null }) {
  const profile = useProfileStore((s) => s.profile);
  const setProfile = useProfileStore((s) => s.setProfile);
  const { createdAt, status, error, refresh, map } = usePrices();
  return (
    <div className="set-box">
      <div className="set-line">
        <span className="set-name">{t("Precio que se muestra")}<small>{t("Se usa en cartas, colecciones, mazos y listas de venta")}</small></span>
        <div className="toggle" role="group" aria-label={t("Precio de Cardmarket")}>
          {PROFILES.map((pr) => <button key={pr.id} aria-pressed={profile === pr.id} onClick={() => setProfile(pr.id)}>{t(pr.label)}</button>)}
        </div>
      </div>
      <div className="set-line">
        <span className="set-name">{t("Actualizados")}<small>{createdAt ? t("{fecha} · {n} cartas", { fecha: fmt(createdAt), n: map.size }) : status === "loading" ? t("Cargando…") : t("Sin descargar")}</small></span>
        {canRefreshPrices()
          ? <button className="btn btn-sm" disabled={status === "updating" || !cat} onClick={() => cat && refresh(cat)}>{status === "updating" ? t("Descargando…") : t("Actualizar")}</button>
          : <small className="muted">{t("Solo en la app de escritorio")}</small>}
      </div>
      {error && <p className="set-msg bad">{error}</p>}
    </div>
  );
}

function DataSection() {
  const [dataMsg, setDataMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  return (
    <div className="set-box">
      <div className="set-line">
        <span className="set-name">{t("Copia de seguridad")}<small>{t("Cartas, mazos, ventas, fotos y ajustes")}</small></span>
        <div className="row" style={{ gap: 6 }}><BackupControls small onDone={(text, bad) => setDataMsg({ text, bad })} /></div>
      </div>
      {dataMsg && <p className={`set-msg${dataMsg.bad ? " bad" : " ok"}`}>{dataMsg.text}</p>}
    </div>
  );
}

function AboutSection({ cat }: { cat: Catalog | null }) {
  const upd = useUpdates();
  const [showLog, setShowLog] = useState(false);
  // Actualizar el PC sin salir de la app: null = sin empezar; número = % bajado
  const [installing, setInstalling] = useState<number | null>(null);
  const [installErr, setInstallErr] = useState<string | null>(null);
  const install = () => {
    setInstalling(0); setInstallErr(null);
    installUpdate((d, tot) => setInstalling(tot ? Math.floor((d / tot) * 100) : 0))
      .then((r) => { if (r === "none") { setInstalling(null); setInstallErr(t("No se encontró la actualización. Prueba con «Descargar».")); } })
      .catch((e) => { setInstalling(null); setInstallErr(t("No se pudo actualizar: {err}", { err: String((e as Error)?.message ?? e) })); });
  };
  return (
    <>
      <div className="set-box">
        <div className="set-line">
          <span className="set-name">Bulky {APP_VERSION}<small>{cat ? t("Catálogo de {n} cartas · {fecha}", { n: cat.cards.length, fecha: new Date(cat.fetchedAt).toLocaleDateString(locale()) }) : ""}</small></span>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn btn-sm" onClick={() => setShowLog(true)}>{t("Novedades")}</button>
            <button className="btn btn-sm" onClick={() => upd.check()} disabled={upd.status === "checking"}>{upd.status === "checking" ? t("Buscando…") : t("Buscar actualizaciones")}</button>
          </div>
        </div>
        {upd.status === "latest" && <p className="set-msg ok">{t("Tienes la última versión.")}</p>}
        {upd.status === "error" && upd.error && <p className="set-msg">{upd.error}</p>}
        {upd.status === "available" && upd.info && (
          <div className="set-line set-new">
            <span className="set-name">{t("Hay una versión nueva: {v}", { v: upd.info.version })}</span>
            <div className="row" style={{ gap: 6 }}>
              {canSelfUpdate() && (
                <button className="btn btn-sm btn-primary" onClick={install} disabled={installing !== null}>
                  {installing === null ? t("Actualizar") : t("Actualizando… {pct}%", { pct: installing })}
                </button>
              )}
              <button className={canSelfUpdate() ? "btn btn-sm" : "btn btn-sm btn-primary"} onClick={() => openExternal(downloadUrl(upd.info!, currentOs())).catch(() => undefined)}>{t("Descargar")}</button>
            </div>
          </div>
        )}
        {installErr && <p className="set-msg">{installErr}</p>}
      </div>
      {isAndroid() && <ScanDebugRow />}
      <div className="set-box">
        <div className="set-line">
          <span className="set-name">{t("¿Has encontrado un fallo?")}<small>{t("Cuéntalo en GitHub para que se pueda arreglar")}</small></span>
          <button className="btn btn-sm" onClick={() => openExternal("https://github.com/SamirElKharrat/Bulky/issues").catch(() => undefined)}>{t("Informar de un fallo")}</button>
        </div>
      </div>
      {showLog && <ChangelogDialog onClose={() => setShowLog(false)} />}
    </>
  );
}

/** Modo pruebas del escáner: enseña lo que lee la cámara y cuenta aciertos y correcciones. */
function ScanDebugRow() {
  const debug = useScanPrefs((s) => s.debug);
  const set = useScanPrefs((s) => s.set);
  return (
    <div className="set-box">
      <div className="set-line">
        <span className="set-name">{t("Modo pruebas del escáner")}<small>{t("Enseña lo que lee la cámara y cuenta aciertos y correcciones")}</small></span>
        <div className="toggle" role="group" aria-label={t("Modo pruebas del escáner")}>
          <button aria-pressed={!debug} onClick={() => set({ debug: false })}>{t("No")}</button>
          <button aria-pressed={debug} onClick={() => set({ debug: true })}>{t("Sí")}</button>
        </div>
      </div>
    </div>
  );
}

const fmt = (d: string | number) => new Date(d).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Ventana con la lista de cambios de cada versión. */
function ChangelogDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="confirm changelog" role="dialog" aria-modal="true" aria-labelledby="log-t" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="log-t">{t("Novedades")}</h2>
          <button className="btn btn-quiet btn-sm close-x" onClick={onClose} aria-label={t("Cerrar novedades")}>✕</button>
        </div>
        {CHANGELOG.map((v) => (
          <div key={v.version} className="log-ver">
            <span className="log-tag mono">{v.version}{v.version === APP_VERSION ? ` · ${t("tu versión")}` : ""}</span>
            <ul>{v.items.map((it) => <li key={it}>{t(it)}</li>)}</ul>
          </div>
        ))}
      </div>
    </div>
  );
}
