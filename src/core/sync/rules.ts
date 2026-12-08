/**
 * Reglas de sincronización con Google Drive: qué hacer según la versión de Drive y la de este aparato.
 * Función pura, sin Google ni almacén, para poder probarla sola.
 */

/** Datos de la versión actual en Drive (bulky-datos.json). */
export interface RemoteMeta { id: string; rev: number; hash: string; savedAt: string; deviceName: string }

/** Lo que este aparato sabe de su última sincronización. */
export interface LocalSyncInfo {
  /** rev de Drive que tiene este aparato (null = nunca ha sincronizado con esta cuenta). */
  rev: number | null;
  hash: string | null;
  /** Hay cambios aquí que no están en Drive. */
  dirty: boolean;
  /** Este aparato no tiene copias, mazos ni listas. */
  empty: boolean;
  /** Huella de los datos de ahora. */
  currentHash: string;
}

export type Decision = "none" | "adopt" | "upload" | "loadSilently" | "askLoad" | "conflict";

export function decide(remote: RemoteMeta | null, local: LocalSyncInfo): Decision {
  if (!remote) return "upload";
  // Los dos lados ya son iguales: solo hay que apuntar la versión
  if (remote.hash === local.currentHash) return "adopt";
  // Misma rev y misma huella: Drive sigue como lo dejó este aparato. Con otra huella, otro aparato
  // también subió esa rev (Drive no tiene escrituras condicionales), así que cuenta como cambio
  if (local.rev === remote.rev && local.hash === remote.hash) return local.dirty ? "upload" : "none";
  if (local.empty) return "loadSilently";
  return local.dirty || local.rev === null ? "conflict" : "askLoad";
}
