package app.bulksort.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class ArtIndexBattlefieldTest {
  // A es carta normal (tipo 0); B es campo de batalla (tipo 1). Las dos se parecen a la consulta.
  private val index = ArtIndex(listOf("A", "B"), 2, byteArrayOf(127, 0, 120, 10), kind = intArrayOf(0, 1))

  @Test fun cada_vista_solo_compara_con_su_tipo() {
    assertEquals(listOf("A"), index.top(floatArrayOf(1f, 0f), 3, kind = 0).map { it.first })
    assertEquals(listOf("B"), index.top(floatArrayOf(1f, 0f), 3, kind = 1).map { it.first })
  }

  @Test fun el_campo_de_batalla_solo_gana_si_supera_el_minimo_y_a_la_normal() {
    val normal = listOf("N" to 0.67f, "M" to 0.50f)
    assertEquals("N", ArtIndex.choose(normal, listOf("B" to 0.54f), 0.6f).first().first) // bajo el mínimo
    assertEquals("N", ArtIndex.choose(normal, listOf("B" to 0.62f), 0.6f).first().first) // menos que la normal
    assertEquals("B", ArtIndex.choose(listOf("N" to 0.55f), listOf("B" to 0.70f), 0.6f).first().first)
  }
}
