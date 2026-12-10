import { describe, expect, it } from "vitest";
import { ART_KEEP_MS, ArtMemory, Stabilizer, decideFrame, type ScanCtx, type Verdict } from "./decide";
import { testCatalog, fakeCard } from "./testCatalog";
import type { Price } from "../prices";

const price = (v: number | null, f: number | null = null): Price => ({ idProduct: 1, low: v, trend: v, avg30: v, lowF: f, trendF: f, avg30F: f });
const ctx = (over: Partial<ScanCtx> = {}): ScanCtx => ({
  cat: testCatalog([fakeCard("OGN-200", "Lonely Card")]), prices: new Map(), profile: "trend", foil: false, lockedSet: null, ...over,
});
const keyOf = (v: Verdict) => (v.kind === "none" ? null : v.card.key);

describe("decidir qué carta es", () => {
  it("normal_clara_se_anade", () => {
    const v = decideFrame(ctx(), ["Blazing Scorcher", "OGN • 001/298"]);
    expect(v.kind).toBe("add");
    expect(keyOf(v)).toBe("OGN-001");
  });
  // Decidido por el dueño: el escáner no pregunta nunca; entra la carta leída y se cambia abajo si hace falta
  it("lectura_corregida_entra_sola", () => {
    const v = decideFrame(ctx(), ["OGN • 0O7/298"]);
    expect(v.kind).toBe("add");
    expect(keyOf(v)).toBe("OGN-007");
  });
  it("alternativa_entra_sola", () => {
    const v = decideFrame(ctx(), ["OGN • 007a/298"]);
    expect(v.kind).toBe("add");
    expect(keyOf(v)).toBe("OGN-007A");
  });
  it("nombre_de_otra_carta_no_pregunta", () => {
    const v = decideFrame(ctx(), ["Kai'Sa, Daughter of the Void", "OGN • 001/298"]);
    expect(v.kind).toBe("add");
    expect(keyOf(v)).toBe("OGN-001");
  });
  it("nombre_partido_en_dos_lineas_no_pregunta", () => {
    // Los campeones llevan el nombre y el título en dos líneas: "Garen" / "RUGGED"
    const cat = testCatalog([fakeCard("OGN-200", "Garen, Rugged"), fakeCard("OGN-L01", "Garen")]);
    expect(decideFrame(ctx({ cat }), ["Garen", "RUGGED", "OGN • 200/298"]).kind).toBe("add");
  });
  it("nombre_ilegible_no_resta", () => {
    expect(decideFrame(ctx(), ["OGN • 001/298"]).kind).toBe("add");
  });
  it("cara_entra_sola", () => {
    const v = decideFrame(ctx({ prices: new Map([["OGN-299", price(45)]]) }), ["OGN • 299/298"]);
    expect(v.kind).toBe("add");
  });
  it("cara_sin_hermanas_entra", () => {
    const v = decideFrame(ctx({ prices: new Map([["OGN-200", price(45)]]) }), ["OGN • 200/298"]);
    expect(v.kind).toBe("add");
  });
  it("sin_precio_no_aplica", () => {
    expect(decideFrame(ctx(), ["OGN • 299/298"]).kind).toBe("add");
  });
  it("firmada_cara_entra_sola", () => {
    const v = decideFrame(ctx({ prices: new Map([["OGN-299*", price(300)]]) }), ["OGN • 299*/298"]);
    expect(v.kind).toBe("add");
    expect(keyOf(v)).toBe("OGN-299*");
  });
  it("expansion_fijada", () => {
    expect(decideFrame(ctx({ lockedSet: "VEN" }), ["OGN • 001/298"]).kind).toBe("none");
  });
  it("pasa_el_idioma_leido", () => {
    const v = decideFrame(ctx(), ["OGN • 001/298 • FR"]);
    expect(v.kind !== "none" && v.lang).toBe("FR");
  });
  it("sello_promo_elige_la_promo", () => {
    expect(keyOf(decideFrame(ctx(), ["OGN • 001/298", "PROMO"]))).toBe("OGN-P001");
  });
  it("marca_p_elige_la_promo", () => {
    expect(keyOf(decideFrame(ctx(), ["OGN • 001 • P • EN"]))).toBe("OGN-P001");
  });
  it("sello_promo_sin_promo_en_catalogo_deja_la_leida", () => {
    expect(keyOf(decideFrame(ctx(), ["OGN • 150/298", "PROMO"]))).toBe("OGN-150");
  });
  it("promo_sin_normal_del_mismo_codigo", () => {
    // RAD-P015C existe pero RAD-015C no: con la marca "• P" se busca directamente la promo
    const cat = testCatalog([fakeCard("OGN-P036A", "Vi, Destructive", "promo")]);
    expect(keyOf(decideFrame(ctx({ cat }), ["OGN • 036a • P • EN"]))).toBe("OGN-P036A");
  });
  // Fase B: la ilustración
  const art = (...m: [string, number][]) => m.map(([key, score]) => ({ key, score }));
  it("ilustracion_sin_codigo_entra", () => {
    expect(keyOf(decideFrame(ctx(), ["ruido"], art(["OGN-017", 0.9], ["OGN-150", 0.7])))).toBe("OGN-017");
  });
  it("ilustracion_sin_ventaja_nada", () => {
    expect(decideFrame(ctx(), ["ruido"], art(["OGN-017", 0.9], ["OGN-150", 0.88])).kind).toBe("none");
  });
  it("ilustracion_baja_nada", () => {
    expect(decideFrame(ctx(), ["ruido"], art(["OGN-017", 0.4], ["OGN-150", 0.3])).kind).toBe("none");
  });
  it("codigo_manda_sobre_ilustracion", () => {
    expect(keyOf(decideFrame(ctx(), ["OGN • 001/298"], art(["OGN-150", 0.95], ["OGN-017", 0.5])))).toBe("OGN-001");
  });
  it("ilustracion_corrige_la_version_del_mismo_numero", () => {
    expect(keyOf(decideFrame(ctx(), ["OGN • 007/298"], art(["OGN-007A", 0.92], ["OGN-007", 0.4])))).toBe("OGN-007A");
  });
  it("ilustracion_no_elige_entre_mismo_dibujo", () => {
    // Normal y promo comparten dibujo: entra la normal; el sello «PROMO» la cambiaría
    expect(keyOf(decideFrame(ctx(), ["ruido"], art(["OGN-P001", 0.9], ["OGN-001", 0.89], ["OGN-150", 0.4])))).toBe("OGN-001");
    expect(keyOf(decideFrame(ctx(), ["PROMO"], art(["OGN-P001", 0.9], ["OGN-001", 0.89])))).toBe("OGN-P001");
  });
  it("si_la_primera_no_vale_no_asciende_la_segunda", () => {
    // La más parecida es de otra expansión (bloqueada) o no está en el catálogo: no entra la segunda
    expect(decideFrame(ctx({ lockedSet: "OGN" }), ["ruido"], art(["VEN-037", 0.66], ["OGN-017", 0.56], ["OGN-150", 0.45])).kind).toBe("none");
    expect(decideFrame(ctx(), ["ruido"], art(["XXX-999", 0.66], ["OGN-017", 0.56], ["OGN-150", 0.45])).kind).toBe("none");
  });
  it("sin_recuadro_sin_ilustracion", () => {
    expect(decideFrame(ctx(), ["ruido"], null).kind).toBe("none");
  });
  it("ilustracion_de_carta_que_no_esta_en_catalogo", () => {
    expect(decideFrame(ctx(), ["ruido"], art(["XXX-999", 0.95], ["OGN-150", 0.3])).kind).toBe("none");
  });
  it("sin_codigo_nada", () => {
    expect(decideFrame(ctx(), ["Blazing Scorcher"]).kind).toBe("none");
  });
});

describe("esperar a que la lectura sea estable", () => {
  const A = decideFrame(ctx(), ["OGN • 001/298"]);
  const none: Verdict = { kind: "none" };
  it("tres_seguidas", () => {
    const s = new Stabilizer();
    expect(s.push(A)).toBeNull();
    expect(s.push(A)).toBeNull();
    expect(keyOf(s.push(A)!)).toBe("OGN-001");
  });
  it("un_hueco_reinicia", () => {
    const s = new Stabilizer();
    s.push(A); expect(s.push(none)).toBeNull();
    expect(s.push(A)).toBeNull(); expect(s.push(A)).toBeNull();
    expect(s.push(A)).not.toBeNull();
  });
  it("no_repite_mientras_sigue_igual", () => {
    const s = new Stabilizer();
    s.push(A); s.push(A); s.push(A);
    expect(s.push(A)).toBeNull();
  });
});

describe("memoria de la ilustración", () => {
  const a = (key: string) => [{ key, score: 0.9 }];
  it("una_sola_lectura_no_basta", () => {
    const m = new ArtMemory();
    m.push(a("OGN-017"), 0);
    expect(m.current(10)).toBeNull();
  });
  it("dos_lecturas_iguales_seguidas_valen_y_se_recuerdan", () => {
    const m = new ArtMemory();
    m.push(a("OGN-017"), 0);
    m.push(null, 100);
    m.push(a("OGN-017"), 250);
    expect(m.current(300)?.[0].key).toBe("OGN-017");
    expect(m.current(250 + ART_KEEP_MS + 1)).toBeNull();
  });
  it("una_lectura_antigua_no_cuenta", () => {
    const m = new ArtMemory();
    m.push(a("OGN-017"), 0);
    m.push(a("OGN-017"), 5000);
    expect(m.current(5010)).toBeNull();
  });
  it("al_quitar_la_carta_se_olvida", () => {
    // Al cambiar de carta (sale del encuadre) no puede quedar la ilustración de la anterior
    const m = new ArtMemory();
    m.push(a("OGN-017"), 0);
    m.push(a("OGN-017"), 250);
    m.reset();
    expect(m.current(300)).toBeNull();
    m.push(a("OGN-017"), 400);
    expect(m.current(410)).toBeNull();
  });
  it("si_cambia_la_carta_vuelve_a_empezar", () => {
    const m = new ArtMemory();
    m.push(a("OGN-017"), 0);
    m.push(a("OGN-150"), 250);
    expect(m.current(260)).toBeNull();
  });
});
