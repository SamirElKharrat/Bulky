// @ts-expect-error la app no lleva los tipos de Node; solo se usa en las pruebas
import { existsSync, readFileSync } from "node:fs";
// @ts-expect-error script de la web, sin tipos
import { webCards } from "../../scripts/web-cards.mjs";
import { describe, expect, it } from "vitest";
import { imageFromId, shareImage } from "./sales";

describe("fotos de la lista de venta en la web", () => {
  it("una_foto_propia_se_usa_tal_cual_y_una_de_riot_por_su_id", () => {
    expect(imageFromId("/c/OGN-P246.jpg")).toBe("/c/OGN-P246.jpg");
    expect(imageFromId("abc-744x1039", 300)).toContain("game_data_live/abc-744x1039.png");
    expect(imageFromId("")).toBeNull();
  });
  it("la_vista_previa_de_la_app_usa_la_foto_que_tenga", () => {
    expect(shareImage("https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/0ab-744x1039.png?x=1")).toBe("0ab-744x1039");
    expect(shareImage("/cards/SFD-R05B.jpg")).toBe("/cards/SFD-R05B.jpg");
    expect(shareImage(null)).toBe("");
  });
  it("todas_las_cartas_con_foto_en_la_app_la_tienen_en_la_web", () => {
    const { cards, files } = webCards() as { cards: Record<string, [string, string]>; files: Record<string, string> };
    const local = JSON.parse(readFileSync("public/data/local-images.json", "utf8")) as Record<string, string>;
    expect(Object.keys(local).filter((k) => cards[k] && !cards[k][1])).toEqual([]);
    for (const k of ["OGN-P246", "SFD-R05B", "RAD-168*", "KDA-001", "T1S-001"]) {
      expect(cards[k][1], k).toMatch(/^\/c\//);
      expect(existsSync(files[cards[k][1]]), k).toBe(true);
    }
    expect(cards["OGN-264"][1]).toMatch(/^[0-9a-f]+-\d+x\d+$/);
  });
});
