import { useEffect, useState, type RefObject } from "react";
import type { Card } from "../core/types";
import { foilByRarity } from "../core/scan/variants";

/**
 * ¿Se ve foil esta carta? De rara para arriba siempre; las demás, solo si tienes alguna copia foil.
 * Las fichas y runas sin rareza no cuentan como raras (las de ediciones especiales sí son foil).
 */
export const looksFoil = (card: Card, foilCopies = 0) => foilCopies > 0 || (foilByRarity(card) && (!!card.rarity || card.variant === "special"));

/** Brillo foil: va justo detrás de la imagen, dentro de un botón o de un .foil-box. */
export const Foil = () => <><i className="foil foil-rainbow" aria-hidden="true" /><i className="foil foil-glare" aria-hidden="true" /></>;

const clamp = (n: number) => Math.min(100, Math.max(0, n));
const place = (box: HTMLElement, x: number, y: number) => {
  box.style.setProperty("--fx", `${clamp(x).toFixed(1)}%`);
  box.style.setProperty("--fy", `${clamp(y).toFixed(1)}%`);
};

/** El brillo sigue al ratón. Un solo aviso para toda la app: así no pesa aunque haya cientos de cartas. */
export function followPointer(): () => void {
  let lit: HTMLElement | null = null;
  const off = () => { lit?.style.removeProperty("--fo"); lit = null; };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return; // con el dedo se desliza la pantalla
    const box = (e.target as Element | null)?.closest?.<HTMLElement>("button, .foil-box") ?? null;
    const foil = box?.querySelector(".foil");
    if (box !== lit) off();
    if (!box || !foil) return;
    const r = foil.getBoundingClientRect();
    if (!r.width || !r.height) return;
    place(box, ((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
    box.style.setProperty("--fo", "1");
    lit = box;
  };
  document.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", off);
  return () => { off(); document.removeEventListener("pointermove", move); document.documentElement.removeEventListener("pointerleave", off); };
}

/** Móvil: el brillo se mueve al inclinar el teléfono. Devuelve si hay sensor; si no, el brillo se mueve solo. */
export function useTilt(ref: RefObject<HTMLElement>, on: boolean): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!on) return;
    let g0: number | null = null, b0 = 0;
    const turn = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null || !ref.current) return;
      if (g0 == null) { g0 = e.gamma; b0 = e.beta; setHas(true); }
      // Al dar la vuelta el ángulo salta de golpe (de 180 a -180): se vuelve a empezar desde ahí
      if (Math.abs(e.gamma - g0) > 60 || Math.abs(e.beta - b0) > 60) { g0 = e.gamma; b0 = e.beta; }
      // El punto de partida se adapta poco a poco a cómo tengas cogido el móvil
      g0 += (e.gamma - g0) * 0.01; b0 += (e.beta - b0) * 0.01;
      place(ref.current, 50 + (e.gamma - g0) * 2.5, 40 + (e.beta - b0) * 2.5);
    };
    window.addEventListener("deviceorientation", turn);
    return () => window.removeEventListener("deviceorientation", turn);
  }, [ref, on]);
  return has;
}
