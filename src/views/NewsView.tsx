import { useEffect, useMemo, useState } from "react";
import { SOURCES, openExternal, useNews, type NewsItem, type SourceId } from "../core/news";
import { t, locale } from "../core/i18n";
import { GAP } from "../ui/icons";

const ago = (iso: string) => {
  const ms = Date.now() - new Date(iso).getTime();
  const h = Math.floor(ms / 3600000);
  if (h < 1) return t("hace un momento");
  if (h < 24) return t("hace {h} h", { h });
  const d = Math.floor(h / 24);
  if (d === 1) return t("ayer");
  if (d < 30) return t("hace {d} días", { d });
  return new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
};

export function NewsView() {
  const { items, fetchedAt, errors, loading, read, load, refresh, markRead } = useNews();
  const [sources, setSources] = useState<Set<SourceId>>(new Set());
  const [onlyUnread, setOnlyUnread] = useState(false);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const m = new Map<SourceId, number>();
    for (const i of items) m.set(i.source, (m.get(i.source) ?? 0) + 1);
    return m;
  }, [items]);
  const shown = items.filter((i) => (!sources.size || sources.has(i.source)) && (!onlyUnread || !read.has(i.id)));
  const unread = items.filter((i) => !read.has(i.id)).length;

  const open = (i: NewsItem) => { markRead([i.id]); openExternal(i.url).catch(() => undefined); };
  const toggle = (s: SourceId) => setSources((cur) => { const n = new Set(cur); n.has(s) ? n.delete(s) : n.add(s); return n; });

  return (
    <div className="page news-page">
      <div className="page-head">
        <div>
          <h1>{t("Noticias")}</h1>
        </div>
        <button className="btn btn-primary" onClick={refresh} disabled={loading}>{loading ? t("Buscando…") : t("Actualizar")}</button>
      </div>

      <div className="news-bar">
        {SOURCES.length > 1 ? (
        <div className="chips">
          <button aria-pressed={!sources.size} onClick={() => setSources(new Set())}>{t("Todas")}</button>
          {SOURCES.map((s) => (
            <button key={s.id} aria-pressed={sources.has(s.id)} onClick={() => toggle(s.id)} title={errors[s.id] ? t("No se pudo actualizar: {error}", { error: errors[s.id]! }) : s.site}>
              <span className="src-dot" style={{ background: s.color }} />{t(s.label)} <span className="mono muted">{counts.get(s.id) ?? 0}</span>{errors[s.id] && <span className="src-err" aria-label={t("con error")}>!</span>}
            </button>
          ))}
        </div>
        ) : <span />}
        <div className="row news-tools">
          <label className="row" style={{ gap: 6, fontSize: ".84rem" }}><input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} /> {t("Solo sin leer ({n})", { n: unread })}</label>
          {unread > 0 && <button className="btn btn-sm btn-quiet" onClick={() => markRead(items.map((i) => i.id))}>{t("Marcar todo como leído")}</button>}
        </div>
      </div>
      {fetchedAt && <span className="hint">{t("Actualizado {when}", { when: ago(new Date(fetchedAt).toISOString()) })}{Object.keys(errors).length ? `${GAP}${t("{n} fuente(s) no respondieron; pasa el ratón por la marca ! para ver por qué", { n: Object.keys(errors).length })}` : ""}</span>}

      {!shown.length ? (
        <div className="empty">{loading ? t("Buscando noticias…") : items.length ? t("No hay noticias con estos filtros.") : t("No hay noticias todavía. Pulsa Actualizar.")}</div>
      ) : (
        <div className="news-list">
          {shown.map((i) => {
            const src = SOURCES.find((s) => s.id === i.source)!;
            const isRead = read.has(i.id);
            return (
              <button key={i.id} className={`news-item${isRead ? " read" : ""}`} onClick={() => open(i)} style={{ ["--sc" as string]: src.color }}>
                <span className="news-img">{i.image ? <img src={i.image} alt="" loading="lazy" /> : <span className="news-noimg">{t(src.label)}</span>}</span>
                <span className="news-body">
                  <span className="news-meta"><span className="src-dot" style={{ background: src.color }} />{t(src.label)}{i.topic ? `${GAP}${i.topic}` : ""}{GAP}{ago(i.date)}</span>
                  <span className="news-title">{i.title}</span>
                  {i.summary && <span className="news-sum">{i.summary}</span>}
                </span>
                {!isRead && <span className="news-new" aria-label={t("Sin leer")} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
