import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Lang } from "../types";

export const SCAN_PREFS_KEY = "bulky-scan-prefs";

/** Controles del escáner que se recuerdan entre sesiones. */
interface ScanPrefs {
  foil: boolean;
  /** Expansión fijada (solo acepta códigos de ella) o null = todas. */
  lockedSet: string | null;
  torch: boolean;
  sound: boolean;
  /** Modo pruebas: enseña lo leído y los contadores. */
  debug: boolean;
  set: (p: Partial<Omit<ScanPrefs, "set">>) => void;
}

export const useScanPrefs = create<ScanPrefs>()(
  persist(
    (set) => ({ foil: false, lockedSet: null, torch: false, sound: true, debug: false, set: (p) => set(p) }),
    { name: SCAN_PREFS_KEY, storage: createJSONStorage(() => localStorage) },
  ),
);

export type Counter = "added" | "asked" | "corrected" | "removed";
const ZERO: Record<Counter, number> = { added: 0, asked: 0, corrected: 0, removed: 0 };

/** Lo de esta sesión de escaneo: el idioma (siempre empieza en inglés) y los contadores del modo pruebas. */
interface ScanSession {
  lang: Lang;
  counts: Record<Counter, number>;
  setLang: (l: Lang) => void;
  count: (c: Counter) => void;
  /** Al abrir el escáner. */
  begin: () => void;
}

export const useScanSession = create<ScanSession>()((set) => ({
  lang: "EN",
  counts: { ...ZERO },
  setLang: (lang) => set({ lang }),
  count: (c) => set((s) => ({ counts: { ...s.counts, [c]: s.counts[c] + 1 } })),
  begin: () => set({ lang: "EN", counts: { ...ZERO } }),
}));
