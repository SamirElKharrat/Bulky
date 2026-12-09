import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadCatalog, type Catalog } from "./core/catalog";
import type { Card } from "./core/types";
import { useStore } from "./core/store";
import { Home } from "./views/Home";
import { SetView } from "./views/SetView";
import { AddView } from "./views/AddView";
import { CollectionView } from "./views/CollectionView";
import { DecksView } from "./views/DecksView";
import { SalesView } from "./views/SalesView";
import { NewsView } from "./views/NewsView";
import { SearchView } from "./views/SearchView";
import { useNews } from "./core/news";
import { CardDialog } from "./ui/CardDialog";
import { AskCollection } from "./ui/CardTile";
import { SettingsPanel, TEXT_SIZES } from "./ui/SettingsPanel";
import { usePrices } from "./core/prices";
import { saveAddList, useAddList } from "./core/addList";
import { DestinationDialog } from "./ui/CollectionDialog";
import { BulkyLogo } from "./ui/icons";
import { SEARCH_SHORTCUT } from "./core/web";
import { t, useUiLang } from "./core/i18n";
import { useUpdates } from "./core/updates";
import { startSync } from "./core/sync/engine";
import { SyncPrompt } from "./ui/SyncPrompt";
import { SyncBadge } from "./ui/SyncBadge";
import { isAndroid } from "./core/platform";
import { backHandler, EXIT_WINDOW_MS } from "./core/back";
import { ensureCardsPack } from "./core/cardsPack";
import { CardsPackBanner } from "./ui/CardsPackBanner";
import { onBackButtonPress, exit as exitApp } from "@tauri-apps/api/app";

type View = { name: "home" } | { name: "set"; id: string } | { name: "add" } | { name: "search" } | { name: "collection" } | { name: "decks" } | { name: "sales" } | { name: "news" } | { name: "soon"; title: string; text: string };

const SOON: Record<string, string> = {};
/** Secciones que en el móvil van juntas bajo un mismo botón de abajo. */
const HOME: string[] = ["home", "set", "news"];
const COLLS: string[] = ["collection", "decks", "sales"];

export default function App() {
  const [cat, setCat] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ name: "home" });
  const [card, setCard] = useState<Card | null>(null);
  const theme = useStore((s) => s.theme);
  const textSize = useStore((s) => s.textSize);
  const accent = useStore((s) => s.accent);
  const [settings, setSettings] = useState(false);
  const pending = useAddList((s) => s.list.reduce((a, it) => a + it.qty, 0));
  /** Sección a la que quiere ir el usuario mientras tiene cartas sin guardar en "Añadir cartas". */
  const [leaving, setLeaving] = useState<View | null>(null);
  const [leaveSave, setLeaveSave] = useState(false);
  const [searchFocus, setSearchFocus] = useState(0);
  // Al cambiar de idioma se vuelve a pintar toda la interfaz
  const uiLang = useUiLang((s) => s.lang);
  // Pantallas anteriores, para el botón atrás de Android
  const past = useRef<View[]>([]);
  const viewRef = useRef(view);
  viewRef.current = view;
  const show = useCallback((v: View) => {
    const cur = viewRef.current;
    if (JSON.stringify(cur) !== JSON.stringify(v)) past.current = [...past.current.slice(-29), cur];
    setView(v);
  }, []);
  const go = (v: View) => {
    if (view.name === "add" && v.name !== "add" && pending > 0) { setLeaving(v); return; }
    show(v);
  };
  const entries = useStore((s) => s.entries);
  const decks = useStore((s) => s.decks.length);
  const sales = useStore((s) => s.saleLists.length);
  const unreadNews = useNews((s) => s.items.filter((i) => !s.read.has(i.id)).length);

  const reloadCatalog = useCallback(() => { loadCatalog().then(setCat).catch((e) => setError(String(e.message ?? e))); }, []);
  // Android: al abrir se comprueban (y si hace falta se descargan) las fotos de las cartas.
  useEffect(() => {
    loadCatalog().then((c) => { setCat(c); ensureCardsPack().then((nuevas) => nuevas && reloadCatalog()); }).catch((e) => setError(String(e.message ?? e)));
  }, [reloadCatalog]);
  // Sincronización con Google Drive (solo hace algo si has entrado con tu cuenta)
  useEffect(() => startSync(), []);
  const [hydrated, setHydrated] = useState(() => useStore.persist.hasHydrated());
  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  // Pantalla de carga (está en index.html): se va cuando ya hay catálogo y tus datos.
  useEffect(() => {
    if (!((cat && hydrated) || error)) return;
    const el = document.getElementById("splash");
    if (!el) return;
    el.classList.add("out");
    const t = setTimeout(() => el.remove(), 400);
    return () => clearTimeout(t);
  }, [cat, hydrated, error]);
  useEffect(() => { if (cat) usePrices.getState().load(cat); }, [cat]);
  useEffect(() => { useNews.getState().load(); }, []);
  // Al abrir, mira en GitHub si hay una versión nueva (sin molestar si no hay conexión)
  useEffect(() => { const id = setTimeout(() => useUpdates.getState().check(true), 3000); return () => clearTimeout(id); }, []);
  const newVersion = useUpdates((s) => (s.status === "available" ? s.info?.version : undefined));
  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("bs-theme", theme); } catch { /* sin almacenamiento */ }
  }, [theme]);
  // Color principal: lo usan botones, selección, menú y carpetas. El texto encima es claro u oscuro según el color.
  useEffect(() => {
    const st = document.documentElement.style;
    st.setProperty("--app-acc", accent);
    try { localStorage.setItem("bs-accent", accent); } catch { /* sin almacenamiento */ }
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255);
    st.setProperty("--app-on-acc", 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#16171B" : "#FFFFFF");
  }, [accent]);
  // Tamaño del texto: escala toda la interfaz
  useEffect(() => { (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = String(TEXT_SIZES.find((t) => t.id === textSize)?.zoom ?? 1); }, [textSize]);

  const copies = useMemo(() => Object.values(entries).reduce((a, b) => a + b, 0), [entries]);
  const openSet = useCallback((id: string) => { show({ name: "set", id }); document.querySelector(".main")?.scrollTo(0, 0); }, [show]);
  // Ctrl F (o Cmd F): abre Buscar desde cualquier pantalla.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setCard(null); setSettings(false);
        goRef.current({ name: "search" });
        setSearchFocus((n) => n + 1);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  // Android: atrás cierra ventanas y vuelve a la pantalla anterior; en la primera, pide otra pulsación para salir
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const [exitHint, setExitHint] = useState(false);
  useEffect(() => {
    if (!isAndroid()) return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const press = backHandler({
      goBack: () => {
        const prev = past.current[past.current.length - 1];
        if (!prev) return false;
        past.current = past.current.slice(0, -1);
        if (viewRef.current.name === "add" && prev.name !== "add" && pendingRef.current > 0) setLeaving(prev);
        else setView(prev);
        return true;
      },
      onExitHint: () => { setExitHint(true); clearTimeout(hide); hide = setTimeout(() => setExitHint(false), EXIT_WINDOW_MS); },
      exit: () => { exitApp(0).catch(() => undefined); },
    });
    const listener = onBackButtonPress(() => press());
    return () => { listener.then((l) => l.unregister()).catch(() => undefined); clearTimeout(hide); };
  }, []);
  useEffect(() => {
    if (!leaving || leaveSave) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setLeaving(null); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [leaving, leaveSave]);
  // list: las cartas que se veían, para pasar de una a otra en el móvil
  const [cardList, setCardList] = useState<Card[] | undefined>();
  // coll: colección abierta al pulsar la carta (Añadir y Quitar van ahí)
  const [cardColl, setCardCollCtx] = useState<string | undefined>();
  const openCard = useCallback((c: Card, list?: Card[], coll?: string) => { setCard(c); setCardList(list); setCardCollCtx(coll); }, []);

  const nav = (label: string, v: View, active: boolean, extra?: React.ReactNode) => (
    <button key={label} aria-current={active ? "page" : undefined} onClick={() => go(v)}>{label}{extra}</button>
  );

  // Móvil: selector arriba de las secciones que van juntas bajo un botón de abajo
  const switchTabs: [View["name"], string][] | null = HOME.includes(view.name) ? [["home", t("Expansiones")], ["news", t("Noticias")]]
    : COLLS.includes(view.name) ? [["collection", t("Colecciones")], ["decks", t("Mazos")], ["sales", t("Ventas")]] : null;

  return (
    <div className="shell" key={uiLang}>
      <SyncPrompt />
      <CardsPackBanner onInstalled={reloadCatalog} />
      {exitHint && <div className="toast" role="status">{t("Pulsa atrás otra vez para salir")}</div>}
      <aside className="side">
        <div className="brand"><BulkyLogo />Bulky</div>
        <nav className="nav" aria-label={t("Secciones")}>
          {nav(t("Expansiones"), { name: "home" }, view.name === "home" || view.name === "set")}
          {nav(t("Añadir cartas"), { name: "add" }, view.name === "add")}
          {nav(t("Buscar"), { name: "search" }, view.name === "search", <span className="kbd">{SEARCH_SHORTCUT}</span>)}
          {nav(t("Colecciones"), { name: "collection" }, view.name === "collection", <span className="count">{copies}</span>)}
          {nav(t("Mazos"), { name: "decks" }, view.name === "decks", <span className="count">{decks}</span>)}
          {nav(t("Ventas"), { name: "sales" }, view.name === "sales", <span className="count">{sales}</span>)}
          {nav(t("Noticias"), { name: "news" }, view.name === "news", unreadNews > 0 ? <span className="news-badge">{unreadNews > 99 ? "99+" : unreadNews}</span> : undefined)}
          {Object.entries(SOON).map(([title, text]) => nav(title, { name: "soon", title, text }, view.name === "soon" && view.title === title, <span className="soon">{t("pronto")}</span>))}
        </nav>
        <div className="side-foot">
          {settings && <SettingsPanel cat={cat} onClose={() => setSettings(false)} />}
          <SyncBadge onClick={() => setSettings(true)} />
          <button className={`settings-btn${settings ? " on" : ""}`} onClick={() => setSettings(!settings)} aria-expanded={settings}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.3 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.3 2.6h4l.3-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>
            {t("Ajustes")}
            {newVersion && <span className="upd-dot" title={t("Hay una versión nueva: {v}", { v: newVersion })} />}
          </button>
        </div>
      </aside>
      {/* Móvil: barra fija abajo. Inicio agrupa expansiones y noticias; Colecciones, también mazos y ventas.
          Escáner abre por ahora Añadir cartas, hasta que exista el escáner. */}
      <nav className="tabbar" aria-label={t("Secciones")}>
        {([
          ["home", t("Inicio"), HOME.includes(view.name), "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"],
          ["search", t("Buscar"), view.name === "search", "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20"],
          ["collection", t("Colecciones"), COLLS.includes(view.name), "M4 6h6l2 2h8v11H4z"],
          ["add", t("Escáner"), view.name === "add", "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M9 8h6v8H9z"],
        ] as const).map(([name, label, on, d]) => (
          <button key={name} aria-current={on ? "page" : undefined} onClick={() => go({ name } as View)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
            <span>{label}</span>
            {name === "home" && unreadNews > 0 && <i className="tab-dot" />}
          </button>
        ))}
      </nav>
      <main className="main">
        {switchTabs && (
          <div className="group-switch" role="tablist">
            {switchTabs.map(([n, l]) => (
              <button key={n} role="tab" aria-selected={view.name === n || (n === "home" && view.name === "set")} onClick={() => go({ name: n } as View)}>
                {l}{n === "news" && unreadNews > 0 && <i className="tab-dot" />}
              </button>
            ))}
          </div>
        )}
        {error ? (
          <div className="page"><div className="notice bad">{error}</div></div>
        ) : !cat ? (
          <div className="page"><span className="muted">{t("Cargando catálogo…")}</span></div>
        ) : view.name === "home" ? (
          <Home cat={cat} openSet={openSet} />
        ) : view.name === "set" ? (
          <SetView cat={cat} setId={view.id} openSet={openSet} openCard={openCard} />
        ) : view.name === "add" ? (
          <AddView cat={cat} />
        ) : view.name === "search" ? (
          <SearchView cat={cat} openCard={openCard} focusKey={searchFocus} />
        ) : view.name === "collection" ? (
          <CollectionView cat={cat} openCard={openCard} />
        ) : view.name === "decks" ? (
          <DecksView cat={cat} openCard={openCard} />
        ) : view.name === "sales" ? (
          <SalesView cat={cat} openCard={openCard} />
        ) : view.name === "news" ? (
          <NewsView />
        ) : (
          <div className="page"><h1>{view.title}</h1><div className="soon-page">{view.text}<br /><br />{t("Esta sección llegará en las siguientes fases.")}</div></div>
        )}
      </main>
      {card && <CardDialog key={card.key} card={card} list={cardList} coll={cardColl} onNav={setCard} onClose={() => setCard(null)} />}
      <AskCollection />
      {leaving && !leaveSave && (
        <div className="overlay" onClick={() => setLeaving(null)} role="presentation">
          <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="leave-t" onClick={(e) => e.stopPropagation()}>
            <h2 id="leave-t">{t("¿Seguro que quieres salir?")}</h2>
            <p>{pending === 1 ? t("Tienes {n} copia en la lista sin añadir a ninguna colección. Si sales, se perderá el progreso.", { n: pending }) : t("Tienes {n} copias en la lista sin añadir a ninguna colección. Si sales, se perderá el progreso.", { n: pending })}</p>
            <div className="confirm-actions">
              <button className="btn btn-danger" onClick={() => { useAddList.setState({ list: [] }); show(leaving); setLeaving(null); }}>{t("No importa, salir")}</button>
              <span style={{ flex: 1 }} />
              <button className="btn" autoFocus onClick={() => setLeaving(null)}>{t("Seguir")}</button>
              <button className="btn btn-primary" onClick={() => setLeaveSave(true)}>{t("Agregar a colección…")}</button>
            </div>
          </div>
        </div>
      )}
      {leaving && leaveSave && (
        <DestinationDialog copies={pending} onClose={() => setLeaveSave(false)}
          onPick={(coll) => { saveAddList(coll); show(leaving); setLeaving(null); setLeaveSave(false); }} />
      )}
    </div>
  );
}
