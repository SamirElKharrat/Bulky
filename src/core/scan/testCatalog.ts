import type { Card, SetMeta, Variant } from "../types";
import type { ScanCatalog } from "./printed";

/** Solo para pruebas: catálogo pequeño con los tipos de código que existen. */
export function fakeCard(key: string, name: string, variant: Variant = "normal"): Card {
  const set = key.slice(0, 3);
  const n = Number(key.slice(4).replace(/\D+/g, " ").trim().split(" ")[0] || 0);
  return {
    key, set, setNumber: null, number: n, variant, type: "unit", supertype: null, tags: [], champion: false,
    signature: variant === "signature", token: false, rarity: null, domains: [], energy: null, might: null, power: null,
    artist: null, image: null, landscape: false, name, nameZh: null, text: "", search: name.toLowerCase(),
  };
}

const meta = (id: string, base: number): SetMeta => ({ id, number: null, name: id, color: "", art: null, base, kind: "expansion" });

export function testCatalog(extra: Card[] = []): ScanCatalog {
  const cards = [
    fakeCard("OGN-001", "Blazing Scorcher"),
    fakeCard("OGN-P001", "Blazing Scorcher", "promo"),
    fakeCard("OGN-007", "Fury Rune"),
    fakeCard("OGN-007A", "Fury Rune", "alt"),
    fakeCard("OGN-017", "Brazen Buccaneer"),
    fakeCard("OGN-299", "Kai'Sa, Daughter of the Void", "overnumbered"),
    fakeCard("OGN-299*", "Kai'Sa, Daughter of the Void", "signature"),
    fakeCard("OGN-P247MP", "Stacked Deck", "promo"),
    fakeCard("OGN-P247MB", "Stacked Deck", "promo"),
    fakeCard("OGN-150", "Lonely Poro"),
    fakeCard("VEN-R01", "Fury Rune", "rune"),
    fakeCard("RAD-R01A", "Fury Rune", "rune"),
    fakeCard("VEN-SP1", "Showcase One", "showcase"),
    fakeCard("VEN-037", "Tomb-Raider Barbara"),
    ...extra,
  ];
  return {
    cards,
    byKey: new Map(cards.map((c) => [c.key, c])),
    sets: [meta("OGN", 298), meta("VEN", 166), meta("RAD", 167)],
    specials: [],
  };
}
