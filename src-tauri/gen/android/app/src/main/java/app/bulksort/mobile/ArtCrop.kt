package app.bulksort.mobile

import kotlin.math.roundToInt

/** Cuentas del recorte de la carta, sin Android para poder probarlas en el PC. Rectángulos: [left, top, right, bottom]. */
object ArtCrop {

  /**
   * El recuadro `r`, medido en la foto ya girada `rot` grados a la derecha, pasado a la foto de la cámara
   * sin girar (`w`×`h`). Así se recorta la carta antes de girar nada y no se copian fotos enteras.
   */
  fun unrotate(r: IntArray, rot: Int, w: Int, h: Int): IntArray {
    val (l, t, rr, b) = r
    val out = when (((rot % 360) + 360) % 360) {
      90 -> intArrayOf(t, h - rr, b, h - l)
      180 -> intArrayOf(w - rr, h - b, w - l, h - t)
      270 -> intArrayOf(w - b, l, w - t, rr)
      else -> intArrayOf(l, t, rr, b)
    }
    val x0 = out[0].coerceIn(0, w - 1)
    val y0 = out[1].coerceIn(0, h - 1)
    return intArrayOf(x0, y0, out[2].coerceIn(x0 + 1, w), out[3].coerceIn(y0 + 1, h))
  }

  /** Claramente apaisada (campo de batalla). Un recuadro casi cuadrado es un recuadro flojo, no se gira. */
  fun isLandscape(w: Int, h: Int): Boolean = w > h * 1.15f

  /** La zona de la ilustración en una carta de `w`×`h`, redondeando las esquinas igual que el PC (PIL). */
  fun artRect(w: Int, h: Int, art: FloatArray): IntArray {
    val x0 = (art[0] * w).roundToInt().coerceIn(0, w - 1)
    val y0 = (art[1] * h).roundToInt().coerceIn(0, h - 1)
    return intArrayOf(x0, y0, (art[2] * w).roundToInt().coerceIn(x0 + 1, w), (art[3] * h).roundToInt().coerceIn(y0 + 1, h))
  }
}
