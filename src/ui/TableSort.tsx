import { useEffect, useState, type ReactNode } from "react";
import { sortRows } from "../core/cardFilter";
import { t } from "../core/i18n";
import { Ic } from "./icons";

type Get<T> = (x: T) => string | number | null | undefined;

/**
 * Ordenar una tabla pulsando el título de una columna: una vez, al revés, y a la tercera vuelve a su orden.
 * panelSort: el orden elegido en los filtros; al cambiarlo manda ese y se quita el de la columna.
 */
export function useTableSort<T, K extends string>(cols: Record<K, Get<T>>, panelSort: unknown) {
  const [s, setS] = useState<{ id: K; dir: 1 | -1 } | null>(null);
  useEffect(() => setS(null), [panelSort]);
  /** num: los números empiezan de mayor a menor. */
  const th = (id: K, label: string, { num = false, right = num, className }: { num?: boolean; right?: boolean; className?: string } = {}): ReactNode => {
    const on = s?.id === id, first: 1 | -1 = num ? -1 : 1;
    const next = () => setS(!on ? { id, dir: first } : s!.dir === first ? { id, dir: first === 1 ? -1 : 1 } : null);
    return (
      <th className={`th-s${right ? " r" : ""}${className ? ` ${className}` : ""}`} aria-sort={on ? (s!.dir === 1 ? "ascending" : "descending") : "none"}>
        <button onClick={next} title={t("Ordenar por {col}", { col: label.toLowerCase() })}>{label}<i aria-hidden="true"><Ic n={on ? (s!.dir === 1 ? "up" : "down") : "sort"} /></i></button>
      </th>
    );
  };
  return { th, apply: (list: T[]) => (s ? sortRows(list, cols[s.id], s.dir) : list) };
}
