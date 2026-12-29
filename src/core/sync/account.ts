import { t } from "../i18n";
import { isAndroid } from "../platform";
import { useStore } from "../store";
import { signedIn } from "./engine";

/** Nombre que se propone para este aparato: «Móvil» en Android y el nombre del equipo en el PC. */
export async function defaultDeviceName(): Promise<string> {
  if (isAndroid()) return t("Móvil");
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string>("device_name");
}

/** Pone nombre a este aparato si aún no tiene. */
export async function ensureDeviceName() {
  if (useStore.getState().sync.deviceName) return;
  const deviceName = await defaultDeviceName();
  useStore.getState().setSync({ deviceName });
}

/** Entra con Google (se termina en el navegador) y sincroniza. Si se cancela, falla con «cancel». */
export async function signInWithGoogle() {
  const { invoke } = await import("@tauri-apps/api/core");
  await signedIn(await invoke<string>("google_sign_in"));
}

export const cancelSignIn = () => import("@tauri-apps/api/core").then(({ invoke }) => invoke("google_sign_in_cancel")).catch(() => undefined);
