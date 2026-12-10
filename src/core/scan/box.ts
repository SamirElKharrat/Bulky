/** Recuadro de lo que ve la cámara, en fracciones de la pantalla (0–1). */
export interface NormBox { x: number; y: number; w: number; h: number }
export interface PxBox { left: number; top: number; width: number; height: number }

/**
 * Pasa el recuadro del objeto detectado a píxeles de pantalla, solo si tiene forma de carta
 * (más alto que ancho, con algo de margen por la perspectiva) y no es una mota.
 */
export function cardBox(b: NormBox | undefined | null, screenW: number, screenH: number): PxBox | null {
  if (!b) return null;
  const width = b.w * screenW, height = b.h * screenH;
  const ratio = height / width;
  if (ratio < 1.05 || ratio > 1.8) return null;
  if (width * height < 0.04 * screenW * screenH) return null;
  return { left: Math.round(b.x * screenW), top: Math.round(b.y * screenH), width: Math.round(width), height: Math.round(height) };
}
