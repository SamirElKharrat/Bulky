/**
 * Actualizar la app de escritorio sin salir de ella (plugin updater de Tauri):
 * descarga la versión nueva de la Release de GitHub, comprueba su firma, la instala
 * y reinicia Bulky. En Android no existe: allí se descarga la .apk nueva.
 */
import { isAndroid, isTauri } from "./platform";

export const canSelfUpdate = (): boolean => isTauri() && !isAndroid();

/** Instala la versión nueva si la hay y reinicia la app. onProgress recibe bytes bajados y total. */
export async function installUpdate(onProgress: (done: number, total: number) => void): Promise<"installed" | "none"> {
  const { check } = await import("@tauri-apps/plugin-updater");
  const update = await check();
  if (!update) return "none";
  let done = 0;
  let total = 0;
  await update.downloadAndInstall((ev) => {
    if (ev.event === "Started") total = ev.data.contentLength ?? 0;
    else if (ev.event === "Progress") { done += ev.data.chunkLength; onProgress(done, total); }
  });
  const { relaunch } = await import("@tauri-apps/plugin-process");
  await relaunch();
  return "installed";
}
