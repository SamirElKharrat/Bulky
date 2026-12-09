import { describe, expect, it } from "vitest";
import { downloadUrl } from "./updates";

const info = { version: "0.6.0", notes: "", url: "https://github.com/a/b/releases/tag/v0.6.0", date: "" };
const base = "https://github.com/a/b/releases/download/v0.6.0/";

describe("botón Descargar de una versión nueva", () => {
  it("en Android baja directamente la .apk de esa versión", () => {
    expect(downloadUrl(info, "android")).toBe(base + "Bulky_0.6.0_android.apk");
  });
  it("en Windows baja directamente el instalador", () => {
    expect(downloadUrl(info, "windows")).toBe(base + "Bulky_0.6.0_x64-setup.exe");
  });
  it("en Mac baja directamente el .dmg", () => {
    expect(downloadUrl(info, "mac")).toBe(base + "Bulky_0.6.0_universal.dmg");
  });
  it("en otro sistema abre la página de la versión", () => {
    expect(downloadUrl(info, "other")).toBe(info.url);
  });
});
