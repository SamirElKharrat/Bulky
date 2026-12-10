package app.bulksort.mobile

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class ArtCropTest {
  // Foto de la cámara sin girar: 4×2. Una casilla de la esquina superior izquierda de la foto ya girada.
  @Test fun sin_giro_queda_igual() {
    assertArrayEquals(intArrayOf(1, 0, 3, 2), ArtCrop.unrotate(intArrayOf(1, 0, 3, 2), 0, 4, 2))
  }

  @Test fun giro_90() {
    // Girada 90° a la derecha (2×4): su casilla (0,0) era la (0,1) de la original
    assertArrayEquals(intArrayOf(0, 1, 1, 2), ArtCrop.unrotate(intArrayOf(0, 0, 1, 1), 90, 4, 2))
  }

  @Test fun giro_180() {
    assertArrayEquals(intArrayOf(3, 1, 4, 2), ArtCrop.unrotate(intArrayOf(0, 0, 1, 1), 180, 4, 2))
  }

  @Test fun giro_270() {
    assertArrayEquals(intArrayOf(3, 0, 4, 1), ArtCrop.unrotate(intArrayOf(0, 0, 1, 1), 270, 4, 2))
  }

  @Test fun el_recuadro_se_ajusta_a_la_foto() {
    assertArrayEquals(intArrayOf(0, 0, 4, 2), ArtCrop.unrotate(intArrayOf(-5, -5, 50, 50), 0, 4, 2))
  }

  @Test fun recorte_de_la_ilustracion_redondea_como_el_pc() {
    // PIL: (round(0.12*240), round(0.12*336), round(0.88*240), round(0.48*336)) = (29, 40, 211, 161)
    assertArrayEquals(intArrayOf(29, 40, 211, 161), ArtCrop.artRect(240, 336, floatArrayOf(0.12f, 0.12f, 0.88f, 0.48f)))
  }

  @Test fun solo_se_gira_lo_claramente_apaisado() {
    assertEquals(true, ArtCrop.isLandscape(880, 630))
    assertEquals(false, ArtCrop.isLandscape(500, 480)) // casi cuadrada: un recuadro flojo, no un campo de batalla
    assertEquals(false, ArtCrop.isLandscape(630, 880))
  }
}
