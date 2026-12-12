import { useEffect, useRef } from "react";

/** Cuánto hay que mantener el dedo para empezar a seleccionar. */
export const HOLD_MS = 450;
/** Si el dedo se mueve más que esto es que se está desplazando la lista. */
const MOVE_PX = 10;

interface Point { clientX: number; clientY: number; button: number }
interface Stoppable { preventDefault(): void; stopPropagation(): void }

/** Mantener pulsado un elemento de una lista: `hold(id)` da los manejadores de ese elemento. */
export function createLongPress<T>(onHold: (id: T) => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let from: Point | null = null;
  let held = false;
  const stop = () => { if (timer) clearTimeout(timer); timer = null; };
  const hold = (id: T) => ({
    onPointerDown: (e: Point) => {
      stop(); held = false;
      if (e.button) return;
      from = { clientX: e.clientX, clientY: e.clientY, button: e.button };
      timer = setTimeout(() => { timer = null; held = true; onHold(id); }, HOLD_MS);
    },
    onPointerMove: (e: Omit<Point, "button">) => {
      if (timer && from && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > MOVE_PX) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    // Al soltar, el navegador manda también un clic: no debe abrir la carta ni desmarcarla
    onClickCapture: (e: Stoppable) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } },
    // El menú de Android al mantener pulsada una imagen
    onContextMenu: (e: Stoppable) => e.preventDefault(),
  });
  hold.stop = stop;
  return hold;
}

/** Lo mismo, para un componente: usa siempre el último `onHold` y vibra un poco al activarse. */
export function useLongPress<T>(onHold: (id: T) => void) {
  const last = useRef(onHold);
  last.current = onHold;
  const press = useRef<ReturnType<typeof createLongPress<T>>>();
  press.current ??= createLongPress<T>((id) => { navigator.vibrate?.(25); last.current(id); });
  useEffect(() => () => press.current?.stop(), []);
  return press.current;
}
