import type { useStore } from "./store";

const KEY = "bs-welcome";
type Data = Pick<ReturnType<typeof useStore.getState>, "entries" | "decks" | "saleLists" | "covers" | "cardImages" | "collections" | "sync">;

/** El primer inicio solo sale si nunca se ha terminado y en este aparato aún no hay nada tuyo. */
export function isFirstRun(s: Data): boolean {
  try { if (localStorage.getItem(KEY)) return false; } catch { return false; }
  return !s.sync.email && s.collections.length <= 1 && ![s.entries, s.decks, s.saleLists, s.covers, s.cardImages].some((x) => Object.keys(x).length);
}

export function endWelcome() {
  try { localStorage.setItem(KEY, "1"); } catch { /* sin almacenamiento */ }
}
