/**
 * Regla de «una sola vez» del escáner: la última carta aceptada no vuelve a contar hasta
 * que se acepte otra distinta. Para más copias, el botón + de la bandeja.
 */
export class OnceGate {
  private last: string | null = null;
  accept(key: string): boolean {
    if (key === this.last) return false;
    this.last = key;
    return true;
  }
  /** Al salir del escáner se olvida la última carta. */
  reset() { this.last = null; }
}
