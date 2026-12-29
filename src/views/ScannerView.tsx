import { useEffect, useRef, useState } from "react";
import type { Catalog } from "../core/catalog";
import { cardImage } from "../core/catalog";
import type { Card } from "../core/types";
import { LANGS } from "../core/types";
import { eur, priceOf, usePriceProfile, usePrices } from "../core/prices";
import { addScanned, confirmItem, pendingCount, pendingText, saveAddList, useAddList, type AddItem } from "../core/addList";
import { ArtMemory, decideFrame, Stabilizer, type ScanCtx, type Verdict } from "../core/scan/decide";
import { foilByRarity, variantsOf } from "../core/scan/variants";
import { cardBox, type NormBox, type PxBox } from "../core/scan/box";
import { playTier, tierOf, unlockSound } from "../core/scan/sound";
import { OnceGate } from "../core/scan/once";
import { scanner, type CameraPermission } from "../core/scan/native";
import { useScanPrefs, useScanSession } from "../core/scan/prefs";
import { DestinationDialog } from "../ui/CollectionDialog";
import { useLongPress } from "../ui/longPress";
import { VARIANT_ES, GAP, Ic } from "../ui/icons";
import { t } from "../core/i18n";

/** Segundos con texto delante y sin código válido antes de sugerir acercarlo o escribirlo. */
const NO_READ_HINT_MS = 4000;

/** Tras la última foto con código, cuánto sigue el marco en rosa. */
const HIT_MS = 700;
/** Si se deja de ver la carta un momento, el marco espera esto antes de irse (evita parpadeos). */
const LOST_MS = 350;

/**
 * Escáner (solo Android): la cámara se ve detrás de la app (fondo transparente). Arriba, cerrar,
 * linterna, sonido y la lista; al detectar un código, marco rosa; abajo, la última carta leída
 * con lo que se puede cambiar (foil, idioma, versión) hasta que se lea otra.
 */
export function ScannerView({ cat, onClose }: { cat: Catalog; onClose: () => void }) {
  const prefs = useScanPrefs();
  const session = useScanSession();
  const prices = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const list = useAddList((s) => s.list);
  const setList = useAddList((s) => s.setList);
  const [perm, setPerm] = useState<CameraPermission | "checking" | "error">("checking");
  const [running, setRunning] = useState(false);
  // La última carta leída (posición en la lista); se queda abajo hasta leer otra
  const [cur, setCur] = useState<number | null>(null);
  const [hit, setHit] = useState(false);
  const hitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Dónde está la carta en la pantalla: el marco rosa se pega a ella
  const [box, setBox] = useState<PxBox | null>(null);
  const lostTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onBox = (b: NormBox | null) => {
    const px = cardBox(b, window.innerWidth, window.innerHeight);
    if (px) {
      if (lostTimer.current) { clearTimeout(lostTimer.current); lostTimer.current = null; }
      setBox(px);
    } else if (!lostTimer.current) {
      // La carta ha salido del encuadre: se olvida su ilustración para que no pase a la siguiente
      lostTimer.current = setTimeout(() => { setBox(null); artMem.current.reset(); lostTimer.current = null; }, LOST_MS);
    }
  };
  const [hint, setHint] = useState(false);
  const [debugLines, setDebugLines] = useState<string[]>([]);
  const [debugVerdict, setDebugVerdict] = useState("");
  const [debugArt, setDebugArt] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  // Lista de cartas escaneadas: se abre desde el botón de arriba a la derecha
  const [sheet, setSheet] = useState(false);
  const [cleared, setCleared] = useState<AddItem[] | null>(null);
  const [removed, setRemoved] = useState<{ item: AddItem; index: number } | null>(null);
  // Copias que se están añadiendo con la carta de ahora (no las que ya llevaba en la lista)
  const [adding, setAdding] = useState(1);
  const firstPending = useRef<HTMLDivElement>(null);
  // Cartas marcadas para guardar solo esas. Se marcan por lo que son, no por su sitio:
  // al seguir escaneando, una carta repetida sube arriba y las posiciones cambian
  const [sel, setSel] = useState<Set<string>>(() => new Set());

  // Lo que necesita la lectura de cada foto, siempre al día sin reiniciar la cámara
  // Fase B: la ilustración llega cada ~250 ms; se recuerda entre fotos
  const artMem = useRef(new ArtMemory());
  const ctx = useRef<ScanCtx & { lang: typeof session.lang }>({ cat, prices, profile, foil: false, lockedSet: null, lang: session.lang });
  ctx.current = { cat, prices, profile, foil: false, lockedSet: null, lang: session.lang };
  const gate = useRef(new OnceGate());
  const stab = useRef(new Stabilizer());
  const noReadSince = useRef<number | null>(null);

  const onLines = (lines: string[]) => {
    const v = decideFrame(ctx.current, lines, artMem.current.current(Date.now()));
    if (useScanPrefs.getState().debug) { setDebugLines(lines.slice(-8)); setDebugVerdict(describe(v)); }
    if (v.kind === "none") {
      noReadSince.current ??= Date.now();
      if (Date.now() - noReadSince.current > NO_READ_HINT_MS) setHint(true);
    } else {
      noReadSince.current = null; setHint(false); setHit(true);
      if (hitTimer.current) clearTimeout(hitTimer.current);
      hitTimer.current = setTimeout(() => setHit(false), HIT_MS);
    }
    const ok = stab.current.push(v);
    if (!ok || ok.kind === "none" || !gate.current.accept(ok.card.key)) return;
    // Idioma: el último elegido en esta sesión (empieza en inglés); se cambia en el panel de abajo
    // Foil según la rareza: de rara para arriba siempre lo son
    const foil = foilByRarity(ok.card);
    addScanned(ok, ctx.current.lang, foil);
    useScanSession.getState().count(ok.kind === "add" ? "added" : "asked");
    const l = useAddList.getState().list;
    let i = l.length - 1;
    while (i >= 0 && !(l[i].card.key === ok.card.key && l[i].lang === ctx.current.lang && l[i].foil === foil)) i--;
    setCur(i >= 0 ? i : null);
    setAdding(1);
    navigator.vibrate?.(ok.kind === "add" ? 40 : [40, 60, 40]);
    // Un sonido según lo que vale: menos de 1 €, de 1 € a 49,99 €, de 50 € en adelante
    if (useScanPrefs.getState().sound) playTier(tierOf(priceOf(ctx.current.prices.get(ok.card.key), ctx.current.profile, foil)));
  };
  const onLinesRef = useRef(onLines);
  onLinesRef.current = onLines;
  const onBoxRef = useRef(onBox);
  onBoxRef.current = onBox;

  const start = async () => {
    try {
      await scanner.start((l) => onLinesRef.current(l), (b) => onBoxRef.current(b), (a) => {
        artMem.current.push(a, Date.now());
        if (a && useScanPrefs.getState().debug) setDebugArt(a.map((m) => `${m.key} ${m.score.toFixed(2)}`).join(GAP));
      });
      setRunning(true);
      if (useScanPrefs.getState().torch) await scanner.torch(true);
    } catch { setPerm("error"); }
  };

  useEffect(() => {
    session.begin();
    unlockSound();
    document.documentElement.classList.add("scanning");
    let alive = true;
    scanner.permission().then((p) => { if (!alive) return; setPerm(p); if (p === "granted") void start(); }).catch(() => alive && setPerm("error"));
    // Con la app en segundo plano o la pantalla bloqueada, la cámara se apaga
    const vis = () => {
      if (document.hidden) { void scanner.stop(); setRunning(false); }
      else if (alive) scanner.permission().then((p) => { setPerm(p); if (p === "granted") void start(); }).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", vis);
      document.documentElement.classList.remove("scanning");
      void scanner.stop();
      gate.current.reset();
      if (hitTimer.current) clearTimeout(hitTimer.current);
      if (lostTimer.current) clearTimeout(lostTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (running) void scanner.torch(prefs.torch).catch(() => undefined); }, [prefs.torch, running]);

  const ask = async () => { const p = await scanner.request().catch(() => "error" as const); setPerm(p); if (p === "granted") void start(); };
  const price = (it: { card: Card; foil: boolean }) => priceOf(prices.get(it.card.key), profile, it.foil);
  const copies = list.reduce((a, it) => a + it.qty, 0);
  const total = list.reduce((a, it) => a + (price(it) ?? 0) * it.qty, 0);
  const marked = list.filter((it) => sel.has(rowKey(it)));
  const markedCopies = marked.reduce((a, it) => a + it.qty, 0);
  const markedTotal = marked.reduce((a, it) => a + (price(it) ?? 0) * it.qty, 0);
  const toggle = (it: AddItem) => setSel((s) => { const n = new Set(s); const k = rowKey(it); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  // Mantener pulsada una carta también la marca
  const hold = useLongPress<string>((k) => setSel((s) => new Set(s).add(k)));
  const allMarked = list.length > 0 && marked.length === list.length;

  const bump = (i: number, d: number) => {
    const it = list[i];
    if (!it) return;
    if (it.qty + d > 0) { setList((l) => l.map((x, j) => (j === i ? { ...x, qty: x.qty + d } : x))); return; }
    setRemoved({ item: it, index: i });
    setList((l) => l.filter((_, j) => j !== i));
    useScanSession.getState().count("removed");
    if (open === i) setOpen(null);
    setCur((c) => (c == null || c === i ? null : c > i ? c - 1 : c));
  };
  const addingNow = cur != null && list[cur] ? Math.min(adding, list[cur].qty) : 0;
  /** + y − del panel: solo cambian lo que se añade ahora; al bajar de 1 se quita esta lectura y el panel se cierra. */
  const addNow = (d: number) => {
    if (cur == null) return;
    bump(cur, d);
    if (addingNow + d > 0) setAdding(addingNow + d); else setCur(null);
  };
  const undo = () => {
    if (!removed) return;
    setList((l) => [...l.slice(0, removed.index), removed.item, ...l.slice(removed.index)]);
    setRemoved(null);
  };
  const change = (i: number, p: Partial<AddItem>) => {
    const old = list[i];
    setList((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
    // Si estaba marcada, sigue marcada aunque ahora sea otro foil, idioma o versión
    if (old && sel.has(rowKey(old))) setSel((s) => { const n = new Set(s); n.delete(rowKey(old)); n.add(rowKey({ ...old, ...p })); return n; });
    // El idioma elegido se queda para las siguientes cartas
    if (p.lang) session.setLang(p.lang);
    useScanSession.getState().count("corrected");
  };
  const clearAll = () => { setCleared(list); setList([]); setRemoved(null); setOpen(null); setMsg(null); setCur(null); };
  const restoreAll = () => { if (cleared) setList((l) => [...cleared, ...l]); setCleared(null); };
  const save = () => {
    const n = marked.length ? marked.filter((it) => it.options).length : pendingCount();
    if (n) { setMsg(pendingText(n)); firstPending.current?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    setSaving(true);
  };

  let pendingSeen = false;
  const now = cur != null ? list[cur] : undefined;

  return (
    <div className="scanner" onPointerDown={unlockSound}>
      <div className="scan-bar">
        <button className="scan-icon" onClick={onClose} aria-label={t("Cerrar escáner")}><Icon d="M6 6l12 12M18 6L6 18" /></button>
        <button className={`scan-icon${prefs.torch ? " on" : ""}`} aria-pressed={prefs.torch} onClick={() => prefs.set({ torch: !prefs.torch })} aria-label={t("Linterna")}>
          <Icon d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2z" />
        </button>
        <button className={`scan-icon${prefs.sound ? " on" : ""}`} aria-pressed={prefs.sound} onClick={() => prefs.set({ sound: !prefs.sound })} aria-label={t("Sonido")}>
          <Icon d={prefs.sound ? "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9a4.5 4.5 0 010 6M18.5 6.5a8 8 0 010 11" : "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16.5 9.5l5 5M21.5 9.5l-5 5"} />
        </button>
        <button className={`scan-list-btn${list.some((x) => x.options) ? " pend" : ""}`} onClick={() => setSheet(true)} aria-label={t("Cartas escaneadas: {n}", { n: copies })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg>
          <b>{copies}</b>
        </button>
      </div>

      <div className="scan-view">
        {perm === "denied" && (
          <div className="scan-perm"><p>{t("Bulky necesita la cámara para leer las cartas.")}</p><button className="btn btn-primary" onClick={ask}>{t("Permitir cámara")}</button></div>
        )}
        {perm === "blocked" && (
          <div className="scan-perm"><p>{t("El permiso de cámara está desactivado. Actívalo en los ajustes de Android, en Permisos → Cámara.")}</p><button className="btn btn-primary" onClick={() => scanner.settings().catch(() => undefined)}>{t("Abrir ajustes")}</button></div>
        )}
        {perm === "error" && (
          <div className="scan-perm"><p>{t("No se pudo abrir la cámara.")}</p><button className="btn" onClick={() => void start()}>{t("Reintentar")}</button></div>
        )}
        {perm === "granted" && (
          <div className="scan-stage">
            {/* Sin carta a la vista no hay marco; si se lee el código pero no se sabe dónde está la carta, marco centrado */}
            {!box && <div className={`scan-aim${hit ? " hit" : ""}`} aria-hidden="true" />}
            {box && <div className={`scan-box${hit ? " hit" : ""}`} aria-hidden="true" style={box} />}
            {!hit && !box && !now && <span className="scan-tip">{hint ? t("No la leo bien: acerca el código a la cámara") : t("Pon la carta con el código a la vista")}</span>}
          </div>
        )}
        {now && cur != null && (
          <div className={`scan-cur${now.options ? " ask" : ""}`} role="status">
            <div className="scan-cur-main">
              {now.card.image && <img src={cardImage(now.card, 120) ?? undefined} alt="" />}
              <div className="scan-cur-txt">
                <b>{now.card.name}</b>
                <small>{now.card.key}{GAP}<span className="scan-price">{eur(price(now))}</span></small>
              </div>
              <button className="scan-step" onClick={() => addNow(-1)} aria-label={t("Una copia menos")}>−</button>
              <span className="scan-qty" aria-label={t("Añadiendo {n}", { n: addingNow })}>+{addingNow}</span>
              <button className="scan-step" onClick={() => addNow(1)} aria-label={t("Una copia más")}>+</button>
            </div>
            {now.options ? (
              <div className="scan-opts">
                <span>{t("¿Cuál es?")}</span>
                {now.options.map((c) => (
                  <button key={c.key} className="scan-opt" onClick={() => confirmItem(cur, c)}>
                    {c.image && <img src={cardImage(c, 80) ?? undefined} alt="" />}
                    <small>{t(VARIANT_ES[c.variant] ?? c.variant)}{GAP}{eur(priceOf(prices.get(c.key), profile, now.foil))}</small>
                  </button>
                ))}
              </div>
            ) : (
              <div className="scan-chips">
                <button aria-pressed={now.foil} onClick={() => change(cur, { foil: !now.foil })}>Foil</button>
                <span className="scan-sep" />
                {LANGS.map((l) => <button key={l} aria-pressed={l === now.lang} onClick={() => change(cur, { lang: l })}>{l}</button>)}
                {variantsOf(cat, now.card).length > 1 && <span className="scan-sep" />}
                {variantsOf(cat, now.card).length > 1 && variantsOf(cat, now.card).map((c) => (
                  <button key={c.key} aria-pressed={c.key === now.card.key} onClick={() => change(cur, { card: c, foil: foilByRarity(c) })}>{t(VARIANT_ES[c.variant] ?? c.variant)}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {prefs.debug && (
          <div className="scan-debug">
            <pre>{debugLines.join("\n")}</pre>
            <b>{debugVerdict}</b>
            <i>{debugArt}</i>
            <span>{t("Solas {a}, Preguntadas {b}, Corregidas {c}, Quitadas {d}", { a: session.counts.added, b: session.counts.asked, c: session.counts.corrected, d: session.counts.removed })}</span>
          </div>
        )}
      </div>

      {sheet && (
      <div className="scan-sheet-bg" onClick={() => setSheet(false)} role="presentation">
      <div className="scan-tray" role="dialog" aria-modal="true" aria-labelledby="scan-list-t" onClick={(e) => e.stopPropagation()}>
        <div className="scan-tray-h">
          <h2 id="scan-list-t">{t("Cartas escaneadas")}</h2>
          <button className="scan-step" onClick={() => setSheet(false)} aria-label={t("Cerrar lista")}><Ic n="x" /></button>
        </div>
        <div className="scan-tray-sum">
          <span>{marked.length ? (markedCopies === 1 ? t("1 marcada, {v}", { v: eur(markedTotal) }) : t("{n} marcadas, {v}", { n: markedCopies, v: eur(markedTotal) })) : t("{n} cartas", { n: copies })}</span>
          <span>{t("Total {v}", { v: eur(total) })}</span>
          <button className="scan-link" disabled={!list.length} onClick={() => setSel(allMarked ? new Set() : new Set(list.map(rowKey)))}>
            {allMarked ? t("Ninguna") : t("Seleccionar todas")}
          </button>
        </div>
        <div className="scan-rows">
          {list.map((it, i) => {
            const pend = !!it.options;
            const isFirst = pend && !pendingSeen;
            if (pend) pendingSeen = true;
            return (
              <div key={`${it.card.key}-${it.lang}-${it.foil}-${i}`} id={`scan-row-${i}`} ref={isFirst ? firstPending : undefined} className={`scan-row${pend ? " pend" : ""}`}>
                <div className="scan-row-main">
                  <button className="scan-pick" aria-pressed={sel.has(rowKey(it))} onClick={() => toggle(it)} aria-label={t("Seleccionar")} />
                  <button className="scan-row-info" {...hold(rowKey(it))} onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                    {it.card.image && <img src={cardImage(it.card, 80) ?? undefined} alt="" />}
                    <span><b>{it.card.name}</b><em>{it.card.key}{GAP}{it.lang}{it.foil ? `${GAP}Foil` : ""}</em></span>
                  </button>
                  <span className="scan-row-price">{eur(price(it))}</span>
                  <button className="scan-step" onClick={() => bump(i, -1)} aria-label={t("Una copia menos")}>−</button>
                  <span className="scan-qty">{it.qty}</span>
                  <button className="scan-step" onClick={() => bump(i, 1)} aria-label={t("Una copia más")}>+</button>
                </div>
                {pend && (
                  <div className="scan-opts">
                    <span>{t("¿Cuál es?")}</span>
                    {it.options!.map((c) => (
                      <button key={c.key} className="scan-opt" onClick={() => confirmItem(i, c)}>
                        {c.image && <img src={cardImage(c, 80) ?? undefined} alt="" />}
                        <small>{t(VARIANT_ES[c.variant] ?? c.variant)}{GAP}{eur(priceOf(prices.get(c.key), profile, it.foil))}</small>
                      </button>
                    ))}
                  </div>
                )}
                {open === i && !pend && (
                  <div className="scan-edit">
                    <div className="scan-detail">
                      {it.card.image && <img src={cardImage(it.card, 240) ?? undefined} alt="" />}
                      <dl>
                        <dt>{t("Carta")}</dt><dd>{it.card.name}</dd>
                        <dt>{t("Código")}</dt><dd>{it.card.key}</dd>
                        <dt>{t("Variante")}</dt><dd>{t(VARIANT_ES[it.card.variant] ?? it.card.variant)}</dd>
                        <dt>{t("Precio")}</dt><dd>{eur(price(it))}</dd>
                      </dl>
                    </div>
                    <div className="scan-chips">{variantsOf(cat, it.card).map((c) => <button key={c.key} aria-pressed={c.key === it.card.key} onClick={() => change(i, { card: c, foil: foilByRarity(c) })}>{t(VARIANT_ES[c.variant] ?? c.variant)}</button>)}</div>
                    <div className="scan-chips">{LANGS.map((l) => <button key={l} aria-pressed={l === it.lang} onClick={() => change(i, { lang: l })}>{l}</button>)}</div>
                    <div className="scan-chips"><button aria-pressed={it.foil} onClick={() => change(i, { foil: !it.foil })}>Foil</button></div>
                  </div>
                )}
              </div>
            );
          })}
          {!list.length && <p className="scan-empty">{t("Las cartas que leas aparecerán aquí.")}</p>}
        </div>
        {msg && <p className="scan-msg">{msg}</p>}
        <div className="scan-actions">
          {cleared ? <button className="scan-link" onClick={restoreAll}>{t("Deshacer")}</button>
            : removed ? <button className="scan-link" onClick={undo}>{t("Deshacer")}</button>
            : <button className="scan-link" disabled={!list.length} onClick={clearAll}>{t("Quitar todas")}</button>}
          <button className="scan-save" disabled={!list.length} onClick={save}>{marked.length ? t("Guardar {n} en…", { n: markedCopies }) : t("Guardar en…")}</button>
        </div>
      </div>
      </div>
      )}
      {saving && (
        <DestinationDialog copies={marked.length ? markedCopies : copies} onClose={() => setSaving(false)}
          onPick={(coll) => {
            // Las posiciones se sacan ahora, con la lista al día
            const only = sel.size ? useAddList.getState().list.flatMap((it, i) => (sel.has(rowKey(it)) ? [i] : [])) : undefined;
            const r = saveAddList(coll, only);
            setSaving(false);
            if (r.ok) setSel(new Set());
            setMsg(r.ok ? r.text : pendingText(r.pending));
          }} />
      )}
    </div>
  );
}

/** Qué carta es una fila (las confirmadas no se repiten con el mismo código, idioma y foil). */
const rowKey = (it: AddItem) => `${it.card.key}|${it.lang}|${it.foil ? 1 : 0}${it.options ? "|?" : ""}`;

function describe(v: Verdict): string {
  if (v.kind === "none") return "—";
  return v.kind === "add" ? `✓ ${v.card.key}` : `? ${v.card.key} (${v.why}: ${v.options.map((c) => c.key).join(", ")})`;
}

/** Icono de trazo (mismo estilo que el resto de la app). */
function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="scan-svg"><path d={d} /></svg>;
}
