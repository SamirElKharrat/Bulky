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
import { N, UI_LANGS, locale, setUiLang, t, useUiLang } from "../core/i18n";

export type TextSize = "normal" | "large" | "xlarge";
export const TEXT_SIZES: { id: TextSize; label: string; zoom: number }[] = [
  { id: "normal", label: N("Normal"), zoom: 1 },
  { id: "large", label: N("Grande"), zoom: 1.12 },
  { id: "xlarge", label: N("Muy grande"), zoom: 1.25 },
];

/** Panel de ajustes que se abre desde la parte de abajo del menú. */
export function SettingsPanel({ cat, onClose }: { cat: Catalog | null; onClose: () => void }) {
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const textSize = useStore((s) => s.textSize);
  const accent = useStore((s) => s.accent);
  const setAccent = useStore((s) => s.setAccent);
  const setTextSize = useStore((s) => s.setTextSize);
  const profile = useProfileStore((s) => s.profile);
  const setProfile = useProfileStore((s) => s.setProfile);
  const { createdAt, status, error, refresh, map } = usePrices();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [showLog, setShowLog] = useState(false);
  const [dataMsg, setDataMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const upd = useUpdates();
  // Actualizar el PC sin salir de la app: null = sin empezar; número = % bajado
  const [installing, setInstalling] = useState<number | null>(null);
  const [installErr, setInstallErr] = useState<string | null>(null);
  const install = () => {
    setInstalling(0); setInstallErr(null);
    installUpdate((d, tot) => setInstalling(tot ? Math.floor((d / tot) * 100) : 0))
      .then((r) => { if (r === "none") { setInstalling(null); setInstallErr(t("No se encontró la actualización. Prueba con «Descargar».")); } })
      .catch((e) => { setInstalling(null); setInstallErr(t("No se pudo actualizar: {err}", { err: String((e as Error)?.message ?? e) })); });
  };
  const uiLang = useUiLang((s) => s.lang);
  const fmt = (d: string | number) => new Date(d).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="overlay" onClick={onClose} role="presentation">
    <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-t" onClick={(e) => e.stopPropagation()}>
      <div className="modal-head">
        <h2 id="settings-t">{t("Ajustes")}</h2>
        <button className="btn btn-quiet btn-sm close-x" onClick={onClose} aria-label={t("Cerrar ajustes")}>✕</button>
      </div>

      <section className="set-sec">
        <h3 className="lbl">{t("Apariencia")}</h3>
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
            <span className="set-name">{t("Color")}</span>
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
      </section>

      <section className="set-sec">
        <h3 className="lbl">{t("Precios de Cardmarket")}</h3>
        <div className="set-box">
          <div className="set-line">
            <span className="set-name">{t("Precio que se muestra")}</span>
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
      </section>

      <section className="set-sec">
        <h3 className="lbl">{t("Tus datos")}</h3>
        <div className="set-box">
          <div className="set-line">
            <span className="set-name">{t("Copia de seguridad")}<small>{t("Cartas, mazos, ventas, fotos y ajustes")}</small></span>
            <div className="row" style={{ gap: 6 }}><BackupControls small onDone={(text, bad) => setDataMsg({ text, bad })} /></div>
          </div>
          {dataMsg && <p className={`set-msg${dataMsg.bad ? " bad" : " ok"}`}>{dataMsg.text}</p>}
        </div>
      </section>

      <SyncSection />

      <section className="set-sec">
        <h3 className="lbl">{t("Acerca de")}</h3>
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
      </section>
      {showLog && <ChangelogDialog onClose={() => setShowLog(false)} />}
    </div>
    </div>
  );
}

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
