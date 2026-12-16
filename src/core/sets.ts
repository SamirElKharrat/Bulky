import type { SetMeta } from "./types";

// Número de expansión que usa el código rápido: 0704 = carta 070 de la expansión 4.
export const EXPANSIONS: SetMeta[] = [
  { id: "OGN", number: 1, name: "Origins", color: "var(--set-ogn)", art: "/assets/sets/ogn.jpg", base: 298, release: "2025-10-31", kind: "expansion" },
  { id: "SFD", number: 2, name: "Spiritforged", color: "var(--set-sfd)", art: "/assets/sets/sfd.jpg", base: 221, release: "2026-02-13", kind: "expansion" },
  { id: "UNL", number: 3, name: "Unleashed", color: "var(--set-unl)", art: "/assets/sets/unl.jpg", base: 219, release: "2026-05-08", kind: "expansion" },
  { id: "VEN", number: 4, name: "Vendetta", color: "var(--set-ven)", art: "/assets/sets/ven.jpg", base: 166, release: "2026-07-31", kind: "expansion" },
  { id: "RAD", number: 5, name: "Radiance", color: "var(--set-rad)", art: "/assets/sets/rad.jpg", base: 167, release: "2026-10-23", kind: "expansion" },
  { id: "OGS", number: null, name: "Proving Grounds", color: "var(--set-ogs)", art: "/assets/sets/ogs.webp", base: 24, release: "2025-10-31", kind: "expansion" },
];

// Colores e imágenes de las ediciones especiales (el contenido está en public/data/specials.json).
export const SPECIAL_LOOK: Record<string, { color: string; art: string | null; short?: string }> = {
  KDA: { short: "K/DA Couture", color: "#D6336C", art: "/assets/specials/kda.webp" },
  SGN: { short: "Secret Garden", color: "#4F8A3C", art: "/assets/specials/sgn.webp" },
  T1S: { short: "T1 Signature", color: "#D7263D", art: "/assets/specials/t1s.webp" },
  T1A: { short: "T1 Player Bundle", color: "#9E1B32", art: "/assets/specials/t1a.webp" },
  W26: { short: "Worlds 2026", color: "#2D5BFF", art: "/assets/specials/w26.webp" },
  W25: { short: "Worlds 2025", color: "#1FA66A", art: "/assets/specials/w25.webp" },
  LNY: { short: "Lunar New Year: Irelia", color: "#E5484D", art: "/assets/specials/lny.webp" },
  GOR: { color: "#127F78", art: "/assets/specials/gor.webp" },
};

export const SET_BY_NUMBER: Record<number, string> = Object.fromEntries(
  EXPANSIONS.filter((s) => s.number != null).map((s) => [s.number!, s.id]),
);
