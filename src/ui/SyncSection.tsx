import { useEffect, useState } from "react";
import { useStore } from "../core/store";
import { locale, t } from "../core/i18n";
import { getDriveApi, restoreOld, signedIn, syncNow, useSync } from "../core/sync/engine";
import type { OldVersion } from "../core/sync/drive";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const fmt = (d: string | number) => new Date(d).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Ajustes → Cuenta y sincronización. */
export function SyncSection() {
  const sync = useStore((s) => s.sync);
  const setSync = useStore((s) => s.setSync);
  const { status, error } = useSync();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [olds, setOlds] = useState<OldVersion[] | null>(null);

  useEffect(() => {
    if (!isTauri() || sync.deviceName) return;
    import("@tauri-apps/api/core").then(({ invoke }) => invoke<string>("device_name")).then((n) => setSync({ deviceName: n })).catch(() => undefined);
  }, [sync.deviceName, setSync]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await f(); } catch (e) { setMsg(String((e as Error)?.message ?? e)); } finally { setBusy(false); }
  };
  const signIn = () => run(async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    await signedIn(await invoke<string>("google_sign_in"));
  });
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
    if (a) setOlds((await a.listOld()).sort((x, y) => y.rev - x.rev));
  });

  return (
    <section className="set-sec">
      <h3 className="lbl">{t("Cuenta y sincronización")}</h3>
      <div className="set-box">
        {!isTauri() ? (
          <p className="set-msg">{t("La sincronización solo está en la app de escritorio.")}</p>
        ) : !sync.email ? (
          <div className="set-line">
            <span className="set-name">{t("Google Drive")}<small>{t("Guarda tu colección en tu Google Drive para tenerla igual en otros aparatos. Bulky solo ve su propia carpeta oculta.")}</small></span>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={signIn}>{busy ? t("Esperando a Google…") : t("Entrar con Google")}</button>
          </div>
        ) : (
          <>
            <div className="set-line">
              <span className="set-name">{sync.email}<small>{sync.lastSyncAt ? t("Última sincronización: {fecha}", { fecha: fmt(sync.lastSyncAt) }) : t("Aún no se ha sincronizado")}</small></span>
              <div className="row" style={{ gap: 6 }}>
                {status === "auth" ? (
                  <button className="btn btn-sm btn-primary" disabled={busy} onClick={signIn}>{busy ? t("Esperando a Google…") : t("Entrar con Google")}</button>
                ) : (
                  <button className="btn btn-sm" disabled={busy || status === "checking" || status === "uploading"} onClick={() => run(() => syncNow("manual"))}>{t("Sincronizar ahora")}</button>
                )}
                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={signOut}>{t("Salir")}</button>
              </div>
            </div>
            <div className="set-line">
              <span className="set-name">{t("Nombre de este aparato")}<small>{t("Así lo verás en los avisos del otro aparato.")}</small></span>
              <input className="sync-name" value={sync.deviceName} maxLength={40} onChange={(e) => setSync({ deviceName: e.target.value })} aria-label={t("Nombre de este aparato")} />
            </div>
            <div className="set-line">
              <span className="set-name">{t("Versiones anteriores")}<small>{t("Las que se sustituyen se guardan 7 días en tu Drive.")}</small></span>
              <button className="btn btn-sm" disabled={busy} onClick={showOld}>{t("Ver")}</button>
            </div>
            {olds && (olds.length ? (
              <div className="sync-olds">
                {olds.map((o) => (
                  <div key={o.id} className="sync-old">
                    <span>{fmt(o.savedAt)} · {o.deviceName || "—"}</span>
                    <button className="btn btn-sm" disabled={busy} onClick={() => run(async () => { await restoreOld(o.id); setOlds(null); setMsg(t("Versión recuperada.")); })}>{t("Recuperar")}</button>
                  </div>
                ))}
              </div>
            ) : <p className="set-msg">{t("No hay versiones anteriores.")}</p>)}
            {(error || sync.lastError) && status !== "ok" && <p className={`set-msg${status === "pending" ? "" : " bad"}`}>{error ?? sync.lastError}</p>}
          </>
        )}
        {msg && <p className="set-msg">{msg}</p>}
      </div>
    </section>
  );
}
