import { useEffect, useState } from "react";
import type { Catalog } from "../core/catalog";
import { N, UI_LANGS, setUiLang, t, useUiLang } from "../core/i18n";
import { isTauri } from "../core/platform";
import { PROFILES, eur, priceOf, usePrices, useProfileStore, type PriceProfile } from "../core/prices";
import { useStore, type Theme } from "../core/store";
import { cancelSignIn, ensureDeviceName, signInWithGoogle } from "../core/sync/account";
import { CardFace } from "./CardTile";
import { TEXT_SIZES } from "./SettingsPanel";
import { BulkyLogo } from "./icons";

const FEATURES: [icon: string, title: string, text: string][] = [
  ["M12 5v14M5 12h14", N("Añade cartas"), N("Con el código, una lista o la cámara del móvil")],
  ["M4 6h6l2 2h8v11H4z", N("Ordénalas en colecciones"), N("Como tus carpetas y cajas de casa")],
  ["M7 4h10v16H7zM4 7v10M20 7v10", N("Monta mazos"), N("Y mira qué cartas te faltan")],
  ["M4 12V5h7l9 9-7 7zM8 9h.01", N("Vende lo que te sobra"), N("Con un enlace para el comprador")],
];
/** Una muestra de los colores de Ajustes, donde están todos. */
const COLORS = ["#C8324A", "#E8761C", "#C99A00", "#4F8A3C", "#1FA66A", "#127F78", "#4BA3E8", "#2C72D6", "#4558C9", "#8445D6", "#E56BA5", "#5F636B"];
const PRICE_HINT: Record<PriceProfile, string> = { low: N("La oferta más barata"), trend: N("Más estable que el mínimo"), avg30: N("Lo que se ha pagado este mes") };
/** Carta de ejemplo: sus tres precios suelen ser distintos. */
const SAMPLE = "OGN-160";

/** Primer inicio: qué hace Bulky y los ajustes básicos. Cada elección se aplica al momento. */
export function Welcome({ cat, onClose }: { cat: Catalog; onClose: (to?: "add" | "collection") => void }) {
  const steps = isTauri() ? 5 : 4; // la cuenta de Google solo está en la app
  const [step, setStep] = useState(0);
  const [drive, setDrive] = useState(false);
  const lang = useUiLang((s) => s.lang);
  const { theme, setTheme, accent, setAccent, textSize, setTextSize } = useStore();
  const profile = useProfileStore((s) => s.profile);
  const setProfile = useProfileStore((s) => s.setProfile);
  const prices = usePrices((s) => s.map);
  const email = useStore((s) => s.sync.email);
  const hasCards = useStore((s) => Object.keys(s.entries).length > 0);
  const [waiting, setWaiting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const back = () => { if (waiting) cancelSignIn(); setStep((n) => Math.max(0, n - 1)); };
  // Escape, y el botón atrás de Android, vuelven a la pantalla anterior
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") back(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const signIn = async () => {
    setWaiting(true); setErr(null);
    try { await ensureDeviceName().catch(() => undefined); await signInWithGoogle(); }
    catch (e) { const m = String((e as Error)?.message ?? e); if (m !== "cancel") setErr(m); }
    finally { setWaiting(false); }
  };
  const close = (to?: "add" | "collection") => { if (waiting) cancelSignIn(); onClose(to); };

  const card = cat.cards.find((c) => c.key === SAMPLE);
  const price = card && priceOf(prices.get(card.key), profile);
  const last = step === steps - 1;

  return (
    <div className={`welcome${step ? " can-back" : ""}`} role="dialog" aria-modal="true" aria-labelledby="wl-t">
      <div className="wl">
        <div className="wl-bar">
          <button className="btn btn-quiet" style={{ visibility: step ? "visible" : "hidden" }} onClick={back}>{t("Atrás")}</button>
          <div className="wl-steps" role="img" aria-label={t("Paso {n} de {total}", { n: step + 1, total: steps })}>
            {Array.from({ length: steps }, (_, i) => <i key={i} className={i <= step ? "on" : ""} />)}
          </div>
          <button className="btn btn-quiet" onClick={() => close()}>{t("Saltar")}</button>
        </div>

        <div className="wl-body" key={step}>
          {step === 0 && (
            <div className="wl-hello">
              <BulkyLogo size={132} />
              <h1 id="wl-t">{t("Bienvenido a Bulky")}</h1>
              <p>{t("Tus cartas de Riftbound, ordenadas.")}</p>
              <div className="toggle" role="group" aria-label={t("Idioma")}>
                {UI_LANGS.map((l) => <button key={l.id} lang={l.id} aria-pressed={lang === l.id} onClick={() => setUiLang(l.id)}>{l.label}</button>)}
              </div>
            </div>
          )}

          {step === 1 && (
            <>
              <h1 id="wl-t">{t("Qué puedes hacer")}</h1>
              <ul className="wl-feats">
                {FEATURES.map(([d, title, text]) => (
                  <li key={title}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg><div><b>{t(title)}</b>{t(text)}</div></li>
                ))}
              </ul>
            </>
          )}

          {step === 2 && (
            <>
              <h1 id="wl-t">{t("Elige el aspecto")}</h1>
              <h2>{t("Tema")}</h2>
              <div className="toggle" role="group" aria-label={t("Tema")}>
                {(["system", "light", "dark"] as Theme[]).map((th) => (
                  <button key={th} aria-pressed={theme === th} onClick={() => setTheme(th)}>{th === "system" ? t("Auto") : th === "light" ? t("Claro") : t("Oscuro")}</button>
                ))}
              </div>
              <h2>{t("Color")}</h2>
              <div className="wl-colors" role="radiogroup" aria-label={t("Color de la app")}>
                {COLORS.map((c) => <button key={c} role="radio" aria-checked={accent === c} style={{ background: c }} onClick={() => setAccent(c)} aria-label={t("Color {c}", { c })} />)}
              </div>
              <h2>{t("Tamaño del texto")}</h2>
              <div className="toggle" role="group" aria-label={t("Tamaño del texto")}>
                {TEXT_SIZES.map((ts) => <button key={ts.id} aria-pressed={textSize === ts.id} onClick={() => setTextSize(ts.id)}>{t(ts.label)}</button>)}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1 id="wl-t">{t("Qué precio quieres ver")}</h1>
              {card && price != null && (
                <div className="wl-card">
                  <CardFace card={card} />
                  <div><b>{card.name}</b><strong aria-live="polite">{eur(price)}</strong>{t("en Cardmarket")}</div>
                </div>
              )}
              <div className="wl-opts" role="group" aria-label={t("Precio de Cardmarket")}>
                {PROFILES.map((p) => <button key={p.id} aria-pressed={profile === p.id} onClick={() => setProfile(p.id)}><b>{t(p.label)}</b>{t(PRICE_HINT[p.id])}</button>)}
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <h1 id="wl-t">{t("Dónde guardar tu colección")}</h1>
              {email ? <p>{t("Has entrado como {email}.", { email })}</p> : (
                <div className="wl-opts" role="group" aria-label={t("Dónde guardar tu colección")}>
                  <button aria-pressed={!drive} disabled={waiting} onClick={() => setDrive(false)}><b>{t("Solo en este aparato")}</b>{t("Sin cuenta")}</button>
                  <button aria-pressed={drive} disabled={waiting} onClick={() => setDrive(true)}><b>{t("En mi Google Drive")}</b>{t("La misma colección en el PC y en el móvil")}</button>
                </div>
              )}
              <p>{waiting ? t("Termina en el navegador o pulsa Cancelar.") : err ?? t("Puedes cambiar todo esto en Ajustes.")}</p>
            </>
          )}
        </div>

        <div className="wl-foot">
          {!last ? (
            <button className="btn btn-primary" onClick={() => setStep(step + 1)}>{step ? t("Siguiente") : t("Empezar")}</button>
          ) : drive && !email ? (
            waiting ? <button className="btn" onClick={cancelSignIn}>{t("Cancelar")}</button> : <button className="btn btn-primary" onClick={signIn}>{t("Entrar con Google")}</button>
          ) : hasCards ? (
            <button className="btn btn-primary" onClick={() => close("collection")}>{t("Ver mi colección")}</button>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => close("add")}>{t("Añadir mis primeras cartas")}</button>
              <button className="btn btn-quiet" onClick={() => close()}>{t("Ver la app")}</button>
            </>
          )}
          {step === 0 && isTauri() && <button className="btn btn-quiet" onClick={() => { setDrive(true); setStep(4); }}>{t("Ya uso Bulky en otro aparato")}</button>}
        </div>
      </div>
    </div>
  );
}
