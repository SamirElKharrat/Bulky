import { useMemo, useState } from "react";
import type { Catalog } from "../core/catalog";
import { ownedByCard, parseEntryKey, useStore } from "../core/store";
import { priceOf, usePriceProfile, usePrices } from "../core/prices";
import { arrangeSets, newestFirst, newestSet, type HomeSort } from "../core/homeSets";
import { Cover, CoverTile, pctOf } from "../ui/Cover";
import { usePhone } from "../ui/usePhone";
import { t } from "../core/i18n";

const SORT_KEY = "bs-home-sort";
const savedSort = (): HomeSort => {
  try { const s = localStorage.getItem(SORT_KEY); return s === "pct" || s === "value" ? s : "new"; } catch { return "new"; }
};

export function Home({ cat, openSet }: { cat: Catalog; openSet: (id: string) => void }) {
  const entries = useStore((s) => s.entries);
  const priceMap = usePrices((s) => s.map);
  const profile = usePriceProfile();
  /** Valor de lo que tienes de cada expansión. */
  const values = useMemo(() => {
    const m = new Map<string, number>();
    for (const [k, q] of Object.entries(entries)) {
      const { cardKey, foil } = parseEntryKey(k);
      const c = cat.byKey.get(cardKey);
      if (c) m.set(c.set, (m.get(c.set) ?? 0) + (priceOf(priceMap.get(cardKey), profile, foil) ?? 0) * q);
    }
    return m;
  }, [entries, cat, priceMap, profile]);
  const progress = useMemo(() => {
    const owned = ownedByCard(entries);
    const res = new Map<string, { distinct: number; copies: number }>();
    for (const [set, cards] of cat.bySet) {
      let distinct = 0, copies = 0;
      for (const c of cards) {
        const q = owned.get(c.key) ?? 0;
        copies += q;
        if (q && (c.variant === "normal" || c.variant === "special")) distinct++;
      }
      res.set(set, { distinct, copies });
    }
    return res;
  }, [cat, entries]);

  const cover = (s: (typeof cat.sets)[number]) => {
    const p = progress.get(s.id) ?? { distinct: 0, copies: 0 };
    return <Cover key={s.id} set={s} owned={p.distinct} copies={p.copies} value={priceMap.size ? values.get(s.id) ?? 0 : null} onOpen={() => openSet(s.id)} />;
  };

  const phone = usePhone();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<HomeSort>(savedSort);
  const pickSort = (s: HomeSort) => { setSort(s); try { localStorage.setItem(SORT_KEY, s); } catch { /* sin almacenamiento */ } };

  // ---------- Móvil: la última expansión en grande y el resto en cuadraditos ----------
  if (phone) {
    const owned = (id: string) => progress.get(id)?.distinct ?? 0;
    const opts = { q, sort, pct: (s: (typeof cat.sets)[number]) => pctOf(s, owned(s.id)), value: (s: (typeof cat.sets)[number]) => values.get(s.id) ?? 0 };
    // Al buscar o cambiar el orden mandan los resultados: la nueva va con las demás
    const top = !q.trim() && sort === "new" ? newestSet(cat.sets) : undefined;
    const sets = arrangeSets(cat.sets, opts).filter((s) => s !== top);
    const specials = arrangeSets(cat.specials, opts);
    const grid = (list: typeof cat.sets) => <div className="cv-grid">{list.map((s) => <CoverTile key={s.id} set={s} owned={owned(s.id)} onOpen={() => openSet(s.id)} />)}</div>;
    return (
      <div className="page m-home">
        <div className="m-home-tools">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Nombre o código")} aria-label={t("Buscar expansión")} />
          <select value={sort} onChange={(e) => pickSort(e.target.value as HomeSort)} aria-label={t("Ordenar")}>
            <option value="new">{t("Nuevas")}</option>
            <option value="pct">{t("Más completas")}</option>
            <option value="value">{t("Valor")}</option>
          </select>
        </div>
        {top && cover(top)}
        {sets.length > 0 && <><h2>{t("Expansiones")}</h2>{grid(sets)}</>}
        {specials.length > 0 && <><h2>{t("Ediciones especiales")}</h2>{grid(specials)}</>}
        {!sets.length && !specials.length && <p className="muted">{t("Ninguna expansión con ese nombre o código.")}</p>}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t("Expansiones")}</h1>
        </div>
      </div>
      <div className="covers">{newestFirst(cat.sets).map(cover)}</div>
      <h2>{t("Ediciones especiales")}</h2>
      <div className="covers">{newestFirst(cat.specials).map(cover)}</div>
    </div>
  );
}
