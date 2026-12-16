import { norm } from "./catalog";
import type { SetMeta } from "./types";

export type HomeSort = "new" | "pct" | "value";

const time = (s: SetMeta) => (s.release ? Date.parse(s.release) : -Infinity);

const byDate = (a: SetMeta, b: SetMeta) => (time(a) === time(b) ? 0 : time(b) - time(a));

/** De la más nueva a la más vieja (sin fecha, al final). */
export const newestFirst = (sets: SetMeta[]): SetMeta[] => [...sets].sort(byDate);

/** La última expansión numerada que ya ha salido: en el móvil va en grande. */
export function newestSet(sets: SetMeta[], now = Date.now()): SetMeta | undefined {
  return sets.filter((s) => s.number != null && time(s) <= now).sort((a, b) => time(b) - time(a))[0];
}

/** Busca por nombre o código y ordena; los empates, de la más nueva a la más vieja. */
export function arrangeSets(sets: SetMeta[], o: { q: string; sort: HomeSort; pct: (s: SetMeta) => number; value: (s: SetMeta) => number }): SetMeta[] {
  const q = norm(o.q.trim());
  const by = o.sort === "pct" ? o.pct : o.sort === "value" ? o.value : () => 0;
  return sets
    .filter((s) => !q || norm(`${s.name} ${s.short ?? ""} ${s.id}`).includes(q))
    .sort((a, b) => by(b) - by(a) || byDate(a, b));
}
