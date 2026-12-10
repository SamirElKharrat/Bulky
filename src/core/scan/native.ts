/**
 * Puente con la cámara de Android (ScannerPlugin.kt, vía src-tauri/src/scanner.rs).
 * Solo se usa en Android: en el PC estos comandos no existen.
 */
import type { NormBox } from "./box";
import type { ArtMatch } from "./decide";

export type CameraPermission = "granted" | "denied" | "blocked";

const core = () => import("@tauri-apps/api/core");

export const scanner = {
  async permission(): Promise<CameraPermission> {
    const { invoke } = await core();
    return (await invoke<{ state: CameraPermission }>("scanner_permission")).state;
  },
  /** Muestra la petición de permiso del sistema. Devuelve cómo queda. */
  async request(): Promise<CameraPermission> {
    const { invoke } = await core();
    return (await invoke<{ state: CameraPermission }>("scanner_request")).state;
  },
  /**
   * Enciende la cámara detrás de la app. Por cada foto: `onLines` recibe las líneas de texto y
   * `onBox` dónde está el objeto principal (la carta) en fracciones de la pantalla, o null.
   */
  async start(onLines: (lines: string[]) => void, onBox?: (box: NormBox | null) => void, onArt?: (art: ArtMatch[] | null) => void): Promise<void> {
    const { invoke, Channel } = await core();
    const onRead = new Channel<{ lines: string[]; box?: NormBox; art?: ArtMatch[] }>();
    onRead.onmessage = (m) => { onBox?.(m.box ?? null); onArt?.(m.art ?? null); onLines(m.lines); };
    await invoke("scanner_start", { onRead });
  },
  async stop(): Promise<void> {
    const { invoke } = await core();
    await invoke("scanner_stop");
  },
  async torch(on: boolean): Promise<void> {
    const { invoke } = await core();
    await invoke("scanner_torch", { on });
  },
  /** Abre los ajustes de la app en Android (para dar el permiso si se negó para siempre). */
  async settings(): Promise<void> {
    const { invoke } = await core();
    await invoke("scanner_settings");
  },
};
