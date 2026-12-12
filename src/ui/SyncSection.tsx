import { isAndroid, isTauri } from "../core/platform";
import { useEffect, useState } from "react";
import { useStore } from "../core/store";
import { locale, t } from "../core/i18n";
import { getDriveApi, restoreOld, signedIn, syncNow, useSync } from "../core/sync/engine";
import { recentOlds, type OldVersion } from "../core/sync/drive";

/** Nombre que se propone para este aparato: «Móvil» en Android y el nombre del equipo en el PC. */
async function defaultDeviceName(): Promise<string> {
  if (isAndroid()) return t("Móvil");
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string>("device_name");
}

const fmt = (d: string | number) => new Date(d).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Ajustes → Cuenta y sincronización. */
export function SyncSection({ heading = true }: { heading?: boolean } = {}) {
  const sync = useStore((s) => s.sync);
  const setSync = useStore((s) => s.setSync);
  const { status, error } = useSync();
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [olds, setOlds] = useState<OldVersion[] | null>(null);

  // Solo al abrir, si aún no tiene nombre. Mientras lo editas puede quedarse vacío sin que se rellene solo.
  useEffect(() => {
    if (!isTauri() || useStore.getState().sync.deviceName) return;
    defaultDeviceName().then((n) => setSync({ deviceName: n })).catch(() => undefined);
  }, [setSync]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await f(); } catch (e) {
      const m = String((e as Error)?.message ?? e);
      if (m !== "cancel") setMsg(m); // cancelar no es un error
    } finally { setBusy(false); setWaiting(false); }
  };
  const signIn = () => run(async () => {
    setWaiting(true);
    const { invoke } = await import("@tauri-apps/api/core");
    await signedIn(await invoke<string>("google_sign_in"));
  });
  const cancel = () => import("@tauri-apps/api/core").then(({ invoke }) => invoke("google_sign_in_cancel")).catch(() => undefined);
  const signIn_ = (primary: boolean) => waiting
    ? <button className="btn btn-sm" onClick={cancel}>{t("Cancelar")}</button>
    : <button className={`btn btn-sm${primary ? " btn-primary" : ""}`} disabled={busy} onClick={signIn}>{t("Entrar con Google")}</button>;
  const signOut = () => run(async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("google_sign_out");
    // Los datos se quedan; solo se olvida la versión de Drive de esta cuenta
    setSync({ email: null, rev: null, hash: null, lastError: null });
    useSync.setState({ status: "off", prompt: null, blocking: false, error: null });
    setOlds(null);
  });
  const showOld = () => run(async () => {
    const a = getDriveApi();
    if (a) setOlds(recentOlds(await a.listOld()));
  });

  return (
    <section className="set-sec">
      {heading && <h3 className="lbl">{t("Cuenta y sincronización")}</h3>}
      <div className="set-box">
        {!isTauri() ? (
          <p className="set-msg">{t("La sincronización solo está en la app de escritorio.")}</p>
        ) : !sync.email ? (
          <div className="set-line">
            <span className="set-name">{t("Google Drive")}<small>{t("Guarda tu colección en tu Google Drive para tenerla igual en otros aparatos. Bulky solo ve su propia carpeta oculta.")}</small></span>
            {signIn_(true)}
          </div>
        ) : (
          <>
            <div className="set-line">
              <span className="set-name">{sync.email}<small>{sync.lastSyncAt ? t("Última sincronización: {fecha}", { fecha: fmt(sync.lastSyncAt) }) : t("Aún no se ha sincronizado")}</small>
                <small>{t("«Salir» solo desconecta este aparato. Para quitarle el permiso a Bulky en todos: myaccount.google.com/permissions")}</small></span>
              <div className="row" style={{ gap: 6 }}>
                {status === "auth" ? (
                  signIn_(true)
                ) : (
                  <button className="btn btn-sm" disabled={busy || status === "checking" || status === "uploading" || status === "downloading"} onClick={() => run(() => syncNow("manual"))}>{t("Sincronizar ahora")}</button>
                )}
                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={signOut}>{t("Salir")}</button>
              </div>
            </div>
            <div className="set-line">
              <span className="set-name">{t("Nombre de este aparato")}<small>{t("Así lo verás en los avisos del otro aparato.")}</small></span>
              <input className="sync-name" value={sync.deviceName} maxLength={40} onChange={(e) => setSync({ deviceName: e.target.value })}
                onBlur={() => { if (!sync.deviceName.trim() && isTauri()) defaultDeviceName().then((n) => setSync({ deviceName: n })).catch(() => undefined); }} aria-label={t("Nombre de este aparato")} />
            </div>
            <div className="set-line">
              <span className="set-name">{t("Versiones anteriores")}<small>{t("Las de los últimos 5 días, guardadas en tu Drive.")}</small></span>
              <button className="btn btn-sm" disabled={busy} aria-expanded={!!olds} onClick={() => (olds ? setOlds(null) : showOld())}>{olds ? t("Ocultar") : t("Ver")}</button>
            </div>
            {olds && (olds.length ? (
              <div className="sync-olds">
                {olds.map((o) => (
                  <div key={o.id} className="sync-old">
                    <span><b>{fmt(o.savedAt)}</b><small>{o.deviceName || t("Aparato sin nombre")}</small></span>
                    <button className="btn btn-sm" disabled={busy} onClick={() => run(async () => { await restoreOld(o.id); setOlds(null); setMsg(t("Versión recuperada.")); })}>{t("Recuperar")}</button>
                  </div>
                ))}
              </div>
            ) : <p className="set-msg">{t("No hay versiones de los últimos 5 días.")}</p>)}
            {(error || sync.lastError) && (status === "error" || status === "auth" || status === "pending") && <p className={`set-msg${status === "pending" ? "" : " bad"}`}>{error ?? sync.lastError}</p>}
          </>
        )}
        {waiting && <p className="set-msg">{t("Termina en el navegador o pulsa Cancelar.")}</p>}
        {msg && <p className="set-msg">{msg}</p>}
      </div>
    </section>
  );
}
