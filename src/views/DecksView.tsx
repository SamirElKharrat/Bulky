import { usePhone } from "../ui/usePhone";
import { FilterBox, useCardFilter } from "../ui/CardFilters";
import { matches, sortItems } from "../core/cardFilter";
import { ViewToggle } from "../ui/ViewToggle";
import { useEffect, useMemo, useState } from "react";
import type { Catalog } from "../core/catalog";
import { cardImage, norm } from "../core/catalog";
import { searchCards } from "../core/codes";
import type { Card, Domain } from "../core/types";
import { DOMAINS } from "../core/types";
import { useStore } from "../core/store";
import { download } from "../core/exporters";
import {
  RULES, ZONES, type Deck, type DiffRow, type ExportFormat, type ImportResult, type Zone,
  compareDecks, deckOverlap, mergeDeck, printsOf, swapPrint,
  deckLegend, deckLines, deckStats, deckSummary, defaultZone, exportDeck, importDeck, newDeck, ownedByName,
  riftAtlasLink, suggestRunes, tcgArenaLink, validateDeck, zoneCount,
} from "../core/decks";
import { CardFace, HoverName, domainColor, useCardSrc } from "../ui/CardTile";
import { notify } from "../ui/Toast";
import { Foil, looksFoil } from "../ui/Foil";
import { DOMAIN_ES, Energy, Might, Runes, TYPE_ES, VARIANT_ES, GAP, Ic } from "../ui/icons";
import { eur, priceOf, usePriceProfile, usePrices } from "../core/prices";
import { t, N } from "../core/i18n";

/** Coste del mazo completo y de lo que te falta, con el perfil de precio activo. */
function useDeckCost(lines: ReturnType<typeof deckLines>, missing: { card: Card; qty: number }[]) {
  const map = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const one = (c: Card) => priceOf(map.get(c.key), profile) ?? 0;
  return { full: lines.reduce((a, l) => a + one(l.card) * l.qty, 0), missing: missing.reduce((a, m) => a + one(m.card) * m.qty, 0), has: map.size > 0 };
}

/** Preferencias de vista que solo importan en este equipo. */
const pref = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(`bs-${k}`); return v ? JSON.parse(v) : d; } catch { return d; } };
const savePref = (k: string, v: unknown) => { try { localStorage.setItem(`bs-${k}`, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

/** Menú de tres puntos (⋮) con confirmación para eliminar. */
function DeckMenu({ onDuplicate, onDelete, light, extra }: { onDuplicate: () => void; onDelete: () => void; light?: boolean; extra?: { label: string; hint: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => { setOpen(false); setConfirm(false); };
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);
  return (
    <span className="menu-wrap" onClick={(e) => e.stopPropagation()}>
      <button className={`dots${light ? " light" : ""}`} aria-label={t("Opciones del mazo")} aria-expanded={open} onClick={() => { setOpen(!open); setConfirm(false); }}>⋮</button>
      {open && (
        <div className="menu" role="menu">
          {extra?.map((x) => <button key={x.label} role="menuitem" onClick={() => { x.run(); setOpen(false); }}><span>{x.label}</span><small>{x.hint}</small></button>)}
          <button role="menuitem" onClick={() => { onDuplicate(); setOpen(false); }}><span>{t("Duplicar")}</span><small>{t("Crea una copia para probar cambios")}</small></button>
          {confirm
            ? <button role="menuitem" className="danger" onClick={onDelete}><span>{t("Sí, eliminar para siempre")}</span><small>{t("No se puede deshacer")}</small></button>
            : <button role="menuitem" className="danger" onClick={() => setConfirm(true)}><span>{t("Eliminar mazo")}</span><small>{t("Te pedirá confirmación")}</small></button>}
        </div>
      )}
    </span>
  );
}

/* ================================================================== */
/* Biblioteca de mazos                                                 */
/* ================================================================== */

export function DecksView({ cat, openCard }: { cat: Catalog; openCard: (c: Card, list?: Card[], coll?: string) => void }) {
  const decks = useStore((s) => s.decks);
  const saveDeck = useStore((s) => s.saveDeck);
  const deleteDeck = useStore((s) => s.deleteDeck);
  const duplicateDeck = useStore((s) => s.duplicateDeck);
  const entries = useStore((s) => s.entries);
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [comparing, setComparing] = useState(false);
  const owned = useMemo(() => ownedByName(cat, entries), [cat, entries]);
  const deck = decks.find((d) => d.id === openId) ?? null;

  if (deck) {
    return (
      <DeckBuilder key={deck.id} cat={cat} deck={deck} decks={decks} owned={owned} onSave={saveDeck} openCard={openCard}
        onBack={() => setOpenId(null)} onDuplicate={() => duplicateDeck(deck.id)} onDelete={() => { deleteDeck(deck.id); setOpenId(null); }} />
    );
  }

  const create = () => { const d = newDeck(t("Mazo {n}", { n: decks.length + 1 })); saveDeck(d); setOpenId(d.id); };
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t("Mazos")}</h1>
        </div>
        <div className="row">
          {decks.length > 1 && <button className="btn" onClick={() => setComparing(true)}>{t("Comparar")}</button>}
          <button className="btn" onClick={() => setImporting(!importing)}>{importing ? t("Cerrar importación") : t("Importar mazo")}</button>
          <button className="btn btn-primary hide-phone" onClick={create}>{t("Nuevo mazo")}</button>
        </div>
      </div>
      <button className="fab show-phone" onClick={create} aria-label={t("Nuevo mazo")}>+</button>
      {comparing && <CompareDecks cat={cat} decks={decks} firstId={decks[0].id} onClose={() => setComparing(false)} openCard={openCard} />}
      {importing && <ImportDeck cat={cat} onDone={(d) => { saveDeck(d); setImporting(false); setOpenId(d.id); }} />}
      {!decks.length && !importing && <div className="empty">{t("Aún no tienes mazos. Crea uno o importa uno de Piltover Archive, RiftAtlas o TCG Arena.")}</div>}
      <div className="deck-rows">
        {decks.map((d) => (
          <DeckTile key={d.id} cat={cat} deck={d} owned={owned} onOpen={() => setOpenId(d.id)}
            onDuplicate={() => duplicateDeck(d.id)} onDelete={() => deleteDeck(d.id)} />
        ))}
      </div>
    </div>
  );
}

const ago = (ts: number) => {
  const d = Math.floor((Date.now() - ts) / 86400000);
  if (d <= 0) { const h = Math.floor((Date.now() - ts) / 3600000); return h <= 0 ? t("hace un momento") : t("hace {n} h", { n: h }); }
  return d === 1 ? t("ayer") : t("hace {n} días", { n: d });
};

/** Tarjeta de mazo al estilo de Piltover Archive: leyenda a la izquierda, dominios, expansiones y progreso. */
function DeckTile({ cat, deck, owned, onOpen, onDuplicate, onDelete }: {
  cat: Catalog; deck: Deck; owned: Map<string, number>; onOpen: () => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const legend = deckLegend(cat, deck);
  const lines = deckLines(cat, deck, owned);
  const sum = deckSummary(lines);
  const cost = useDeckCost(lines, sum.missing);
  const errors = validateDeck(cat, deck).filter((i) => i.level === "error").length;
  const sets = [...new Set(lines.map((l) => l.card.set))].filter((s) => cat.sets.some((x) => x.id === s)).sort();
  const src = legend ? cardImage(legend, 260) : null;
  return (
    <div className="deck-row" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()}
      style={{ ["--c" as string]: legend ? domainColor(legend) : "var(--line-2)" }}>
      <div className="dr-art">{src ? <img src={src} alt={legend?.name} /> : <span className="muted">{t("Sin leyenda")}</span>}</div>
      <div className="dr-body">
        <div className="dr-top">
          <div>
            <div className="dr-name">{deck.name}</div>
            <div className="dr-sub">{legend ? legend.name : t("Sin leyenda")}{GAP}{ago(deck.updatedAt)}</div>
          </div>
          <DeckMenu onDuplicate={onDuplicate} onDelete={onDelete} />
        </div>
        <div className="dr-mid">
          {legend && <span className="dr-doms">{legend.domains.map((d) => <img key={d} src={`/assets/icons/glyph-rune_${d}.svg`} alt={t(DOMAIN_ES[d])} title={t(DOMAIN_ES[d])} />)}</span>}
          {sets.map((s) => <span key={s} className="set-chip">{s}</span>)}
          <span className={`set-chip legal-chip ${errors ? "no" : "ok"}`}><LegalText errors={errors} /></span>
        </div>
        <div className="dr-foot">
          <span className="dr-own" title={t("Copias que tienes / copias que necesita el mazo")}><b>{sum.have}</b>/{sum.total}</span>
          <span className="dr-bar"><i style={{ width: `${sum.pct}%` }} /></span>
          <span className="dr-pct">{sum.pct}%</span>
          {cost.has && <span className="dr-price" title={t("Precio del mazo completo en Cardmarket")}>{eur(cost.full)}</span>}
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* Importar                                                            */
/* ================================================================== */

function ImportDeck({ cat, onDone }: { cat: Catalog; onDone: (d: Deck) => void }) {
  const [name, setName] = useState(() => t("Mazo importado"));
  const [text, setText] = useState("");
  const [res, setRes] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setError(null);
    if (!text.trim()) { setRes(null); return; }
    // Los enlaces de Piltover Archive se descargan al pulsar Importar; el resto se analiza al momento.
    if (/^https?:\/\/[^ ]*piltoverarchive/i.test(text.trim())) { setRes(null); return; }
    const timer = setTimeout(() => { importDeck(cat, text, name).then(setRes).catch((e) => { setRes(null); setError(e.message); }); }, 200);
    return () => clearTimeout(timer);
  }, [cat, text, name]);

  const go = async () => {
    setBusy(true);
    try {
      const r = res ?? await importDeck(cat, text, name);
      onDone({ ...r.deck, name: name.trim() || r.deck.name });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <div className="panel-box">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ flex: 1, minWidth: 220 }}><label className="lbl" htmlFor="imp-name">{t("Nombre")}</label><input id="imp-name" type="text" value={name} onChange={(e) => setName(e.target.value)} /></div>
      </div>
      <div className="field">
        <label className="lbl" htmlFor="imp-text">{t("Pega el mazo")}</label>
        <textarea id="imp-text" className="mono-area" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
          placeholder={"Legend:\n1 Annie, Dark Child\n\nChampion:\n1 Annie, Stubborn\n\nMainDeck:\n3 Cleave\n3 Void Seeker\n...\n\nBattlefields:\n1 Zaun Warrens\n\nRunes:\n7 Fury Rune\n5 Chaos Rune\n\nSideboard:\n2 Gust"} />
        <span className="hint">
          {t("Admite: texto de Piltover Archive (Export → Text) y de RiftAtlas (Copy decklist, con o sin [OGN-123]), exportación de TCG Arena, código de mazo (Copy code / Compact share code), exportación TTS, códigos de Pixelborn y enlaces de play.riftatlas.com/?deckCode=, tcg-arena.fr/import?… y piltoverarchive.com/decks/view/….")}
        </span>
      </div>
      {error && <div className="notice bad">{error}</div>}
      {res && (
        <div className="import-preview">
          <span className="muted">{t("Formato detectado: {source}", { source: res.source })}</span>
          <div className="zone-counts">{ZONES.map((z) => <span key={z.id} className="zc">{t(z.label)} <b>{zoneCount(res.deck, z.id)}</b></span>)}</div>
          {res.notFound.length > 0 && <div className="notice bad">{t("No se encontraron {n}: {list}", { n: res.notFound.length, list: res.notFound.slice(0, 8).join(", ") + (res.notFound.length > 8 ? "…" : "") })}</div>}
        </div>
      )}
      <div className="row">
        <button className="btn btn-primary" disabled={busy || !text.trim() || !!error} onClick={go}>{busy ? t("Importando…") : t("Importar mazo")}</button>
      </div>
    </div>
  );
}


/* ================================================================== */
/* Constructor                                                         */
/* ================================================================== */

const MAIN_GROUPS: { id: string; label: string; test: (c: Card) => boolean }[] = [
  // Los campeones van con las demás unidades
  { id: "unit", label: N("Units"), test: (c) => c.type === "unit" },
  { id: "spell", label: N("Spells"), test: (c) => c.type === "spell" },
  { id: "gear", label: N("Gear"), test: (c) => c.type === "gear" },
  { id: "other", label: N("Otras"), test: () => true },
];

const EXPORTS: { f: ExportFormat | "ra-link" | "ta-link"; label: string; hint: string }[] = [
  { f: "pa", label: N("Texto (Piltover Archive / RiftAtlas)"), hint: "Legend:, Champion:, MainDeck:…" },
  { f: "codes", label: N("Texto con códigos"), hint: "3 Cleave [OGN-123], RiftAtlas" },
  { f: "tcgarena", label: N("Texto para TCG Arena"), hint: N("Lista + Sideboard:") },
  { f: "code", label: N("Código de mazo"), hint: N("Piltover Archive y RiftAtlas") },
  { f: "tts", label: "Tabletop Simulator", hint: "OGN-001-1 OGN-002-1…" },
  { f: "ra-link", label: N("Enlace para jugar en RiftAtlas"), hint: "play.riftatlas.com" },
  { f: "ta-link", label: N("Enlace para importar en TCG Arena"), hint: "tcg-arena.fr" },
];

/* ---------- arrastrar y soltar ---------- */
const DND = "application/x-bulksort-card";
type Drag = { key: string; from: Zone | "browser" };
const startDrag = (e: React.DragEvent, d: Drag) => {
  e.dataTransfer.setData(DND, JSON.stringify(d));
  e.dataTransfer.setData("text/plain", d.key);
  e.dataTransfer.effectAllowed = "copyMove";
};
const readDrag = (e: React.DragEvent): Drag | null => { try { return JSON.parse(e.dataTransfer.getData(DND)); } catch { return null; } };
const isCardDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(DND);

function DeckBuilder({ cat, deck, decks, owned, onSave, onDelete, onDuplicate, onBack, openCard }: {
  cat: Catalog; deck: Deck; decks: Deck[]; owned: Map<string, number>; onSave: (d: Deck) => void; onDelete: () => void; onDuplicate: () => void; onBack: () => void; openCard: (c: Card, list?: Card[], coll?: string) => void;
}) {
  const [tab, setTab] = useState<"deck" | "stats">("deck");
  const [view, setView] = useState<"grid" | "list">(() => pref("deck-view", "grid"));
  const [size, setSize] = useState<number>(() => pref("deck-card-size", 118));
  const [width, setWidth] = useState<number>(() => pref("deck-browser-width", 420));
  const [collapsed, setCollapsed] = useState<Zone[]>(() => pref("deck-collapsed", []));
  const [menu, setMenu] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  // Móvil: pestañas en vez de buscador y mazo lado a lado
  const phone = usePhone();
  const [mTab, setMTab] = useState<"deck" | "stats" | "info">("deck");
  const [adding, setAdding] = useState(false);
  const [designOf, setDesignOf] = useState<Line | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [comparing, setComparing] = useState(false);

  useEffect(() => savePref("deck-view", view), [view]);
  useEffect(() => savePref("deck-card-size", size), [size]);
  useEffect(() => savePref("deck-browser-width", width), [width]);
  useEffect(() => savePref("deck-collapsed", collapsed), [collapsed]);

  const legend = deckLegend(cat, deck);
  const lines = useMemo(() => deckLines(cat, deck, owned), [cat, deck, owned]);
  const sum = useMemo(() => deckSummary(lines), [lines]);
  const cost = useDeckCost(lines, sum.missing);
  const issues = useMemo(() => validateDeck(cat, deck), [cat, deck]);
  const errors = issues.filter((i) => i.level === "error");
  const mainN = zoneCount(deck, "main") + zoneCount(deck, "champion");

  const update = (fn: (z: Deck["zones"]) => void) => { const zones = structuredClone(deck.zones); fn(zones); onSave({ ...deck, zones }); };
  const add = (c: Card, zone?: Zone) => update((z) => {
    const target = zone ?? defaultZone(c, deck, cat);
    if (target === "legend") z.legend = {};
    z[target][c.key] = (z[target][c.key] ?? 0) + 1;
  });
  const setQty = (zone: Zone, key: string, n: number) => update((z) => { if (n > 0) z[zone][key] = n; else delete z[zone][key]; });
  const move = (from: Zone, to: Zone, key: string) => update((z) => {
    const n = z[from][key];
    if (!n) return;
    delete z[from][key];
    if (to === "legend") z.legend = {};
    z[to][key] = (z[to][key] ?? 0) + (to === "legend" || to === "champion" ? 1 : n);
    if ((to === "legend" || to === "champion") && n > 1) z[from][key] = n - 1;
  });
  const onDropZone = (zone: Zone, d: Drag) => {
    const c = cat.byKey.get(d.key);
    if (!c) return;
    if (d.from === "browser") add(c, zone);
    else if (d.from !== zone) move(d.from, zone, d.key);
  };
  const removeDrag = (d: Drag) => { if (d.from !== "browser") setQty(d.from, d.key, (deck.zones[d.from][d.key] ?? 1) - 1); };
  const calcRunes = () => { const r = suggestRunes(cat, deck); if (r) update((z) => { z.runes = r; }); };
  const alts = useMemo(() => { const m = new Map<string, number>(); return (c: Card) => { if (!m.has(c.key)) m.set(c.key, printsOf(cat, c).length); return m.get(c.key)!; }; }, [cat]);
  const design: DesignFns = { alts, open: setDesignOf };
  const others = decks.filter((d) => d.id !== deck.id);
  const moreMenu = [
    { label: t("Importar en este mazo"), hint: t("Suma cartas o reemplaza el mazo"), run: () => setImporting(true) },
    ...(others.length ? [{ label: t("Comparar con otro mazo"), hint: t("Qué cartas cambian entre los dos"), run: () => setComparing(true) }] : []),
  ];
  const dialogs = (
    <>
      {designOf && <DesignPicker cat={cat} line={designOf} onClose={() => setDesignOf(null)}
        onPick={(c) => { update((z) => swapPrint(z, designOf.zone, designOf.card.key, c.key)); setDesignOf(null); }} />}
      {importing && <ImportInto cat={cat} deck={deck} onClose={() => setImporting(false)}
        onDone={(d, mode) => { onSave(d); setImporting(false); notify(mode === "add" ? t("Cartas sumadas al mazo.") : t("Mazo reemplazado.")); }} />}
      {comparing && <CompareDecks cat={cat} decks={decks} firstId={deck.id} onClose={() => setComparing(false)} openCard={openCard} />}
      {exporting && <ExportSheet onClose={() => setExporting(false)} items={[
        ...EXPORTS.map((e) => ({ label: t(e.label), hint: t(e.hint), run: () => doExport(e.f) })),
        { label: t("Descargar .txt"), hint: t("Formato Piltover Archive"), run: () => download(`${deck.name}.txt`, exportDeck(cat, deck, "pa"), "text/plain") },
      ]} />}
    </>
  );
  const toggleZone = (z: Zone) => setCollapsed((c) => (c.includes(z) ? c.filter((x) => x !== z) : [...c, z]));

  const doExport = async (f: (typeof EXPORTS)[number]["f"]) => {
    setMenu(false);
    try {
      const text = f === "ra-link" ? riftAtlasLink(cat, deck) : f === "ta-link" ? tcgArenaLink(cat, deck) : exportDeck(cat, deck, f);
      await navigator.clipboard.writeText(text);
      notify(t("Copiado: {what}.", { what: t(EXPORTS.find((e) => e.f === f)!.label) }));
    } catch (e) { notify(t("No se pudo exportar: {error}", { error: (e as Error).message }), true); }
  };

  // Separador arrastrable entre buscador y mazo
  const dragSplit = (e: React.PointerEvent) => {
    const startX = e.clientX, startW = width;
    const moveFn = (ev: PointerEvent) => setWidth(Math.max(300, Math.min(760, startW + ev.clientX - startX)));
    const up = () => { window.removeEventListener("pointermove", moveFn); window.removeEventListener("pointerup", up); document.body.classList.remove("resizing"); };
    window.addEventListener("pointermove", moveFn);
    window.addEventListener("pointerup", up);
    document.body.classList.add("resizing");
  };

  const art = legend ? cardImage(legend, 700) : null;
  const zoneProps = { deck, lines, view, size, setQty, openCard, collapsed, toggleZone, onDropZone, design };
  const legalText = <LegalText errors={errors.length} notices={issues.length} />;
  const exportMenu = (
    <div className="menu-wrap">
      <button className="btn btn-sm" onClick={() => setMenu(!menu)} aria-expanded={menu}>{t("Exportar")} <Ic n="down" /></button>
      {menu && (
        <div className="menu" role="menu">
          {EXPORTS.map((e) => <button key={e.f} role="menuitem" onClick={() => doExport(e.f)}><span>{t(e.label)}</span><small>{t(e.hint)}</small></button>)}
          <button role="menuitem" onClick={() => { setMenu(false); download(`${deck.name}.txt`, exportDeck(cat, deck, "pa"), "text/plain"); }}><span>{t("Descargar .txt")}</span><small>{t("Formato Piltover Archive")}</small></button>
        </div>
      )}
    </div>
  );
  const zonesEl = (
    <>
      {sum.missing.length > 0 && <Missing missing={sum.missing} onCopy={notify} openCard={openCard} />}
      <div className="zones-top">
        <ZoneBlock title={t("Leyenda")} zone="legend" {...zoneProps} empty={t("Arrastra aquí una leyenda.")} />
        <ZoneBlock title={t("Campeón elegido")} zone="champion" {...zoneProps}
          empty={legend ? t("Arrastra un campeón de {champion}.", { champion: legend.tags[0] ?? legend.name }) : t("Elige antes la leyenda.")} />
        <ZoneBlock title={t("Campos de batalla")} zone="battlefields" {...zoneProps} count={`${zoneCount(deck, "battlefields")}/${RULES.battlefields}`} empty={t("Tres campos distintos.")} />
      </div>
      <ZoneBlock title={t("Mazo principal")} zone="main" {...zoneProps} grouped
        count={`${zoneCount(deck, "main") + zoneCount(deck, "champion")}/${RULES.mainWithChampion}`} empty={t("Arrastra cartas aquí o haz clic en ellas en el buscador.")} />
      <ZoneBlock title={t("Runas")} zone="runes" {...zoneProps} count={`${zoneCount(deck, "runes")}/${RULES.runes}`} empty={t("12 runas de los dominios de tu leyenda.")}
        extra={legend && <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); calcRunes(); }} title={t("Reparte 12 runas según el coste de poder del mazo")}>{t("Calcular runas")}</button>} />
      <ZoneBlock title={t("Banquillo")} zone="side" {...zoneProps} count={`${zoneCount(deck, "side")}/${RULES.sideMax}`} empty={t("Hasta 10 cartas. Arrástralas aquí o usa el botón B.")} />
    </>
  );

  // ---------- Móvil ----------
  const back = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>;
  if (phone && adding) return (
    <div className="page builder m-builder">
      <div className="m-head">
        <button className="m-icon" onClick={() => setAdding(false)} aria-label={t("Volver")}>{back}</button>
        <h2>{t("Añade cartas")}</h2>
        <span className="mono muted">{mainN}/{RULES.mainWithChampion}</span>
      </div>
      <CardBrowser cat={cat} deck={deck} legend={legend} owned={owned} onDropRemove={removeDrag}
        onAdd={(c, z) => { add(c, z); notify(t("{name} añadida al mazo.", { name: c.name })); }} />
    </div>
  );
  if (phone) return (
    <div className="page builder m-builder" style={{ ["--acc" as string]: legend ? domainColor(legend) : undefined }}>
      <div className="m-head m-deck-head">
        <button className="m-icon" onClick={onBack} aria-label={t("Mis mazos")}>{back}</button>
        <div className="m-dh-mid">
          <input className="m-title-in" type="text" value={deck.name} onChange={(e) => onSave({ ...deck, name: e.target.value })} aria-label={t("Nombre del mazo")} />
          <span className="m-dh-sub">
            {mainN === 1 ? t("1 carta") : t("{n} cartas", { n: mainN })}
            {legend && <Runes ds={legend.domains} />}
            <button className={`m-legal ${errors.length ? "no" : "ok"}`} onClick={() => setMTab("info")}>{errors.length ? <><Ic n="x" />{errors.length}</> : <Ic n="check" />}</button>
          </span>
        </div>
        <DeckMenu onDuplicate={() => { onDuplicate(); notify(t("Mazo duplicado: lo tienes en Mis mazos.")); }} onDelete={onDelete} extra={[
          { label: t("Exportar"), hint: t("Texto, código, enlaces o archivo"), run: () => setExporting(true) },
          ...moreMenu,
        ]} />
      </div>
      <div className="m-icon-tabs" role="tablist">
        <button role="tab" aria-selected={mTab === "deck"} onClick={() => setMTab("deck")} aria-label={t("Mazo")} title={t("Mazo")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="12" height="16" rx="2" /><path d="M5 7v12a2 2 0 0 0 2 2h9" /></svg>
        </button>
        <button role="tab" aria-selected={mTab === "stats"} onClick={() => setMTab("stats")} aria-label={t("Estadísticas")} title={t("Estadísticas")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 20V11M12 20V4M18 20v-6" /></svg>
        </button>
        <button role="tab" aria-selected={mTab === "info"} onClick={() => setMTab("info")} aria-label={t("Información")} title={t("Información")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>
        </button>
      </div>
      {dialogs}
      {mTab === "deck" && (
        <>
          <button className="m-addbar" onClick={() => setAdding(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
            {t("Añade cartas")}
          </button>
          <PhoneDeckList lines={lines} setQty={setQty} openCard={openCard} legend={legend} onAdd={() => setAdding(true)} design={design} />
        </>
      )}
      {mTab === "stats" && (
        <>
          <Stats cat={cat} deck={deck} />
          {legend && <button className="btn" onClick={() => { calcRunes(); notify(t("Runas calculadas.")); }} title={t("Reparte 12 runas según el coste de poder del mazo")}>{t("Calcular runas")}</button>}
        </>
      )}
      {mTab === "info" && (
        <div className="m-info">
          <div className="m-deck-sum" style={{ ["--art" as string]: art ? `url("${art}")` : "none" }}>
            <span className="row" style={{ gap: 6 }}>{legend ? <><Runes ds={legend.domains} /><b>{legend.name}</b></> : <span className="muted">{t("Elige una leyenda para empezar")}</span>}</span>
            <span className="m-ds-nums"><b>{sum.pct}%</b> <span className="muted">{t("tienes {have} de {total}", { have: sum.have, total: sum.total })}</span></span>
            {cost.has && <span className="muted">{t("vale {full}", { full: eur(cost.full) })}</span>}
            <span className={`legal ${errors.length ? "no" : "ok"}`}>{legalText}</span>
          </div>
          {issues.length > 0 && <div className="issues">{issues.map((i) => <div key={i.text} className={i.level}>{i.level === "error" ? <Ic n="x" /> : "!"} {i.text}</div>)}</div>}
          <div className="zone-counts">
            <ZoneChip label={t("Leyenda")} n={zoneCount(deck, "legend")} t={1} />
            <ZoneChip label={t("Mazo")} n={mainN} t={RULES.mainWithChampion} />
            <ZoneChip label={t("Campos")} n={zoneCount(deck, "battlefields")} t={RULES.battlefields} />
            <ZoneChip label={t("Runas")} n={zoneCount(deck, "runes")} t={RULES.runes} />
            <ZoneChip label={t("Banquillo")} n={zoneCount(deck, "side")} t={RULES.sideMax} max />
          </div>
          {sum.missing.length > 0 && <Missing missing={sum.missing} onCopy={notify} openCard={openCard} />}
        </div>
      )}
    </div>
  );

  return (
    <div className="page builder" style={{ ["--acc" as string]: legend ? domainColor(legend) : undefined }}>
      <div className="deck-head" style={{ ["--art" as string]: art ? `url("${art}")` : "none" }}>
        <div className="dh-left">
          <button className="btn btn-sm btn-quiet" onClick={onBack}><Ic n="left" /> {t("Mis mazos")}</button>
          <div className="row" style={{ width: "100%", flexWrap: "nowrap" }}>
            <input className="deck-name" type="text" value={deck.name} onChange={(e) => onSave({ ...deck, name: e.target.value })} aria-label={t("Nombre del mazo")} />
            <DeckMenu onDuplicate={() => { onDuplicate(); notify(t("Mazo duplicado: lo tienes en Mis mazos.")); }} onDelete={onDelete} extra={moreMenu.slice(1)} />
          </div>
          <span className="row" style={{ gap: 6 }}>{legend ? <><Runes ds={legend.domains} /><span className="muted">{legend.name}</span></> : <span className="muted">{t("Elige una leyenda para empezar")}</span>}</span>
        </div>
        <div className="dh-right">
          <button className={`legal big ${errors.length ? "no" : "ok"}`} onClick={() => setShowIssues(!showIssues)}>
            {legalText}
          </button>
          <div className="deck-score"><span className="pct">{sum.pct}<small>%</small></span><span className="muted mono" style={{ fontSize: ".75rem" }}>{t("tienes {have} de {total}", { have: sum.have, total: sum.total })}</span>{cost.has && <span className="mono" style={{ fontSize: ".75rem" }}>{t("vale {full}", { full: eur(cost.full) })}</span>}</div>
        </div>
      </div>

      {showIssues && issues.length > 0 && (
        <div className="issues">{issues.map((i) => <div key={i.text} className={i.level}>{i.level === "error" ? <Ic n="x" /> : "!"} {i.text}</div>)}</div>
      )}
      {dialogs}

      <div className="builder-layout" style={{ ["--bw" as string]: `${width}px` }}>
        <CardBrowser cat={cat} deck={deck} legend={legend} owned={owned} onAdd={add} onDropRemove={removeDrag} />
        <div className="splitter" onPointerDown={dragSplit} role="separator" aria-orientation="vertical" aria-label={t("Cambiar el ancho del buscador")} title={t("Arrastra para cambiar el ancho")} />
        <div className="builder-deck" style={{ ["--cs" as string]: `${size}px` }}>
          <div className="builder-bar">
            <div className="zone-counts">
              <ZoneChip label={t("Leyenda")} n={zoneCount(deck, "legend")} t={1} />
              <ZoneChip label={t("Mazo")} n={zoneCount(deck, "main") + zoneCount(deck, "champion")} t={RULES.mainWithChampion} />
              <ZoneChip label={t("Campos")} n={zoneCount(deck, "battlefields")} t={RULES.battlefields} />
              <ZoneChip label={t("Runas")} n={zoneCount(deck, "runes")} t={RULES.runes} />
              <ZoneChip label={t("Banquillo")} n={zoneCount(deck, "side")} t={RULES.sideMax} max />
            </div>
            <div className="row">
              <div className="toggle" role="group" aria-label={t("Pestaña")}>
                <button aria-pressed={tab === "deck"} onClick={() => setTab("deck")}>{t("Mazo")}</button>
                <button aria-pressed={tab === "stats"} onClick={() => setTab("stats")}>{t("Estadísticas")}</button>
              </div>
              {tab === "deck" && (
                <>
                  <ViewToggle view={view} onView={setView} />
                  {view === "grid" && (
                    <label className="size-ctl" title={t("Tamaño de las cartas")}>
                      <Ic n="card" size={12} />
                      <input type="range" min={80} max={220} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label={t("Tamaño de las cartas")} />
                      <Ic n="card" size={20} />
                    </label>
                  )}
                </>
              )}
              <button className="btn btn-sm" onClick={() => setImporting(true)}>{t("Importar")}</button>
              {exportMenu}
            </div>
          </div>

          {tab === "stats" ? <Stats cat={cat} deck={deck} /> : (
            <>
              {zonesEl}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ZoneChip({ label, n, t, max }: { label: string; n: number; t: number; max?: boolean }) {
  const ok = max ? n <= t : n === t;
  return <span className={`zc${ok ? " good" : n ? " off" : ""}`}>{label} <b>{n}/{t}</b></span>;
}

function Missing({ missing, onCopy, openCard }: { missing: { card: Card; qty: number }[]; onCopy: (t: string, bad?: boolean) => void; openCard: (c: Card, list?: Card[], coll?: string) => void }) {
  const [open, setOpen] = useState(false);
  const map = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const price = (c: Card) => priceOf(map.get(c.key), profile);
  const copies = missing.reduce((a, m) => a + m.qty, 0);
  const total = missing.reduce((a, m) => a + (price(m.card) ?? 0) * m.qty, 0);
  const copy = async () => {
    try { await navigator.clipboard.writeText(missing.map((m) => `${m.qty} ${m.card.name}`).join("\n")); onCopy(missing.length === 1 ? t("Copiada la carta que te falta.") : t("Copiadas las {n} cartas que te faltan.", { n: missing.length })); }
    catch { onCopy(t("No se pudo copiar."), true); }
  };
  return (
    <div className={`missing-box${open ? " open" : ""}`}>
      <div className="mb-head">
        <button className="mb-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Ic n={open ? "down" : "right"} />
          <b>{t("Te faltan {copies} copias de {n} cartas", { copies, n: missing.length })}</b>
          {total > 0 && <span className="mb-cost mono">{eur(total)}</span>}
        </button>
        <button className="btn btn-sm" onClick={copy}>{t("Copiar lo que falta")}</button>
      </div>
      {open && (
        <div className="mb-grid">
          {missing.map((m) => (
            <button key={m.card.key} className="mb-card" onClick={() => openCard(m.card, missing.map((x) => x.card))} title={m.card.name}>
              <span className="mb-img"><CardFace card={m.card} w={200} /><span className="mb-qty">×{m.qty}</span></span>
              <span className="mb-name">{m.card.name}</span>
              {price(m.card) != null && <span className="mb-price mono">{eur(price(m.card)!)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ZoneBlock({ title, zone, lines, view, setQty, openCard, empty, count, grouped, extra, collapsed, toggleZone, onDropZone, design }: {
  title: string; zone: Zone; deck: Deck; lines: ReturnType<typeof deckLines>; view: "grid" | "list"; size: number;
  setQty: (z: Zone, k: string, n: number) => void; openCard: (c: Card, list?: Card[], coll?: string) => void; empty: string; count?: string; grouped?: boolean; extra?: React.ReactNode;
  collapsed: Zone[]; toggleZone: (z: Zone) => void; onDropZone: (z: Zone, d: Drag) => void; design: DesignFns;
}) {
  const [over, setOver] = useState(false);
  const rows = lines.filter((l) => l.zone === zone).sort((a, b) => (a.card.energy ?? 99) - (b.card.energy ?? 99) || a.card.name.localeCompare(b.card.name));
  const n = rows.reduce((a, r) => a + r.qty, 0);
  const isCollapsed = collapsed.includes(zone);
  const open = (c: Card) => openCard(c, rows.map((r) => r.card));
  const groups = grouped
    ? MAIN_GROUPS.map((g, gi) => ({ g, rows: rows.filter((r) => g.test(r.card) && !MAIN_GROUPS.slice(0, gi).some((p) => p.test(r.card))) })).filter((x) => x.rows.length)
    : [{ g: null, rows }];
  return (
    <section className={`zone dz z-${zone}${over ? " over" : ""}`} aria-label={title}
      onDragOver={(e) => { if (isCardDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const d = readDrag(e); if (d) onDropZone(zone, d); }}>
      <button className="zone-title" onClick={() => toggleZone(zone)} aria-expanded={!isCollapsed}>
        <span className="lbl"><Ic n={isCollapsed ? "right" : "down"} /> {title}</span>
        <span className="row" style={{ gap: 8 }}>{extra}<span className="mono muted">{count ?? n}</span></span>
      </button>
      {!isCollapsed && (
        <div className="zone-body">
          {!rows.length && <div className="zone-empty">{empty}</div>}
          {groups.map(({ g, rows: gr }) => (
            <div key={g?.id ?? "all"}>
              {g && <div className="group-title">{t(g.label)} <span className="mono">{gr.reduce((a, r) => a + r.qty, 0)}</span></div>}
              {view === "grid" ? (
                <div className="vis-grid">{gr.map((l) => <DeckCard key={l.card.key} l={l} zone={zone} setQty={setQty} openCard={open} design={design} />)}</div>
              ) : gr.map((l) => <DeckRow key={l.card.key} l={l} zone={zone} setQty={setQty} openCard={open} design={design} />)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

type Line = ReturnType<typeof deckLines>[number];
const ownStatus = (l: Line) => (l.owned >= l.qty ? "ok" : l.owned > 0 ? "part" : "no");

/** Si el mazo se puede jugar o cuántos problemas tiene. */
const LegalText = ({ errors, notices = 0 }: { errors: number; notices?: number }) => errors
  ? <><Ic n="x" />{errors === 1 ? t("{n} problema", { n: errors }) : t("{n} problemas", { n: errors })}</>
  : <><Ic n="check" />{t("Legal")}{notices > 0 && <span className="muted">{notices === 1 ? t("{n} aviso", { n: notices }) : t("{n} avisos", { n: notices })}</span>}</>;

const ArtIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="11" height="15" rx="2" /><path d="M9 6V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3" /></svg>;
const ArtButton = ({ l, design, className }: { l: Line; design: DesignFns; className?: string }) =>
  design.alts(l.card) > 1 ? <button className={className ?? "art-btn"} onClick={() => design.open(l)} aria-label={t("Cambiar el diseño de {name}", { name: l.card.name })} title={t("Cambiar diseño")}><ArtIcon /></button> : null;

function DeckCard({ l, zone, setQty, openCard, design }: { l: Line; zone: Zone; setQty: (z: Zone, k: string, n: number) => void; openCard: (c: Card, list?: Card[], coll?: string) => void; design: DesignFns }) {
  const st = ownStatus(l), have = Math.min(l.owned, l.qty);
  return (
    <div className={`vis-card${l.card.landscape ? " land" : ""}`} draggable onDragStart={(e) => startDrag(e, { key: l.card.key, from: zone })}
      title={t("{name}, tienes {n}", { name: l.card.name, n: l.owned })}>
      <button className="vis-img" onClick={() => openCard(l.card)}><CardFace card={l.card} w={260} />{looksFoil(l.card) && <Foil />}</button>
      {l.qty > 1 && <span className="vis-qty">×{l.qty}</span>}
      <span className={`vis-have own-${st}`} title={t("Tienes {n}", { n: l.owned })}>
        <span className="vis-bar"><i style={{ width: `${(have / l.qty) * 100}%` }} /></span>
        <span className="vis-n">{have}/{l.qty}</span>
      </span>
      <span className="vis-ctl">
        <button onClick={() => setQty(zone, l.card.key, l.qty - 1)} aria-label={t("Quitar una")}>−</button>
        <ArtButton l={l} design={design} className="vis-art" />
        <button onClick={() => setQty(zone, l.card.key, l.qty + 1)} aria-label={t("Añadir una")}>+</button>
      </span>
    </div>
  );
}

function DeckRow({ l, zone, setQty, openCard, design }: { l: Line; zone: Zone; setQty: (z: Zone, k: string, n: number) => void; openCard: (c: Card, list?: Card[], coll?: string) => void; design: DesignFns }) {
  const src = useCardSrc(l.card, 160);
  return (
    <div className="dline img-line" draggable onDragStart={(e) => startDrag(e, { key: l.card.key, from: zone })} style={{ ["--c" as string]: domainColor(l.card) }}>
      <span className="thumb-strip" style={{ backgroundImage: src ? `url("${src}")` : undefined }} />
      <span className={`own own-${ownStatus(l)}`} title={t("Tienes {n}", { n: l.owned })}>{Math.min(l.owned, l.qty)}/{l.qty}</span>
      <span><Energy value={l.card.energy} /></span>
      <button className="nm" onClick={() => openCard(l.card)}><HoverName card={l.card} /></button>
      <span><ArtButton l={l} design={design} /></span>
      <Runes ds={l.card.domains} />
      <span className="stepper">
        <button onClick={() => setQty(zone, l.card.key, l.qty - 1)} aria-label={t("Quitar una")}>−</button>
        <span>{l.qty}</span>
        <button onClick={() => setQty(zone, l.card.key, l.qty + 1)} aria-label={t("Añadir una")}>+</button>
      </span>
    </div>
  );
}

type DesignFns = { alts: (c: Card) => number; open: (l: Line) => void };

/** Elige otra impresión (alt art, firmada…) de una carta del mazo. */
function DesignPicker({ cat, line, onPick, onClose }: { cat: Catalog; line: Line; onPick: (c: Card) => void; onClose: () => void }) {
  const prints = printsOf(cat, line.card);
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="confirm design-pick" role="dialog" aria-modal="true" aria-labelledby="dp-t" onClick={(e) => e.stopPropagation()}>
        <h3 id="dp-t">{t("Diseño de {name}", { name: line.card.name })}</h3>
        <div className="dp-grid">
          {prints.map((c) => (
            <button key={c.key} className={`dp-opt${c.key === line.card.key ? " on" : ""}`} onClick={() => onPick(c)} aria-pressed={c.key === line.card.key}>
              <CardFace card={c} w={200} />
              <span className="mono">{c.key}</span>
              <small>{t(VARIANT_ES[c.variant] ?? c.variant)}</small>
            </button>
          ))}
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" onClick={onClose}>{t("Cerrar")}</button></div>
      </div>
    </div>
  );
}

/** Importa un mazo sobre el que está abierto: sumando cartas o reemplazándolo. */
function ImportInto({ cat, deck, onDone, onClose }: { cat: Catalog; deck: Deck; onDone: (d: Deck, mode: "add" | "replace") => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"add" | "replace">("add");
  const [res, setRes] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setError(null);
    if (!text.trim() || /^https?:\/\/[^ ]*piltoverarchive/i.test(text.trim())) { setRes(null); return; }
    const timer = setTimeout(() => { importDeck(cat, text, deck.name).then(setRes).catch((e) => { setRes(null); setError(e.message); }); }, 200);
    return () => clearTimeout(timer);
  }, [cat, text, deck.name]);
  const go = async () => {
    setBusy(true);
    try { onDone(mergeDeck(deck, (res ?? await importDeck(cat, text, deck.name)).deck, mode), mode); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="confirm" role="dialog" aria-modal="true" aria-labelledby="ii-t" onClick={(e) => e.stopPropagation()}>
        <h3 id="ii-t">{t("Importar en {name}", { name: deck.name })}</h3>
        <textarea className="mono-area" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label={t("Pega el mazo")}
          placeholder={t("Pega el texto, el código o el enlace del mazo")} />
        <div className="toggle" role="group" aria-label={t("Qué hacer con las cartas")}>
          <button aria-pressed={mode === "add"} onClick={() => setMode("add")}>{t("Sumar a lo que hay")}</button>
          <button aria-pressed={mode === "replace"} onClick={() => setMode("replace")}>{t("Reemplazar el mazo")}</button>
        </div>
        <span className="hint">{mode === "add"
          ? t("Se suman las copias. La leyenda y el campeón importados solo entran si el mazo no tiene.")
          : t("Las cartas actuales se cambian por las importadas. El nombre del mazo se queda.")}</span>
        {error && <div className="notice bad">{error}</div>}
        {res && (
          <div className="import-preview">
            <div className="zone-counts">{ZONES.map((z) => <span key={z.id} className="zc">{t(z.label)} <b>{zoneCount(res.deck, z.id)}</b></span>)}</div>
            {res.notFound.length > 0 && <div className="notice bad">{t("No se encontraron {n}: {list}", { n: res.notFound.length, list: res.notFound.slice(0, 8).join(", ") + (res.notFound.length > 8 ? "…" : "") })}</div>}
          </div>
        )}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>{t("Cancelar")}</button>
          <button className={`btn ${mode === "replace" ? "btn-danger" : "btn-primary"}`} disabled={busy || !text.trim() || !!error} onClick={go}>
            {busy ? t("Importando…") : mode === "add" ? t("Sumar") : t("Reemplazar")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Móvil: las opciones de exportar en una ventana propia, no en el menú. */
function ExportSheet({ items, onClose }: { items: { label: string; hint: string; run: () => void }[]; onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="confirm export-sheet" role="dialog" aria-modal="true" aria-labelledby="ex-t" onClick={(e) => e.stopPropagation()}>
        <h3 id="ex-t">{t("Exportar")}</h3>
        <div className="ex-list">
          {items.map((x) => <button key={x.label} onClick={() => { x.run(); onClose(); }}><span>{x.label}</span><small>{x.hint}</small></button>)}
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" onClick={onClose}>{t("Cerrar")}</button></div>
      </div>
    </div>
  );
}

const DIFF_ZONE: Record<string, string> = { legend: N("Leyenda"), main: N("Mazo principal"), battlefields: N("Campos de batalla"), runes: N("Runas"), side: N("Banquillo") };

/** Compara dos mazos: cuánto se parecen, por zona, curva de coste y qué cartas cambian. */
function CompareDecks({ cat, decks, firstId, onClose, openCard }: { cat: Catalog; decks: Deck[]; firstId: string; onClose: () => void; openCard: (c: Card, list?: Card[], coll?: string) => void }) {
  const [aId, setAId] = useState(firstId);
  const deck = decks.find((d) => d.id === aId) ?? decks[0];
  const others = decks.filter((d) => d.id !== deck.id);
  const [otherId, setOtherId] = useState(others[0].id);
  const other = others.find((d) => d.id === otherId) ?? others[0];
  const rows = useMemo(() => compareDecks(cat, deck, other), [cat, deck, other]);
  const ov = useMemo(() => deckOverlap(cat, deck, other), [cat, deck, other]);
  const peak = Math.max(1, ...ov.curve.a, ...ov.curve.b);
  const order = ["legend", "main", "battlefields", "runes", "side"];
  const changes = [...rows].sort((x, y) => order.indexOf(x.group) - order.indexOf(y.group) || x.card.name.localeCompare(y.card.name));
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="confirm compare" role="dialog" aria-modal="true" aria-labelledby="cmp-t" onClick={(e) => e.stopPropagation()}>
        <h3 id="cmp-t">{t("Comparar mazos")}</h3>
        <div className="cmp-vs">
          <select className="cmp-deck a" value={deck.id} onChange={(e) => setAId(e.target.value)} aria-label={t("Primer mazo")}>{decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <select className="cmp-deck b" value={other.id} onChange={(e) => setOtherId(e.target.value)} aria-label={t("Mazo con el que comparar")}>{others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </div>
        <div className="cmp-body">
          <div className="cmp-hero">
            <span className="cmp-pct">{ov.pct}<small>%</small></span>
            <span>{t("{same} de {total} cartas iguales", { same: ov.same, total: ov.total })}</span>
          </div>
          <section className="cmp-sec">
            <h4>{t("Por zona")}</h4>
            {ov.zones.map((z) => (
              <div key={z.zone} className="cmp-zone">
                <span>{t(ZONES.find((x) => x.id === z.zone)!.label)}</span>
                <span className="cmp-bar"><i style={{ width: `${(z.same / z.total) * 100}%` }} /></span>
                <span className="mono">{z.same}/{z.total}</span>
              </div>
            ))}
          </section>
          <section className="cmp-sec">
            <h4>{t("Curva de coste")}</h4>
            <div className="cmp-curve" role="img" aria-label={t("Curva de coste de los dos mazos")}>
              {ov.curve.a.map((n, e) => (
                <div key={e} className="cmp-cv" title={`${deck.name}: ${n}, ${other.name}: ${ov.curve.b[e]}`}>
                  <div><i className="a" style={{ height: `${(n / peak) * 100}%` }} /><i className="b" style={{ height: `${(ov.curve.b[e] / peak) * 100}%` }} /></div>
                  <span>{e === 7 ? "7+" : e}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="cmp-sec">
            <h4>{t("Qué cambia")}</h4>
            {!changes.length ? <p className="muted">{t("Los dos mazos tienen las mismas cartas.")}</p>
              : changes.map((r) => <CmpRow key={r.group + r.card.key} r={r} onOpen={() => openCard(r.card, changes.map((x) => x.card))} />)}
          </section>
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" onClick={onClose}>{t("Cerrar")}</button></div>
      </div>
    </div>
  );
}

function CmpRow({ r, onOpen }: { r: DiffRow; onOpen: () => void }) {
  const src = useCardSrc(r.card, 160);
  return (
    <button className="cmp-row" onClick={onOpen}>
      <span className="cmp-th" style={{ backgroundImage: src ? `url("${src}")` : undefined }} />
      <span className="cmp-nm">{r.card.name}<small>{t(DIFF_ZONE[r.group] ?? r.group)}{r.design && r.a === r.b ? `${GAP}${t("otro diseño")}` : ""}</small></span>
      <span className="cmp-n mono"><b className={r.a > r.b ? "a" : ""}>{r.a}</b> → <b className={r.b > r.a ? "b" : ""}>{r.b}</b></span>
    </button>
  );
}

/** Móvil: el mazo como lista por secciones, con foto, precio y − +. */
function PhoneDeckList({ lines, setQty, openCard, legend, onAdd, design }: {
  lines: Line[]; setQty: (z: Zone, k: string, n: number) => void; openCard: (c: Card, list?: Card[], coll?: string) => void; legend?: Card; onAdd: () => void; design: DesignFns;
}) {
  const map = usePrices((s) => s.map);
  const profile = usePriceProfile();
  const price = (c: Card) => priceOf(map.get(c.key), profile);
  const sorted = [...lines].sort((a, b) => (a.card.energy ?? 99) - (b.card.energy ?? 99) || a.card.name.localeCompare(b.card.name));
  const of = (z: Zone) => sorted.filter((l) => l.zone === z);
  const main = [...of("champion"), ...of("main")];
  const sections: { id: string; label: string; rows: Line[] }[] = [
    { id: "legend", label: t("Leyenda"), rows: of("legend") },
    ...MAIN_GROUPS.map((g, gi) => ({ id: g.id, label: t(g.label), rows: main.filter((r) => g.test(r.card) && !MAIN_GROUPS.slice(0, gi).some((p) => p.test(r.card))) })),
    { id: "battlefields", label: t("Campos de batalla"), rows: of("battlefields") },
    { id: "runes", label: t("Runas"), rows: of("runes") },
    { id: "side", label: t("Banquillo"), rows: of("side") },
  ].filter((s) => s.rows.length);
  const all = sections.flatMap((s) => s.rows.map((r) => r.card));
  return (
    <div className="m-deck-list">
      {!legend && <button className="m-empty-legend" onClick={onAdd}>{t("Elige una leyenda para empezar")}</button>}
      {sections.map((s) => {
        const n = s.rows.reduce((a, r) => a + r.qty, 0);
        const total = s.rows.reduce((a, r) => a + (price(r.card) ?? 0) * r.qty, 0);
        return (
          <section key={s.id} className="m-dsec">
            <div className="m-dsec-h">
              <b>{s.label}</b>
              <span>{n === 1 ? t("1 carta") : t("{n} cartas", { n })}{total > 0 && <><br />{eur(total)}</>}</span>
            </div>
            {s.rows.map((l) => <PhoneDeckRow key={l.zone + l.card.key} l={l} price={price(l.card)} setQty={setQty} onOpen={() => openCard(l.card, all)} design={design} />)}
          </section>
        );
      })}
    </div>
  );
}

function PhoneDeckRow({ l, price, setQty, onOpen, design }: { l: Line; price: number | null | undefined; setQty: (z: Zone, k: string, n: number) => void; onOpen: () => void; design: DesignFns }) {
  const src = useCardSrc(l.card, 220);
  const st = ownStatus(l);
  return (
    <div className="m-drow">
      <button className="m-dthumb" onClick={onOpen} aria-label={l.card.name} style={{ backgroundImage: src ? `url("${src}")` : undefined }}>
        {price != null && price > 0 && <span>{eur(price)}</span>}
      </button>
      <button className="m-dinfo" onClick={onOpen}>
        <span className="m-dname">{l.card.name}</span>
        <span className="m-dmeta">
          {l.card.energy != null && <Energy value={l.card.energy} />}
          <Runes ds={l.card.domains} />
          <span className={`m-down own-${st}`} title={t("Tienes {n}", { n: l.owned })}>{Math.min(l.owned, l.qty)}/{l.qty}</span>
        </span>
      </button>
      <ArtButton l={l} design={design} className="m-art" />
      <span className="m-dstep">
        <button onClick={() => setQty(l.zone, l.card.key, l.qty - 1)} aria-label={t("Quitar una")}>−</button>
        <b>{l.qty}</b>
        <button onClick={() => setQty(l.zone, l.card.key, l.qty + 1)} aria-label={t("Añadir una")}>+</button>
      </span>
    </div>
  );
}

/* ================================================================== */
/* Buscador de cartas (columna izquierda)                             */
/* ================================================================== */

function CardBrowser({ cat, deck, legend, owned, onAdd, onDropRemove }: {
  cat: Catalog; deck: Deck; legend?: Card; owned: Map<string, number>; onAdd: (c: Card, z?: Zone) => void; onDropRemove: (d: Drag) => void;
}) {
  const [q, setQ] = useState("");
  const [identity, setIdentity] = useState(true);
  const [variants, setVariants] = useState(false);
  const [limit, setLimit] = useState(60);
  const [over, setOver] = useState(false);
  const items = useMemo(() => cat.cards
    .filter((c) => c.variant !== "special" && !c.token && (variants || c.variant === "normal" || c.type === "rune"))
    .map((card) => ({ card, owned: !!owned.get(norm(card.name)) })), [cat, variants, owned]);
  // Sin leyenda se empieza enseñando solo leyendas
  const ctl = useCardFilter(items, () => (legend ? {} : { types: new Set(["legend"]) }));
  const { f } = ctl;
  const priceMap = usePrices((s) => s.map);
  const profile = usePriceProfile();
  useEffect(() => { if (legend && f.types.has("legend")) ctl.set({ types: new Set([...f.types].filter((x) => x !== "legend")) }); }, [legend]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLimit(60); }, [q, f]);

  const inDeck = useMemo(() => {
    const m = new Map<string, number>();
    for (const z of ZONES) for (const [k, v] of Object.entries(deck.zones[z.id])) m.set(k, (m.get(k) ?? 0) + v);
    return m;
  }, [deck]);

  const results = useMemo(() => {
    const id = new Set(legend?.domains ?? []);
    const byKey = new Map(items.map((x) => [x.card.key, x]));
    const base = q.trim() ? searchCards(cat, q, 400).flatMap((c) => byKey.get(c.key) ?? []) : items;
    const seen = new Set<string>();
    const out = base.filter((x) => {
      const c = x.card;
      if (identity && legend && c.type !== "legend" && c.type !== "battlefield" && c.domains.some((d) => !id.has(d))) return false;
      return matches(f, x);
    }).map((x) => x.card).filter((c) => c.type !== "rune" || (!seen.has(c.name) && !!seen.add(c.name)));
    if (f.sort) return sortItems(out, f.sort, { name: (c) => c.name, price: (c) => priceOf(priceMap.get(c.key), profile), qty: (c) => owned.get(norm(c.name)) ?? 0 });
    return q.trim() ? out : out.sort((a, b) => (a.energy ?? 99) - (b.energy ?? 99) || a.name.localeCompare(b.name));
  }, [cat, q, items, identity, legend, f, owned, priceMap, profile]);

  return (
    <aside className={`browser dz${over ? " over-remove" : ""}`}
      onDragOver={(e) => { if (isCardDrag(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const d = readDrag(e); if (d) onDropRemove(d); }}>
      {over && <div className="drop-remove">{t("Suelta para quitar una copia del mazo")}</div>}
      <FilterBox ctl={ctl} cat={cat} q={q} onQ={setQ} placeholder={t("Nombre o código")} onEnter={() => { if (results[0]) { onAdd(results[0]); setQ(""); } }}>
        <div className="field"><span className="lbl">{t("Mazo")}</span>
          <div className="chips">
            {legend && <button aria-pressed={identity} onClick={() => setIdentity(!identity)}>{t("Solo identidad")}</button>}
            <button aria-pressed={variants} onClick={() => setVariants(!variants)}>{t("Alt arts")}</button>
          </div>
        </div>
      </FilterBox>
      <span className="hint">{t("{n} cartas", { n: results.length })}</span>
      <div className="browser-grid">
        {results.slice(0, limit).map((c) => <BrowserCard key={c.key} c={c} n={inDeck.get(c.key) ?? 0} owned={owned.get(norm(c.name)) ?? 0} onAdd={onAdd} />)}
      </div>
      {results.length > limit && <button className="btn btn-sm" onClick={() => setLimit(limit + 60)}>{t("Ver más ({n})", { n: results.length - limit })}</button>}
    </aside>
  );
}

function BrowserCard({ c, n, owned, onAdd }: { c: Card; n: number; owned: number; onAdd: (c: Card, z?: Zone) => void }) {
  const src = useCardSrc(c, 220);
  return (
    <div className={`bcard${c.landscape ? " land" : ""}`} style={{ ["--c" as string]: domainColor(c) }} draggable onDragStart={(e) => startDrag(e, { key: c.key, from: "browser" })}>
      <button className="bimg" onClick={() => onAdd(c)} title={`${c.name}, ${c.key}\n${t("Tienes {n}", { n: owned })}`}>
        {src ? <img src={src} alt={c.name} loading="lazy" draggable={false} /> : <span className="placeholder-face">{c.name}</span>}
        {n > 0 && <span className="in-deck">{n}</span>}
      </button>
      <div className="bmeta">
        <span className={`own-dot ${owned ? "ok" : ""}`} title={t("Tienes {n}", { n: owned })}>{owned}</span>
        <span className="bnm">{c.name}</span>
        {c.type !== "legend" && c.type !== "battlefield" && c.type !== "rune" && <button className="side-btn" onClick={() => onAdd(c, "side")} title={t("Añadir al banquillo")}>B</button>}
      </div>
    </div>
  );
}

/* ================================================================== */
/* Estadísticas                                                        */
/* ================================================================== */

function Stats({ cat, deck }: { cat: Catalog; deck: Deck }) {
  const s = useMemo(() => deckStats(cat, deck), [cat, deck]);
  const legend = deckLegend(cat, deck);
  const maxCurve = Math.max(1, ...s.curve);
  const total = s.curve.reduce((a, b) => a + b, 0);
  const avg = total ? (s.curve.reduce((a, n, i) => a + n * i, 0) / total).toFixed(2) : "–";
  const doms = (legend?.domains.length ? legend.domains : DOMAINS.filter((d) => s.byDomain[d])) as Domain[];
  const units = Object.entries(deck.zones.main).concat(Object.entries(deck.zones.champion)).map(([k, q]) => ({ c: cat.byKey.get(k), q })).filter((x) => x.c?.might != null);
  const avgMight = units.length ? (units.reduce((a, x) => a + (x.c!.might ?? 0) * x.q, 0) / units.reduce((a, x) => a + x.q, 0)).toFixed(1) : "–";
  return (
    <div className="stats">
      <div className="zone">
        <div className="zone-title"><span className="lbl">{t("Curva de energía")}</span><span className="mono muted">{t("media {avg}", { avg })}</span></div>
        <div className="curve">
          {s.curve.map((n, i) => (
            <div key={i} className="col">
              <span className="v">{n || ""}</span>
              <i style={{ height: `${(n / maxCurve) * 100}%` }} />
              <span className="x">{i === 8 ? "8+" : i}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="stats-row2">
        <div className="zone">
          <div className="zone-title"><span className="lbl">{t("Tipos")}</span></div>
          {Object.entries(s.byType).sort((a, b) => b[1] - a[1]).map(([ty, n]) => (
            <div key={ty} className="hbar"><span>{t(({ champion: N("Champions"), unit: N("Units"), spell: N("Spells"), gear: N("Gear") } as Record<string, string>)[ty] ?? TYPE_ES[ty] ?? ty)}</span><i style={{ width: `${(n / RULES.mainWithChampion) * 100}%` }} /><b>{n}</b></div>
          ))}
          <div className="hbar"><span>{t("Fuerza media")}</span><span /><b><Might value={null} />{avgMight}</b></div>
        </div>
        <div className="zone">
          <div className="zone-title"><span className="lbl">{t("Dominios")}</span></div>
          {doms.map((d) => (
            <div key={d} className="dom-row" style={{ ["--c" as string]: `var(--${d})` }}>
              <img className="rune sm" src={`/assets/icons/glyph-rune_${d}.svg`} alt="" />
              <span>{t(DOMAIN_ES[d])}</span>
              <span className="mono">{t("{n} cartas", { n: s.byDomain[d] ?? 0 })}</span>
              <span className="mono">{t("{n} poder", { n: Math.round(s.power[d] ?? 0) })}</span>
              <span className="mono">{t("{n} runas", { n: s.runes[d] ?? 0 })}</span>
            </div>
          ))}
          <span className="hint">{t("El poder es la suma del coste de runa de las cartas de cada dominio. «Calcular runas» reparte las 12 runas en esa proporción.")}</span>
        </div>
      </div>
    </div>
  );
}
