import { describe, expect, it } from "vitest";
import { useScanPrefs, useScanSession, SCAN_PREFS_KEY } from "./prefs";
import { useStore } from "../store";

describe("controles del escáner", () => {
  it("recuerda_foil_expansion_linterna_sonido", () => {
    useScanPrefs.getState().set({ foil: true, lockedSet: "RAD", torch: true, sound: false });
    const saved = JSON.parse(localStorage.getItem(SCAN_PREFS_KEY) ?? "{}").state;
    expect(saved).toMatchObject({ foil: true, lockedSet: "RAD", torch: true, sound: false });
  });
  it("idioma_empieza_en_ingles", () => {
    useStore.setState({ lastLang: "FR" });
    useScanSession.getState().setLang("KO");
    useScanSession.getState().begin();
    expect(useScanSession.getState().lang).toBe("EN");
  });
  it("contadores_se_reinician_al_empezar", () => {
    useScanSession.getState().count("added");
    useScanSession.getState().count("asked");
    expect(useScanSession.getState().counts).toMatchObject({ added: 1, asked: 1 });
    useScanSession.getState().begin();
    expect(useScanSession.getState().counts).toEqual({ added: 0, asked: 0, corrected: 0, removed: 0 });
  });
});
