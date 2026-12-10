/** Tres sonidos según lo que vale la carta leída: menos de 1 €, de 1 € a 49,99 € y de 50 € en adelante. */
export type Tier = 1 | 2 | 3;

export function tierOf(price: number | null): Tier {
  if (price == null || price < 1) return 1;
  return price < 50 ? 2 : 3;
}

// Notas de cada sonido: [frecuencia Hz, inicio s, duración s]
const NOTES: Record<Tier, [number, number, number][]> = {
  1: [[1320, 0, 0.09]],
  2: [[880, 0, 0.1], [1320, 0.09, 0.16]],
  3: [[1047, 0, 0.09], [1319, 0.08, 0.09], [1568, 0.16, 0.09], [2093, 0.24, 0.34]],
};

let ctx: AudioContext | null = null;

/** Prepara el audio. Llamarlo al tocar la pantalla: Android solo deja sonar después de un toque. */
export function unlockSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* sin audio */ }
}

export function playTier(tier: Tier) {
  try {
    unlockSound();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    for (const [f, at, len] of NOTES[tier]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = tier === 1 ? "sine" : "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + at);
      o.stop(t0 + at + len + 0.02);
    }
  } catch { /* sin audio */ }
}
